import KeyGuides.Observation

namespace KeyGuides.Monitor
open Reduction Observation

-- The only two loop epochs in the pinned control graph. The checker
-- independently validates these predictions at the physical tests.
def again (id : String) (j : Nat) := id == "seen230+317108" && j == 0
def second (id : String) := ["seen501+305410","seen501+318248","seen501+330448"].contains id

structure Spec (α : Type) where
  initial : Store
  start : α
  update : α → Event → α
  again : α → Bool
  second : α → Bool
  requirement : α → List Cursor → String → Bool → Formula := fun _ _ _ _ => .lit true
  provenance : α → Formula := fun _ => .lit true
  boundary : α → String → Bool → Bool := fun _ _ _ => true

variable {α : Type}
abbrev Point (α : Type) := Cursor × List Cursor × α

def respects (q : Spec α) (m : α) (ks : List Cursor) (s : Store) : List Event → Prop
  | [.tested id pass] => (q.requirement m ks id pass).eval s = true
  | _ => True

def linked (q : Spec α) (m : α) (entry : Nat) :=
  ([Event.exit "seen241+415282",.chapterLink "seen241+415282" entry,.enter entry].foldl q.update m)

/-- Universal tree over the concrete VM. No planner row is used as a proxy
for the history. A link is optional and has its own projected precondition. -/
inductive Safe (p : Compiled) (q : Spec α) : Point α → Store → Prop where
  | exit {c m s line} (f : p.program.fetch c = some ⟨line,.returnmenu⟩)
      (atExit : q.boundary m (site p c line) true = true)
      (saved : site p c line = "seen241+415282" → (q.provenance m).eval s = true)
      (bird : ∀ entry, site p c line = "seen241+415282" →
        p.scenes.findIdx? (· == "seen163") = some entry →
        Safe p q (⟨entry,0⟩,[],linked q m entry) (Replay.project s)) :
      Safe p q (c,[],m) s
  | menu {c m s line k n} (f : p.program.fetch c = some ⟨line,.menu k n⟩)
      (atMenu : q.boundary m (site p c line) false = true)
      (all : ∀ j, j < n →
        Safe p q (next c,[],[Event.beforeMenu (site p c line),.answered (site p c line) j].foldl
          q.update m) (s.write k j)) : Safe p q (c,[],m) s
  | auto {c ks m s d rest t es}
      (move : step p (state c ks s) .advance = some (state d rest t,es))
      (ok : respects q m ks s es)
      (tail : Safe p q (d,rest,es.foldl q.update m) t) : Safe p q (c,ks,m) s

variable {p : Compiled} {q : Spec α}

def Live (p : Compiled) (q : Spec α) (s : State) (m : α) : Prop :=
  ∀ c, s.cursor = some c → Safe p q (c,s.stack,m) s.regs

/-- As in Clannad's RunMonitor, discharge the policy on the concrete
pre-state and the arm actually taken, independently of its successor. -/
theorem Live.at_test {c ks r m line e dst}
    (live : Live p q (state c ks r) m)
    (fetch : p.program.fetch c = some ⟨line,.test e dst⟩) :
    (q.requirement m ks (site p c line) (e.eval r != 0)).eval r = true := by
  have safe := live c rfl
  change Safe p q (c,ks,m) r at safe
  cases safe with
  | exit f | menu f => simp [fetch] at f
  | auto move test =>
    simp [step,transition,state,events,fetch,execute] at move
    rw [← move.2] at test
    exact test

theorem Live.at_menu {c ks r m line k n}
    (live : Live p q (state c ks r) m)
    (fetch : p.program.fetch c = some ⟨line,.menu k n⟩) :
    ks = [] ∧ q.boundary m (site p c line) false = true := by
  have safe := live c rfl
  change Safe p q (c,ks,m) r at safe
  cases safe with
  | exit f => simp [fetch] at f
  | auto move => simp [step,transition,state,fetch,execute] at move
  | menu f accept =>
    simp [fetch] at f
    exact ⟨rfl,f.1.symm ▸ accept⟩

theorem Live.at_exit {c ks r m line}
    (live : Live p q (state c ks r) m)
    (fetch : p.program.fetch c = some ⟨line,.returnmenu⟩) :
    q.boundary m (site p c line) true = true ∧
    (site p c line = "seen241+415282" → (q.provenance m).eval r = true) := by
  have safe := live c rfl
  change Safe p q (c,ks,m) r at safe
  cases safe with
  | menu f => simp [fetch] at f
  | auto move => cases ks <;> simp [step,transition,state,fetch,execute,guard] at move <;> contradiction
  | exit f accept saved =>
    simp [fetch] at f
    subst_vars
    exact ⟨accept,saved⟩

abbrev Result (p : Compiled) (q : Spec α) (k : Point α) := Formula.Cert (Safe p q k)
variable [DecidableEq α] [Hashable α]

abbrev Memo (p : Compiled) (q : Spec α) := Formula.Memo (Point α) (Safe p q)

private def calculate (recall : ∀ k, StateM (Memo p q) (Result p q k))
    (key : Point α) : StateM (Memo p q) (Result p q key) := do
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
      if accept : q.boundary m id true = true then
        if empty : ks = [] then
          if atSave : id = "seen241+415282" then
            match dest : p.scenes.findIdx? (· == "seen163") with
            | some entry =>
              let r ← recall (⟨entry,0⟩,[],linked q m entry)
              let keep := fun k => 12001 ≤ k && k ≤ 12069
              let out ← Formula.liftF (Formula.guardedJoin (q.provenance m) (Formula.project keep r.val))
              return ⟨out.val, by
                intro s pass
                simp only [out.property,Bool.and_eq_true,Formula.project_eval keep s (Replay.project s) (Replay.projected s)] at pass
                subst ks
                refine .exit h accept (fun _ => pass.1) fun j _ found => ?_
                cases Option.some.inj (found.symm.trans dest)
                exact r.property _ pass.2⟩
            | none => return Formula.reject
          else return ⟨.lit true,by
            subst ks
            exact fun _ _ => .exit h accept (fun eq => False.elim (atSave eq)) fun _ eq _ => False.elim (atSave eq)⟩
      return Formula.reject
    | .menu k n =>
      let [] := ks | return Formula.reject
      if accept : q.boundary m id false = true then
        let child := fun j => (next c,[],[Event.beforeMenu id,.answered id j].foldl q.update m)
        let r ← Formula.allChoices (fun (j : Fin n) s =>
            Safe p q (child j.val) (s.write k j.val)) fun j => do
          let a ← recall (child j.val)
          let out ← Formula.liftF (Formula.rewrite k (.lit j.val) a.val)
          return ⟨out.val,fun s ok => a.property _ (by simpa only [out.property,Expr.eval] using ok)⟩
        return ⟨r.val,fun s ok => .menu h accept fun j hj => r.property s ok ⟨j,hj⟩⟩
      return Formula.reject
    | .test e dst =>
      let branch := fun pass d => (d,ks,q.update m (.tested id pass))
      -- Cut back edges at the phase test. A wrong phase guess makes the
      -- root precondition fail, even when both arms later rejoin.
      let predicted := if id == "seen230+32" then some (!q.again m)
        else if id.startsWith "seen501+" && e == .bin .ne (.read 93) (.lit 0) then some (q.second m)
        else none
      let a ← if predicted == some false then pure Formula.reject else recall (branch true (next c))
      let b ← if predicted == some true then pure Formula.reject else recall (branch false dst)
      let yes ← Formula.liftF (Formula.join none (q.requirement m ks id true) a.val)
      let no ← Formula.liftF (Formula.join none (q.requirement m ks id false) b.val)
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
      let r ← recall (next c,ks,q.update m (.wrote id))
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
private def solve (key : Point α) : Nat → StateM (Memo p q) (Result p q key)
  | 0 => pure Formula.reject
  | fuel+1 => do
    if let some r := (← get).states.get? key then return r
    modify fun m => {m with states := m.states.insert key Formula.reject}
    let r ← calculate (fun k => solve k fuel) key
    modify fun m => {m with states := m.states.insert key r}
    return r

def proofTree (p : Compiled) (q : Spec α) (entry : Nat) :=
  (solve (p := p) (q := q) (⟨entry,0⟩,[],q.update q.start (.enter entry))
    (p.program.foldl (fun n xs => n + xs.size) 0 * 2)).run' {}

def check (p : Compiled) (q : Spec α) (entry : Nat) :=
  ((Formula.evaluate q.initial (proofTree p q entry).val).run' {}).val

theorem check_sound {entry} (ok : check p q entry = true) :
    Safe p q (⟨entry,0⟩,[],q.update q.start (.enter entry)) q.initial :=
  (proofTree p q entry).property q.initial (((Formula.evaluate q.initial _).run' {}).property.trans ok)

omit [DecidableEq α] [Hashable α] in
private theorem live_move {s t a m es} (live : Live p q s m)
    (taken : step p s a = some (t,es)) : Live p q t (es.foldl q.update m) := by
  obtain ⟨_|c,ks,r⟩ := s
  · simp [step,transition] at taken
  have safe := live c rfl
  change Safe p q (c,ks,m) r at safe
  cases safe with
  | exit f =>
    cases a <;> simp [step,transition,f,execute,guard] at taken
    obtain ⟨rfl,rfl⟩ := taken
    simp [Live]
  | menu f _ all =>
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
    (path : Prefix p q.update q.start (state ⟨entry,0⟩ [] q.initial) s m) :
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
    | exit f _ _ link =>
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

end KeyGuides.Monitor
