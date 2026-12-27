import KeyGuides.Observation

namespace KeyGuides.Condition
open Reduction Observation

inductive Phase where
  | returnVisit | secondSearch
  deriving DecidableEq, Hashable

inductive Basis where
  | picked (menu : String) (index : Nat)
  | written (id : String)
  | visited (menu : String)
  | observed (atSite : String) (pass : Bool)
  | priorClear (axis : Kanon.HistoryAxis)
  | carried (menu : String) (index : Nat)
  | threshold (slot : Slot) (minimum : Int)
  | phase (which : Phase)
  | not (child : Basis)
  | all (left right : Basis)
  | any (left right : Basis)

/-- Remember only the events referenced by this query. The two AIR loop
epochs also distinguish cache entries, even for unrelated queries. -/
structure Memory where
  hits : List Event := []
  saved : Option (List Event) := none
  again : Bool := false
  second : Bool := false
  deriving DecidableEq, Hashable

def watches (e : Event) : Basis → Bool
  | .picked id j | .carried id j => e == .answered id j
  | .written id => e == .wrote id
  | .visited id => e == .beforeMenu id
  | .observed id b => e == .tested id b
  | .not x => watches e x
  | .all x y | .any x y => watches e x || watches e y
  | _ => false

def update (b : Basis) (m : Memory) (e : Event) : Memory :=
  let m := if watches e b && !m.hits.contains e then {m with hits := e :: m.hits} else m
  match e with
  | .answered "seen230+317108" 0 => {m with again := true}
  | .answered id _ =>
    if ["seen501+305410","seen501+318248","seen501+330448"].contains id then
      {m with second := true} else m
  | .chapterLink .. => {m with saved := some m.hits, hits := []}
  | _ => m

/-- A threshold is evaluated at the actual test, never at the next menu. -/
def decideBasis (initial : Store) (m : Memory) (yes no : Formula) : Basis → Formula
  | .picked id j => if m.hits.contains (.answered id j) then yes else no
  | .written id => if m.hits.contains (.wrote id) then yes else no
  | .visited id => if m.hits.contains (.beforeMenu id) then yes else no
  | .observed id pass => if m.hits.contains (.tested id pass) then yes else no
  | .priorClear a => if initial.read a.register == 1 then yes else no
  | .carried id j => if m.saved.any (·.contains (.answered id j)) then yes else no
  | .phase .returnVisit => if m.again then yes else no
  | .phase .secondSearch => if m.second then yes else no
  | .threshold slot n => .fork (hash (slot,n,yes,no)) (some (.bin .le (.lit n) (.read slot))) yes no
  | .not x => decideBasis initial m no yes x
  | .all x y => decideBasis initial m (decideBasis initial m yes no y) no x
  | .any x y => decideBasis initial m yes (decideBasis initial m yes no y) x

def meaning (initial : Store) (m : Memory) := decideBasis initial m (.lit true) (.lit false)

theorem decision (initial s : Store) (m : Memory) (b : Basis) (yes no : Formula) :
    (decideBasis initial m yes no b).eval s =
      if (meaning initial m b).eval s then yes.eval s else no.eval s := by
  unfold meaning
  induction b generalizing yes no with
  | all x y ix iy | any x y ix iy =>
    rw [decideBasis,decideBasis,ix,iy]
    conv => rhs; rw [ix,iy]
    cases (decideBasis initial m (.lit true) (.lit false) x).eval s <;> cases (decideBasis initial m (.lit true) (.lit false) y).eval s <;> rfl
  | not x ih =>
    rw [decideBasis,decideBasis,ih,ih (.lit false)]
    cases (decideBasis initial m (.lit true) (.lit false) x).eval s <;> rfl
  | phase which => cases which <;> simp only [decideBasis] <;> split <;> rfl
  | threshold => simp only [decideBasis,Formula.eval,Formula.combine]; split <;> rfl
  | _ => simp only [decideBasis]; split <;> rfl

structure Query where
  basis : Basis
  initial : Store
  -- All physical occurrences of each requested site must have this caller.
  tests : Std.HashMap String (List Cursor × Bool)
  linkedScope : Bool := false
  saveSlot : Option Nat := none
  invariants : Std.HashMap String Formula := {}

def provenance (q : Query) (m : Memory) : Formula :=
  match q.saveSlot, q.basis with
  | none, _ => .lit true
  | some slot, .picked menu j => Air.saved slot (m.hits.contains (.answered menu j))
  | _, _ => .lit false

def requirement (q : Query) (m : Memory) (ks : List Cursor) (id : String) (pass : Bool) : Formula :=
  match q.tests[id]? with
  | none => q.invariants[id]?.getD (.lit true)
  | some (caller,yes) =>
    if caller != ks || m.saved.isSome != q.linkedScope then .lit false
    else meaning q.initial m (if pass == yes then q.basis else .not q.basis)

abbrev Point := Cursor × List Cursor × Memory

def respects (q : Query) (m : Memory) (ks : List Cursor) (s : Store) : List Event → Prop
  | [.tested id pass] => (requirement q m ks id pass).eval s = true
  | _ => True

def linked (b : Basis) (m : Memory) (entry : Nat) :=
  ([Event.exit "seen241+415282",.chapterLink "seen241+415282" entry,.enter entry].foldl (update b) m)

/-- Universal tree over the concrete VM. No planner row is used as a proxy
for the history. A link is optional and has its own projected precondition. -/
inductive Safe (p : Compiled) (q : Query) : Point → Store → Prop where
  | exit {c m s line} (f : p.program.fetch c = some ⟨line,.returnmenu⟩)
      (saved : site p c line = "seen241+415282" → (provenance q m).eval s = true)
      (bird : ∀ entry, site p c line = "seen241+415282" →
        p.scenes.findIdx? (· == "seen163") = some entry →
        Safe p q (⟨entry,0⟩,[],linked q.basis m entry) (Replay.project s)) :
      Safe p q (c,[],m) s
  | menu {c m s line k n} (f : p.program.fetch c = some ⟨line,.menu k n⟩)
      (all : ∀ j, j < n →
        Safe p q (next c,[],[Event.beforeMenu (site p c line),.answered (site p c line) j].foldl
          (update q.basis) m) (s.write k j)) : Safe p q (c,[],m) s
  | auto {c ks m s d rest t es}
      (move : step p (state c ks s) .advance = some (state d rest t,es))
      (ok : respects q m ks s es)
      (tail : Safe p q (d,rest,es.foldl (update q.basis) m) t) : Safe p q (c,ks,m) s

variable {p : Compiled} {q : Query}

abbrev Result (p : Compiled) (q : Query) (k : Point) := Formula.Cert (Safe p q k)
abbrev Memo (p : Compiled) (q : Query) := Formula.Memo Point (Safe p q)

private def calculate (recall : ∀ k, StateM (Memo p q) (Result p q k))
    (key : Point) : StateM (Memo p q) (Result p q key) := do
  let (c,ks,m) := key
  let follow (frames : List Cursor) (d : Cursor) (rest : List Cursor)
      (move : ∀ s, step p (state c frames s) .advance = some (state d rest s,[])) :
      StateM (Memo p q) (Result p q (c,frames,m)) := do
    let r ← recall (d,rest,m)
    return ⟨r.val,fun s ok => .auto (move s) trivial (r.property s ok)⟩
  match h : p.program.fetch c with
  | none => return Formula.reject
  | some ⟨line,op⟩ =>
    let id := site p c line
    match op with
    | .returnmenu =>
      if empty : ks = [] then
        if atSave : id = "seen241+415282" then
          match dest : p.scenes.findIdx? (· == "seen163") with
          | some entry =>
            let r ← recall (⟨entry,0⟩,[],linked q.basis m entry)
            let keep := fun k => 12001 ≤ k && k ≤ 12069
            let out ← Formula.liftF (Formula.guardedJoin (provenance q m) (Formula.project keep r.val))
            return ⟨out.val, by
              intro s pass
              simp only [out.property,Bool.and_eq_true,Formula.project_eval keep s (Replay.project s) (Replay.projected s)] at pass
              subst ks
              refine .exit h (fun _ => pass.1) fun j _ found => ?_
              cases Option.some.inj (found.symm.trans dest)
              exact r.property _ pass.2⟩
          | none => return Formula.reject
        else return ⟨.lit true,by
          subst ks
          exact fun _ _ => .exit h (fun eq => False.elim (atSave eq)) fun _ eq _ => False.elim (atSave eq)⟩
      return Formula.reject
    | .menu k n =>
      let [] := ks | return Formula.reject
      let child := fun j => (next c,[],[Event.beforeMenu id,.answered id j].foldl (update q.basis) m)
      let r ← Formula.allChoices (fun (j : Fin n) s =>
          Safe p q (child j.val) (s.write k j.val)) fun j => do
        let a ← recall (child j.val)
        let out ← Formula.liftF (Formula.rewrite k (.lit j.val) a.val)
        return ⟨out.val,fun s ok => a.property _ (by simpa only [out.property,Expr.eval] using ok)⟩
      return ⟨r.val,fun s ok => .menu h fun j hj => r.property s ok ⟨j,hj⟩⟩
    | .test e dst =>
      let branch := fun pass d => (d,ks,update q.basis m (.tested id pass))
      -- Cut back edges at the phase test. A wrong phase guess makes the
      -- root precondition fail, even when both arms later rejoin.
      let predicted := if id == "seen230+32" then some (!m.again)
        else if id.startsWith "seen501+" && e == .bin .ne (.read 93) (.lit 0) then some m.second
        else none
      let a ← if predicted == some false then pure Formula.reject else recall (branch true (next c))
      let b ← if predicted == some true then pure Formula.reject else recall (branch false dst)
      let yes ← Formula.liftF (Formula.join none (requirement q m ks id true) a.val)
      let no ← Formula.liftF (Formula.join none (requirement q m ks id false) b.val)
      let out ← Formula.liftF (Formula.join (some e) yes.val no.val)
      return ⟨out.val,by
        intro s pass
        simp only [out.property,yes.property,no.property,Formula.combine,Bool.and_eq_true] at pass
        cases test : (e.eval s != 0) <;> simp [test] at pass
        · exact .auto (es := [.tested id false])
            (by simp [step,transition,events,state,h,execute,id,test] <;> simp_all [bne_iff_ne]) pass.1 (b.property s pass.2)
        · exact .auto (es := [.tested id true])
            (by simp [step,transition,events,state,h,execute,id,test] <;> simp_all [bne_iff_ne]) pass.1 (a.property s pass.2)⟩
    | .set k e =>
      let r ← recall (next c,ks,update q.basis m (.wrote id))
      let out ← Formula.liftF (Formula.rewrite k e r.val)
      return ⟨out.val,by
        intro s pass
        rw [out.property] at pass
        exact .auto (es := [.wrote id]) (by simp [step,transition,events,state,h,execute,id]) trivial (r.property _ pass)⟩
    | .jump d => follow ks d ks (by simp [step,transition,events,state,h,execute])
    | .call d => follow ks d (next c :: ks) (by simp [step,transition,events,state,h,execute])
    | .ret =>
      match ks with
      | [] => return Formula.reject
      | d :: rest => follow (d :: rest) d rest (by simp [step,transition,events,state,h,execute])
    | .stop => return Formula.reject

/-- Pending recurrences and exhaustion contribute false, never a proof. -/
private def solve (key : Point) : Nat → StateM (Memo p q) (Result p q key)
  | 0 => pure Formula.reject
  | fuel+1 => do
    if let some r := (← get).states.get? key then return r
    modify fun m => {m with states := m.states.insert key Formula.reject}
    let r ← calculate (fun k => solve k fuel) key
    modify fun m => {m with states := m.states.insert key r}
    return r

def proofTree (p : Compiled) (q : Query) (entry : Nat) :=
  (solve (p := p) (q := q) (⟨entry,0⟩,[],update q.basis {} (.enter entry))
    (p.program.foldl (fun n xs => n + xs.size) 0 * 2)).run' {}

def check (p : Compiled) (q : Query) (entry : Nat) :=
  ((Formula.evaluate q.initial (proofTree p q entry).val).run' {}).val

theorem check_sound {entry} (ok : check p q entry = true) :
    Safe p q (⟨entry,0⟩,[],update q.basis {} (.enter entry)) q.initial :=
  (proofTree p q entry).property q.initial (((Formula.evaluate q.initial _).run' {}).property.trans ok)

def Live (p : Compiled) (q : Query) (s : State) (m : Memory) : Prop :=
  ∀ c, s.cursor = some c → Safe p q (c,s.stack,m) s.regs

private theorem live_move {s t a m es} (live : Live p q s m)
    (taken : step p s a = some (t,es)) : Live p q t (es.foldl (update q.basis) m) := by
  obtain ⟨_|c,ks,r⟩ := s
  · simp [step,transition] at taken
  have safe := live c rfl
  change Safe p q (c,ks,m) r at safe
  cases safe with
  | exit f =>
    cases a <;> simp [step,transition,f,execute,guard] at taken
    obtain ⟨rfl,rfl⟩ := taken
    simp [Live]
  | menu f all =>
    cases a <;> simp [step,transition,events,f,execute,guard] at taken
    split at taken <;> try contradiction
    obtain ⟨rfl,rfl⟩ := taken
    intro d eq
    cases eq
    exact all _ (by assumption)
  | auto move _ tail =>
    cases a with
    | advance =>
      have eq := Option.some.inj (taken.symm.trans move)
      cases eq
      intro d pos
      cases pos
      exact tail
    | choose =>
      cases f : p.program.fetch c with
      | none => simp [step,transition,f] at taken
      | some ins =>
        cases ins with
        | mk line op =>
          cases op <;> simp [step,transition,execute,state,f] at taken move

theorem prefix_safe {entry s m} (ok : check p q entry = true)
    (path : Prefix p (update q.basis) {} (state ⟨entry,0⟩ [] q.initial) s m) :
    Live p q s m := by
  induction path with
  | enter origin =>
    cases origin
    intro c pos
    cases pos
    exact check_sound ok
  | move _ taken ih => exact live_move ih taken
  | @link s t m bird _ taken dest ih =>
    obtain ⟨_|c,ks,r⟩ := s
    · simp [step,transition] at taken
    have safe := ih c rfl
    change Safe p q (c,ks,m) r at safe
    cases safe with
    | exit f _ link =>
      simp [step,transition,events,f,execute,guard] at taken
      intro d pos
      cases pos
      exact link bird taken.2 dest
    | menu f => simp [step,transition,f,execute] at taken
    | auto move _ _ =>
      cases f : p.program.fetch c with
      | none => simp [step,transition,f] at taken
      | some ins =>
        cases ins with
        | mk line op =>
          cases op <;> simp [step,transition,events,execute,state,f,guard] at taken move
          split at move
          · simp at move
          · contradiction

theorem invariant_at_test {entry c ks r m line e dst inv}
    (ok : check p q entry = true)
    (path : Prefix p (update q.basis) {} (state ⟨entry,0⟩ [] q.initial) (state c ks r) m)
    (fetch : p.program.fetch c = some ⟨line,.test e dst⟩)
    (free : q.tests[site p c line]? = none)
    (bound : q.invariants[site p c line]? = some inv) : inv.eval r = true := by
  have safe := prefix_safe ok path c rfl
  change Safe p q (c,ks,m) r at safe
  cases safe with
  | exit f | menu f => simp [fetch] at f
  | @auto _ _ _ _ _ _ _ es move test _ =>
    simp [step,transition,state,events,fetch,execute] at move
    rw [← move.2] at test
    simpa [respects,requirement,free,bound] using test

theorem saved_at_exit {entry c ks r m line slot menu j}
    (ok : check p q entry = true)
    (path : Prefix p (update q.basis) {} (state ⟨entry,0⟩ [] q.initial) (state c ks r) m)
    (fetch : p.program.fetch c = some ⟨line,.returnmenu⟩)
    (hit : site p c line = "seen241+415282")
    (track : q.basis = .picked menu j) (dest : q.saveSlot = some slot)
    (lo : 12001 ≤ slot) (hi : slot ≤ 12069) :
    (Replay.project r).read slot = 1 ↔ Event.answered menu j ∈ m.hits := by
  have safe := prefix_safe ok path c rfl
  change Safe p q (c,ks,m) r at safe
  cases safe with
  | menu f => simp [fetch] at f
  | auto move => cases ks <;> simp [step,transition,state,fetch,execute,guard] at move <;> contradiction
  | exit f saved =>
    simp [fetch] at f
    subst_vars
    have h := saved hit
    simp only [provenance,track,dest] at h
    rw [Replay.projected,if_pos (by simp [lo,hi])]
    simpa using Air.saved_pick_iff h

/-- Agreement holds at each reached parent, before observing its arm.
Missing (short-circuited) parents do not acquire a Boolean value. -/
theorem basis_iff_arm {entry c ks r m line e dst caller yes}
    (ok : check p q entry = true)
    (path : Prefix p (update q.basis) {} (state ⟨entry,0⟩ [] q.initial) (state c ks r) m)
    (fetch : p.program.fetch c = some ⟨line,.test e dst⟩)
    (bound : q.tests[site p c line]? = some (caller,yes)) :
    ks = caller ∧ m.saved.isSome = q.linkedScope ∧
      ((meaning q.initial m q.basis).eval r = true ↔ (e.eval r != 0) = yes) := by
  have safe := prefix_safe ok path c rfl
  change Safe p q (c,ks,m) r at safe
  cases safe with
  | exit f | menu f => simp [fetch] at f
  | @auto _ _ _ _ _ _ _ es move test _ =>
    have obs : es = [.tested (site p c line) (e.eval r != 0)] := by
      simp [step,transition,state,events,fetch,execute] at move
      exact move.2.symm
    subst es
    simp only [respects,requirement,bound] at test
    split at test
    · contradiction
    rename_i scope
    simp at scope
    refine ⟨scope.1.symm,scope.2,?_⟩
    split at test
    · rename_i eq
      exact iff_of_true test (eq_of_beq eq)
    · rename_i ne
      rw [meaning,decideBasis,decision] at test
      change (decideBasis _ _ _ _ _).eval _ = true ↔ _
      simp [Formula.eval] at test
      simp [meaning] at test
      exact iff_of_false (by simp [test]) (fun eq => ne (by simp [eq]))

/-- An automatic interval stops before the first test, input or exit, with
the exact caller. No selection or test can occur in the interior. -/
inductive Interval (p : Compiled) : State → List Slot → String → Store → Prop where
  | stop {c s line op} (f : p.program.fetch c = some ⟨line,op⟩)
      (boundary : match op with
        | .menu .. | .test .. | .returnmenu => True
        | _ => False) :
      Interval p (state c [] s) [] (site p c line) s
  | control {s t w id r} (move : step p s .advance = some (t,[]))
      (same : s.regs = t.regs) (tail : Interval p t w id r) :
      Interval p s w id r
  | write {c ks s line k e w id r}
      (f : p.program.fetch c = some ⟨line,.set k e⟩)
      (tail : Interval p (state (next c) ks (s.write k (e.eval s))) w id r) :
      Interval p (state c ks s) (k :: w) id r

theorem fresh_until_read {s w id r k} (path : Interval p s w id r) (clean : k ∉ w) :
    r.read k = s.regs.read k := by
  induction path with
  | stop => rfl
  | control _ same _ ih => rw [same]; exact ih clean
  | write _ _ ih =>
    simp at clean
    rw [ih clean.2]
    simp [state,Store.read_write,clean.1]

structure Arrival (p : Compiled) (c : Cursor) (ks : List Cursor) where
  id : String
  writes : List Slot
  sound : ∀ s, ∃ t, Interval p (state c ks s) writes id t

def first (p : Compiled) (c : Cursor) (ks : List Cursor) : Nat → Option (Arrival p c ks)
  | 0 => none
  | fuel+1 => do
    let follow (frames : List Cursor) (d : Cursor) (rest : List Cursor)
        (move : ∀ s, step p (state c frames s) .advance = some (state d rest s,[])) :
        Option (Arrival p c frames) := do
      let a ← first p d rest fuel
      return ⟨a.id,a.writes,fun s => by
        obtain ⟨t,path⟩ := a.sound s
        exact ⟨t,.control (move s) rfl path⟩⟩
    match h : p.program.fetch c with
    | none => none
    | some ⟨line,op⟩ =>
      match op with
      | .jump d => follow ks d ks (by simp [step,transition,events,state,h,execute])
      | .call d => follow ks d (next c :: ks) (by simp [step,transition,events,state,h,execute])
      | .ret =>
        match ks with
        | [] => none
        | d :: rest => follow (d :: rest) d rest (by simp [step,transition,events,state,h,execute])
      | .set k e =>
        let a ← first p (next c) ks fuel
        return ⟨a.id,k :: a.writes,fun s => by
          obtain ⟨t,path⟩ := a.sound (s.write k (e.eval s))
          exact ⟨t,.write h path⟩⟩
      | .stop => none
      | .test .. | .menu .. | .returnmenu =>
        if empty : ks = [] then
          return ⟨site p c line,[],by subst ks; exact fun s => ⟨s,.stop h trivial⟩⟩
        none

structure Fork (p : Compiled) (c : Cursor) where
  line : Nat
  expr : Expr
  dst : Cursor
  fetch : p.program.fetch c = some ⟨line,.test expr dst⟩
  pass : Arrival p (next c) []
  fail : Arrival p dst []

def fork (p : Compiled) (c : Cursor) (fuel : Nat) : Option (Fork p c) := do
  match f : p.program.fetch c with
  | some ⟨line,.test e dst⟩ => return ⟨line,e,dst,f,← first p (next c) [] fuel,← first p dst [] fuel⟩
  | _ => none

def Fork.target {c} (f : Fork p c) (pass : Bool) := if pass then f.pass.id else f.fail.id

/-- Both edges are certified before any filtering. Only the selected
successor is evaluated, even when two outcomes later reconverge. -/
theorem short_circuit_first {c} (f : Fork p c) (s : Store) :
    let pass := f.expr.eval s != 0
    ∃ t w r, step p (state c [] s) .advance = some (t,[.tested (site p c f.line) pass]) ∧
      Interval p t w (f.target pass) r := by
  dsimp only
  cases h : (f.expr.eval s != 0)
  · obtain ⟨r,path⟩ := f.fail.sound s
    exact ⟨_,_,r,by simp [step,transition,events,state,f.fetch,h,execute] <;> simp_all [bne_iff_ne],path⟩
  · obtain ⟨r,path⟩ := f.pass.sound s
    exact ⟨_,_,r,by simp [step,transition,events,state,f.fetch,h,execute] <;> simp_all [bne_iff_ne],path⟩

/-- The basis is deliberately small. Writer observations stay in proof
diagnostics when there is no compact question in terms of player choices. -/
def residual (air : Bool) (k : Slot) : Option Basis :=
  if air then match k with
    | 75 => some (.written "seen220+25996")
    | 31 => some (.written "seen241+138938")
    | 66 => some (.any (.written "seen241+276570")
                    (.any (.written "seen241+276610") (.written "seen241+276816")))
    | 84 => some (.written "seen240+271762")
    | 82 => some (.any (.written "seen240+155662") (.written "seen260+71284"))
    | 81 => some (.any (.picked "seen230+31900" 2) (.picked "seen230+220762" 2))
    | 92 => some (.any (.picked "seen501+292662" 2)
                    (.any (.picked "seen501+318248" 1) (.picked "seen501+330448" 1)))
    | _ => none
  else match k with
    | 23 => some (.any (.picked "seen130+42828" 0)
                   (.any (.picked "seen130+47746" 0) (.picked "seen130+51480" 0)))
    | 32 => some (.observed "seen140+226414" false)
    | 38 => some (.not (.any (.observed "seen160+177364" false) (.observed "seen160+177434" false)))
    | _ => none

def UniqueResult {α : Type} (P : α → Prop) := ∃ x, P x ∧ ∀ y, P y → y = x

theorem partition_total_unique {entry c r m yes}
    (ok : check p q entry = true)
    (path : Prefix p (update q.basis) {} (state ⟨entry,0⟩ [] q.initial) (state c [] r) m)
    (f : Fork p c) (bound : q.tests[site p c f.line]? = some ([],yes)) :
    UniqueResult fun result : Bool × String => result.1 = (meaning q.initial m q.basis).eval r ∧
      result.2 = f.target (if result.1 then yes else !yes) ∧
      result.2 = f.target (f.expr.eval r != 0) := by
  have iff := (basis_iff_arm ok path f.fetch bound).2.2
  have eq : (if (meaning q.initial m q.basis).eval r then yes else !yes) =
      (f.expr.eval r != 0) := by
    cases yes <;> cases h : (f.expr.eval r != 0) <;> simp_all
  refine ⟨((meaning q.initial m q.basis).eval r,f.target (f.expr.eval r != 0)),⟨rfl,?_,rfl⟩,?_⟩
  · exact congrArg f.target eq.symm
  exact fun _ hyp => Prod.ext hyp.1 hyp.2.2

/-- Follow the selected menu's own dispatch, without consuming another
answer. Once the selector is no longer being tested, use the same first
checkpoint certificate as for the outgoing arms. -/
inductive Automatic (p : Compiled) : State → String → Prop where
  | finish {s w id t} (path : Interval p s w id t) : Automatic p s id
  | more {s t es id} (move : step p s .advance = some (t,es))
      (tail : Automatic p t id) : Automatic p s id

def dispatch (p : Compiled) (k j : Nat) (c : Cursor) :
    Nat → Option {id : String // ∀ s : Store, Automatic p (state c [] (s.write k j)) id}
  | 0 => none
  | fuel+1 => do
    match h : p.program.fetch c with
    | some ⟨line,.test (.bin .eq (.read slot) (.lit v)) dst⟩ =>
      if eq : slot = k then
        let d := if (j : Int) = v then next c else dst
        let a ← dispatch p k j d fuel
        return ⟨a.val,fun s => .more (es := [.tested (site p c line) (j == v)])
          (by subst slot; by_cases yes : (j : Int) = v <;>
            simp [step,transition,state,events,h,execute,Expr.eval,Store.read_write,truth,d,yes])
          (a.property s)⟩
      else
        let a ← first p c [] (fuel+1)
        return ⟨a.id,fun s => by obtain ⟨_,path⟩ := a.sound (s.write k j); exact .finish path⟩
    | some ⟨_,.jump d⟩ =>
      let a ← dispatch p k j d fuel
      return ⟨a.val,fun s => .more (es := [])
        (by simp [step,transition,state,events,h,execute]) (a.property s)⟩
    | _ =>
      let a ← first p c [] (fuel+1)
      return ⟨a.id,fun s => by obtain ⟨_,path⟩ := a.sound (s.write k j); exact .finish path⟩

theorem after_answer {c k n j line fuel id}
    (f : p.program.fetch c = some ⟨line,.menu k n⟩) (valid : j < n)
    (ok : (dispatch p k j (next c) fuel).map Subtype.val = some id) (s : Store) :
    ∃ t, step p (state c [] s) (.choose j) =
      some (t,[.beforeMenu (site p c line),.answered (site p c line) j]) ∧ Automatic p t id := by
  cases result : dispatch p k j (next c) fuel with
  | none => simp [result] at ok
  | some cert =>
    simp [result] at ok
    subst id
    exact ⟨_,by simp [step,transition,state,events,f,execute,guard,valid],cert.property s⟩

/-- The empty caller used by menu dispatch is a consequence of the
checked root, not an assumption about a physical menu coordinate. -/
theorem menu_caller {entry c ks r m line k n}
    (ok : check p q entry = true)
    (path : Prefix p (update q.basis) {} (state ⟨entry,0⟩ [] q.initial) (state c ks r) m)
    (fetch : p.program.fetch c = some ⟨line,.menu k n⟩) : ks = [] := by
  have safe := prefix_safe ok path c rfl
  change Safe p q (c,ks,m) r at safe
  cases safe with
  | exit f => simp [fetch] at f
  | menu => rfl
  | auto move => simp [step,transition,state,fetch,execute] at move

end KeyGuides.Condition
