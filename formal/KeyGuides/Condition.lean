import KeyGuides.Monitor

namespace KeyGuides.Condition
open Reduction Observation

abbrev Contributions := Std.HashMap Event Kanon.Change

def contribute (writes : Contributions) (v : Int) (e : Event) : Int :=
  (writes[e]?.map (Kanon.Change.apply v)).getD v

def counterPlan (k : Slot) (writes : Contributions)
    (tests : Std.HashMap String Formula) : Monitor.Plan Int where
  start := 0
  update := contribute writes
  again := fun _ => false
  second := fun _ => false
  requirement := fun v _ id _ => match tests[id]? with
    | none => .lit true
    | some inv => .fork (hash (v,inv)) none inv
        (Kanon.assertion (.bin .eq (.read k) (.lit v)))

def counterSpec (initial : Store) (k : Slot) (writes : Contributions)
    (tests : Std.HashMap String Formula) : Monitor.Spec Int :=
  ⟨counterPlan k writes tests,initial⟩

theorem counter_history {p : Compiled} {initial k writes tests entry c ks r xs line e dst inv}
    (ok : Monitor.check p (counterSpec initial k writes tests) entry = true)
    (path : History p (state ⟨entry,0⟩ [] initial) (state c ks r) xs)
    (fetch : p.program.fetch c = some ⟨line,.test e dst⟩)
    (bound : tests[site p c line]? = some inv) :
    inv.eval r = true ∧ r.read k = xs.foldl (contribute writes) 0 := by
  have h := (Monitor.prefix_safe ok (path.project (contribute writes) 0)).at_test fetch
  simpa [counterSpec,counterPlan,bound,Formula.eval,Formula.combine,Kanon.assertion,Expr.eval,truth] using h

theorem counter_arm {p : Compiled} {initial k writes tests entry c ks r xs line op n dst inv}
    (ok : Monitor.check p (counterSpec initial k writes tests) entry = true)
    (path : History p (state ⟨entry,0⟩ [] initial) (state c ks r) xs)
    (fetch : p.program.fetch c = some ⟨line,.test (.bin op (.read k) (.lit n)) dst⟩)
    (bound : tests[site p c line]? = some inv) :
    let v := xs.foldl (contribute writes) 0
    let pass := Expr.eval r (.bin op (.lit v) (.lit n)) != 0
    transition p.program (state c ks r) .advance =
      some (state (if pass then next c else dst) ks r) := by
  have eq := (counter_history ok path fetch bound).2
  dsimp only
  rw [state,transition_some fetch]
  cases op <;> simp only [execute,Expr.eval,eq] <;> split <;> rfl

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
  | .answered id j =>
    {m with again := m.again || Monitor.again id j, second := m.second || Monitor.second id}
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

def spec (q : Query) : Monitor.Spec Memory where
  initial := q.initial
  start := {}
  update := update q.basis
  again := Memory.again
  second := Memory.second
  requirement := requirement q
  provenance := provenance q

variable {p : Compiled} {q : Query}

def check (p : Compiled) (q : Query) := Monitor.check p (spec q)

theorem prefix_safe {entry s m} (ok : check p q entry = true)
    (path : Prefix p (update q.basis) {} (state ⟨entry,0⟩ [] q.initial) s m) :
    Monitor.Live p (spec q) s m := Monitor.prefix_safe ok path

theorem invariant_at_test {entry c ks r m line e dst inv}
    (ok : check p q entry = true)
    (path : Prefix p (update q.basis) {} (state ⟨entry,0⟩ [] q.initial) (state c ks r) m)
    (fetch : p.program.fetch c = some ⟨line,.test e dst⟩)
    (free : q.tests[site p c line]? = none)
    (bound : q.invariants[site p c line]? = some inv) : inv.eval r = true := by
  simpa [spec,requirement,free,bound] using (prefix_safe ok path).at_test fetch

theorem saved_at_exit {entry c ks r m line slot menu j}
    (ok : check p q entry = true)
    (path : Prefix p (update q.basis) {} (state ⟨entry,0⟩ [] q.initial) (state c ks r) m)
    (fetch : p.program.fetch c = some ⟨line,.returnmenu⟩)
    (hit : site p c line = "seen241+415282")
    (track : q.basis = .picked menu j) (dest : q.saveSlot = some slot)
    (lo : 12001 ≤ slot) (hi : slot ≤ 12069) :
    (Replay.project r).read slot = 1 ↔ Event.answered menu j ∈ m.hits := by
  have h := (prefix_safe ok path).at_exit fetch |>.2 hit
  simp only [spec,provenance,track,dest] at h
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
  have test := (prefix_safe ok path).at_test fetch
  simp only [spec,requirement,bound] at test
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

/-- A trace consumes exactly the supplied menu coordinates, including across
the optional DREAM handoff. Automatic instructions cannot consume a pick. -/
inductive FiresAfter (vm : Compiled) (id : String) : State → List Required.Pick → Bool → Prop where
  | hit {s c line e dst} (pos : s.cursor = some c)
      (fetch : vm.program.fetch c = some ⟨line,.test e dst⟩) (name : site vm c line = id) :
      FiresAfter vm id s [] (e.eval s.regs != 0)
  | auto {s t xs b} (move : transition vm.program s .advance = some t)
      (tail : FiresAfter vm id t xs b) : FiresAfter vm id s xs b
  | choice {s t xs b menu j} (move : step vm s (.choose j) =
      some (t,[.beforeMenu menu,.answered menu j]))
      (tail : FiresAfter vm id t xs b) : FiresAfter vm id s ((menu,j)::xs) b
  | link {s t xs b entry} (move : step vm s .advance = some (t,[.exit "seen241+415282"]))
      (bird : vm.scenes.findIdx? (· == "seen163") = some entry)
      (tail : FiresAfter vm id (state ⟨entry,0⟩ [] (Replay.project s.regs)) xs b) :
      FiresAfter vm id s xs b

def traceArm (vm : Compiled) (id : String) (s : State) (xs : List Required.Pick) :
    Nat → Option {b // FiresAfter vm id s xs b}
  | 0 => none
  | fuel+1 => do
    let some c := s.cursor | none
    if pos : s.cursor = some c then
      match f : vm.program.fetch c with
      | some ⟨line,.test _ _⟩ =>
        if name : site vm c line = id then
          match xs with
          | [] => return ⟨_,.hit pos f name⟩
          | _ => none
        else
          let some t := transition vm.program s .advance | none
          if h : transition vm.program s .advance = some t then
            let a ← traceArm vm id t xs fuel
            return ⟨_,.auto h a.property⟩
          else none
      | some ⟨_,.menu ..⟩ =>
        match xs with
        | [] => none
        | (menu,j)::rest =>
          let some (t,_) := step vm s (.choose j) | none
          if h : step vm s (.choose j) = some (t,[.beforeMenu menu,.answered menu j]) then
            let a ← traceArm vm id t rest fuel
            return ⟨_,.choice h a.property⟩
          else none
      | some ⟨_,.returnmenu⟩ =>
        let some (t,_) := step vm s .advance | none
        let some entry := vm.scenes.findIdx? (· == "seen163") | none
        if h : step vm s .advance = some (t,[.exit "seen241+415282"]) then
          if bird : vm.scenes.findIdx? (· == "seen163") = some entry then
            let a ← traceArm vm id (state ⟨entry,0⟩ [] (Replay.project s.regs)) xs fuel
            return ⟨_,.link h bird a.property⟩
          else none
        else none
      | _ =>
        match h : transition vm.program s .advance with
        | none => none
        | some t =>
          let a ← traceArm vm id t xs fuel
          return ⟨_,.auto h a.property⟩
    else none

structure Flip where
  history : Nat
  prior : List Required.Pick
  pick : Required.Pick
  alternative : Nat
  later : List Required.Pick
  deriving Lean.ToJson

def Flip.inputs (w : Flip) (j : Nat) := w.prior ++ (w.pick.1,j)::w.later

def counterfactual (vm : Compiled) (id : String) (s : State) (yes : Bool) (w : Flip) (fuel : Nat) :=
  w.pick.2 != w.alternative &&
  (traceArm vm id s (w.inputs w.pick.2) fuel).any (·.val == yes) &&
  (traceArm vm id s (w.inputs w.alternative) fuel).any (·.val == !yes)

theorem independent_causal {vm id s yes w fuel}
    (ok : counterfactual vm id s yes w fuel = true) :
    w.pick.2 ≠ w.alternative ∧ FiresAfter vm id s (w.inputs w.pick.2) yes ∧
      FiresAfter vm id s (w.inputs w.alternative) (!yes) := by
  unfold counterfactual at ok
  cases h : traceArm vm id s (w.inputs w.pick.2) fuel <;>
    cases k : traceArm vm id s (w.inputs w.alternative) fuel <;> simp [h,k] at ok
  rename_i a b
  exact ⟨ok.1.1,ok.1.2 ▸ a.property,ok.2 ▸ b.property⟩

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
  | returned {c ks s d line w id r} (f : p.program.fetch c = some ⟨line,.ret⟩)
      (tail : Interval p (state d ks s) w id r) :
      Interval p (state c (d :: ks) s) w id r
  | write {c ks s line k e w id r}
      (f : p.program.fetch c = some ⟨line,.set k e⟩)
      (tail : Interval p (state (next c) ks (s.write k (e.eval s))) w id r) :
      Interval p (state c ks s) (k :: w) id r

theorem fresh_until_read {s w id r k} (path : Interval p s w id r) (clean : k ∉ w) :
    r.read k = s.regs.read k := by
  induction path with
  | stop => rfl
  | returned _ _ ih => exact ih clean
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
      | .jump d => follow ks d ks (by intro s; rw [step_fetch h]; rfl)
      | .call d => follow ks d (next c :: ks) (by intro s; rw [step_fetch h]; rfl)
      | .ret =>
        match ks with
        | [] => none
        | d :: rest =>
          let a ← first p d rest fuel
          return ⟨a.id,a.writes,fun s => by
            obtain ⟨t,path⟩ := a.sound s
            exact ⟨t,.returned h path⟩⟩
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
    exact ⟨_,_,r,by rw [step_fetch f.fetch]; simp only [execute,state,eventsOp,h]; rfl,path⟩
  · obtain ⟨r,path⟩ := f.pass.sound s
    exact ⟨_,_,r,by rw [step_fetch f.fetch]; simp only [execute,state,eventsOp,h]; rfl,path⟩

open Lean in
def expression : Basis → Except String Json
  | .written id => pure <| Json.mkObj [("kind",.str "written"),("site",.str id)]
  | .picked id j => pure <| Json.mkObj [("kind",.str "picked"),("menu",.str id),("index",toJson j)]
  | .observed id pass => pure <| Json.mkObj [("kind",.str "observed"),("site",.str id),("pass",toJson pass)]
  | .not b => do return Json.mkObj [("kind",.str "not"),("child",← expression b)]
  | .any x y => do return Json.mkObj [("kind",.str "any"),("left",← expression x),("right",← expression y)]
  | _ => throw "Unsupported outcome expression"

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
          (by
            subst slot
            rw [step_fetch h]
            simp only [eventsOp,execute,state,Expr.eval,Store.read_write,ite_true,d]
            by_cases eq : (j : Int) = v
            · rw [if_pos eq,beq_iff_eq.mpr eq]; rfl
            · rw [if_neg eq,beq_eq_false_iff_ne.mpr eq]; rfl)
          (a.property s)⟩
      else
        let a ← first p c [] (fuel+1)
        return ⟨a.id,fun s => by obtain ⟨_,path⟩ := a.sound (s.write k j); exact .finish path⟩
    | some ⟨_,.jump d⟩ =>
      let a ← dispatch p k j d fuel
      return ⟨a.val,fun s => .more (es := [])
        (by rw [step_fetch h]; rfl) (a.property s)⟩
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
    exact ⟨_,by rw [step_fetch f,execute_menu,if_pos valid]; rfl,cert.property s⟩

/-- The empty caller used by menu dispatch is a consequence of the
checked root, not an assumption about a physical menu coordinate. -/
theorem menu_caller {entry c ks r m line k n}
    (ok : check p q entry = true)
    (path : Prefix p (update q.basis) {} (state ⟨entry,0⟩ [] q.initial) (state c ks r) m)
    (fetch : p.program.fetch c = some ⟨line,.menu k n⟩) : ks = [] := by
  exact ((prefix_safe ok path).at_menu fetch).1

/-- A phase is scoped to the answer just consumed. The first arm is
a physical menu. The later arm can contain additional automatic tests. -/
structure PhaseArm where
  pick : Required.Pick
  stage : String
  search : Bool
  later : Bool
  firstMenu : String
  deriving Lean.ToJson

structure MemoryAtMenu where
  again : Bool := false
  second : Bool := false
  picks : List Required.Pick := []
  deriving DecidableEq

def remember (watch : List Required.Pick) (m : MemoryAtMenu) (a : Required.Pick) : MemoryAtMenu :=
  ⟨m.again || Monitor.again a.1 a.2, m.second || Monitor.second a.1,
    if watch.contains a then a :: m.picks else m.picks⟩

def phaseValid (a : PhaseArm) (m : MemoryAtMenu) (dest : String) :=
  ((if a.search then m.second else m.again) == a.later) &&
    ((dest == a.firstMenu) == !a.later)

structure Case where
  picks : List Required.Pick
  minimum : Option Nat
  exclude : Option Required.Pick
  target : String
  deriving Lean.ToJson

structure Split where
  pick : Required.Pick
  cases : List Case
  otherwise : String
  deriving Lean.ToJson

def applies (m : MemoryAtMenu) (score : Int) (c : Case) :=
  c.picks.all m.picks.contains &&
    c.minimum.all (fun n => n ≤ score) && !c.exclude.any m.picks.contains
def Split.result (d : Split) (m : MemoryAtMenu) (score : Int) :=
  ((d.cases.find? (applies m score)).map Case.target).getD d.otherwise

/-- Candidates only. The score is the certified pre-answer total. A
missing earlier menu does not satisfy a positive pick test. -/
def splits (air : Bool) : List Split :=
  if air then
    [⟨("seen241+205452",0),
      [⟨[("seen210+4398",0),("seen210+30504",0),("seen220+161060",0),("seen241+131190",0)],
        none,none,"seen241+415282"⟩],"seen241+354840"⟩]
  else
    let gate := ("seen130+158864",1)
    let early := fun j => Split.mk ("seen160+165324",j)
      [⟨[("seen140+171428",0)],none,none,"seen160+192752"⟩,
       ⟨[gate],some 15,none,"seen160+210736"⟩] "seen166+37308"
    [early 0,early 1,⟨("seen180+183238",0),
      [⟨[gate],some 19,some ("seen160+213314",1),"seen410+16002"⟩],"seen180+229770"⟩]

def watch (ds : List Split) := ds.flatMap fun d =>
  d.cases.flatMap fun c => c.picks ++ c.exclude.toList

def accepts (g : Graph) (arms : List PhaseArm) (ds : List Split)
    (i : Nat) (m : MemoryAtMenu) (j : Nat) : Bool :=
  let r := g.rows[i]!
  let a := (r.site,j)
  let dest := g.rows[r.children[j]!]!.site
  (arms.all fun arm => arm.pick != a || phaseValid arm (remember (watch ds) m a) dest) &&
    ds.all fun d => d.pick != a || d.result m (g.scores[i]?.getD 0) == dest

def valid (g : Graph) (arms : List PhaseArm) (ds : List Split) :=
  let advance := remember (watch ds)
  Monitor.Table.closed g {} advance (Monitor.Table.build g {} advance) (accepts g arms ds)

variable {graph : Graph} {arms : List PhaseArm} {ds : List Split} {i j : Nat} {mem : MemoryAtMenu}

theorem live_phase_arms (ok : valid graph arms ds = true)
    (path : Monitor.Table.AtRow graph {} (remember (watch ds)) i mem)
    (b : i < graph.rows.size) (v : j < graph.rows[i].children.size)
    {a : PhaseArm} (bound : a ∈ arms) (same : a.pick = (graph.rows[i].site,j)) :
    phaseValid a (remember (watch ds) mem a.pick) graph.rows[graph.rows[i].children[j]]!.site = true := by
  have h := Monitor.Table.all_prefixes ok path b v
  simpa [getElem!_pos,b,v,same] using List.all_eq_true.mp (Bool.and_eq_true_iff.mp h).1 a bound

theorem decision_split (ok : valid graph arms ds = true)
    (path : Monitor.Table.AtRow graph {} (remember (watch ds)) i mem)
    (b : i < graph.rows.size) (v : j < graph.rows[i].children.size)
    {d : Split} (bound : d ∈ ds) (same : d.pick = (graph.rows[i].site,j)) :
    d.result mem (graph.scores[i]?.getD 0) = graph.rows[graph.rows[i].children[j]]!.site := by
  have h := Monitor.Table.all_prefixes ok path b v
  simpa [getElem!_pos,b,v,same] using List.all_eq_true.mp (Bool.and_eq_true_iff.mp h).2 d bound

theorem published_split_unique (ok : valid graph arms ds = true)
    (path : Monitor.Table.AtRow graph {} (remember (watch ds)) i mem)
    (b : i < graph.rows.size) (v : j < graph.rows[i].children.size)
    {d : Split} (bound : d ∈ ds) (same : d.pick = (graph.rows[i].site,j)) :
    UniqueResult fun selected : Option Case =>
      selected = d.cases.find? (applies mem (graph.scores[i]?.getD 0)) ∧
      (selected.map Case.target).getD d.otherwise = graph.rows[graph.rows[i].children[j]]!.site := by
  exact ⟨_,⟨rfl,decision_split ok path b v bound same⟩,fun _ h => h.1⟩

end KeyGuides.Condition
