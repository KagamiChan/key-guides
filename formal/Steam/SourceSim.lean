import Steam.Compile

/-! Translation validation for the retained source and its actual compiled image.
The relation resolves raw PCs on demand, including the raw continuations on the
stack. No assumption about the implementation of the compiler is needed. -/

namespace Steam.SourceSim

private def index (m : Compiled) (r : Row) : Option VM.Cursor := do
  let id ← m.scenes.findIdx? (· == r.loc.scene)
  let sc ← m.program.sceneList.find? (·.id == id)
  return ⟨id, ← sc.code.findIdx? (·.line == r.loc.pc)⟩

/-- The byte address may be in a gap. Check the very same lookup used by step. -/
def points (rows : Array Row) (m : Compiled) (raw : Loc) (c : VM.Cursor) : Bool :=
  (buildProgram rows raw).any fun r =>
    rows.contains r && raw.scene == r.loc.scene && raw.pc ≤ r.loc.pc &&
    index m r == some c && (m.program.fetch c).isSome

private def comparison : Cmp → VM.Bin
  | .eq => .eq
  | .ne => .ne
  | .le => .le

private def checkOp (rows : Array Row) (m : Compiled) (c : VM.Cursor)
    (after : Loc) (src : Op) (dst : VM.Op) : Bool :=
  let fall := points rows m after ⟨c.scene, c.pc + 1⟩
  match src, dst with
  | .jump t, .go pc => points rows m t ⟨c.scene, pc⟩
  | .transfer scene, .jump id pc => pc == 0 && points rows m ⟨scene, 0⟩ ⟨id, pc⟩
  | .call t, .call id pc => fall && points rows m t ⟨id, pc⟩
  | .ret, .ret => true
  | .menu k n, op => fall && op == .menu (slot k) n
  | .branch k cmp v t, .test e pc =>
    fall && points rows m t ⟨c.scene, pc⟩ &&
      e == .bin (comparison cmp) (.read (slot k)) (.lit v)
  | .set k v, op => fall && op == .set (slot k) (.lit v)
  | .add k v, op => fall && op == .set (slot k) (.bin .add (.read (slot k)) (.lit v))
  | .copy k j, op => fall && op == .set (slot k) (.read (slot j))
  | .exit, .returnmenu => true
  | .stop, .go pc => (m.program.fetch ⟨c.scene, pc⟩).isNone
  | _, _ => false

private def checkRow (rows : Array Row) (m : Compiled) (r : Row) : Bool :=
  (index m r).any fun c =>
    m.scenes[c.scene]? == some r.loc.scene &&
    (m.program.fetch c).any fun i =>
      i.line == r.loc.pc && checkOp rows m c ⟨r.loc.scene, r.after⟩ r.op i.op

def check (rows : Array Row) (m : Compiled) : Bool :=
  rows.toList.all fun r =>
    checkRow rows m r &&
    (m.scenes.findIdx? (· == r.loc.scene)).any fun id =>
      points rows m ⟨r.loc.scene, 0⟩ ⟨id, 0⟩

def Registers (regs : Nat → Int) (store : VM.Store) : Prop :=
  ∀ k, regs k = store.read (slot k)

inductive Stacks (rows : Array Row) (m : Compiled) : List Loc → List VM.Cursor → Prop where
  | nil : Stacks rows m [] []
  | cons {l c ls cs} : points rows m l c = true → Stacks rows m ls cs →
      Stacks rows m (l :: ls) (c :: cs)

private theorem any_true {α : Type} {o : Option α} {f : α → Bool} :
    o.any f = true ↔ ∃ x, o = some x ∧ f x = true := by
  cases o <;> simp

structure Related (rows : Array Row) (m : Compiled) (s : State) (v : VM.State) : Prop where
  pc : points rows m s.pc v.cursor = true
  stack : Stacks rows m s.stack v.stack
  regs : Registers s.regs v.regs

theorem entry {rows : Array Row} {m : Compiled} (ok : check rows m = true)
    {r : Row} (mem : r ∈ rows) (store : VM.Store) :
    ∃ id, m.scenes.findIdx? (· == r.loc.scene) = some id ∧
      Related rows m ⟨⟨r.loc.scene, 0⟩, fun k => store.read (slot k), []⟩
        ⟨⟨id, 0⟩, [], store⟩ := by
  have h := (List.all_eq_true.mp ok) r (by simpa using mem)
  simp only [Bool.and_eq_true, any_true] at h
  obtain ⟨id, found, addr⟩ := h.2
  exact ⟨id, found, addr, .nil, fun _ => rfl⟩

inductive Outcome where
  | next (v : VM.State)
  | exited (loc : Loc) (store : VM.Store)

/-- A VM jump off the end of a scene has no executable successor. In particular
the compiler emits such a jump for an unresolved stop. -/
private def live (p : VM.Program) (v : VM.State) : Option Outcome :=
  if (p.fetch v.cursor).isSome then some (.next v) else none

/-- Like replay, bind a choice to the fetched line and observe returnmenu
at that exact line. Ordinary actions use the unmodified VM transition. -/
def vmStep (m : Compiled) (v : VM.State) (a : Option Answer) : Option Outcome := do
  let i ← m.program.fetch v.cursor
  let loc := Loc.mk (← m.scenes[v.cursor.scene]?) i.line
  match a with
  | some ans =>
    if ans.menu != loc then none
    else (VM.transition m.program v (.choose ans.index)).bind (live m.program)
  | none =>
    if i.op == .returnmenu then
      if v.stack.isEmpty then return .exited loc v.regs else none
    else (VM.transition m.program v .advance).bind (live m.program)

/-- Both machines reject, advance to related states, or exit at the same byte. -/
inductive Agree (rows : Array Row) (m : Compiled) : Option Result → Option Outcome → Prop where
  | reject : Agree rows m none none
  | next {s v} : Related rows m s v → Agree rows m (some (.next s)) (some (.next v))
  | exited {s store} : s.stack = [] → Registers s.regs store →
      Agree rows m (some (.exited s)) (some (.exited s.pc store))

private theorem write {regs : Nat → Int} {store : VM.Store} (h : Registers regs store)
    (k : Nat) (n : Int) :
    Registers (fun j => if j = k then n else regs j) (store.write (slot k) n) := by
  intro j
  simp [VM.Store.read_write, h j, slot]

private theorem next {rows : Array Row} {m : Compiled} {s : State} {v : VM.State}
    (h : Related rows m s v) :
    Agree rows m (some (.next s)) (live m.program v) := by
  have hit := h.pc
  simp only [points, any_true, Bool.and_eq_true] at hit
  obtain ⟨_, _, _, valid⟩ := hit
  rw [live, if_pos valid]
  exact .next h

private theorem fetch {rows : Array Row} {m : Compiled} {s : State} {v : VM.State}
    (ok : check rows m = true) (h : Related rows m s v) :
    ∃ r op, buildProgram rows s.pc = some r ∧
      m.scenes[v.cursor.scene]? = some r.loc.scene ∧
      m.program.fetch v.cursor = some ⟨r.loc.pc, op⟩ ∧
      checkOp rows m v.cursor ⟨r.loc.scene, r.after⟩ r.op op = true := by
  have hp := h.pc
  simp only [points, any_true, Bool.and_eq_true, beq_iff_eq] at hp
  obtain ⟨r, src, ⟨⟨⟨⟨mem, _⟩, _⟩, idx⟩, _⟩⟩ := hp
  have hr := (List.all_eq_true.mp ok) r (by simpa using mem)
  simp only [Bool.and_eq_true, checkRow, idx, Option.any_some, any_true, beq_iff_eq] at hr
  obtain ⟨⟨scene, ⟨line, op⟩, hit, eq, opOk⟩, _⟩ := hr
  change line = r.loc.pc at eq
  subst line
  exact ⟨r, op, src, scene, hit, opOk⟩

/-- Even when both arms converge, replay observes the original IFN polarity. -/
theorem branch_observation {rows : Array Row} {m : Compiled} {s : State} {v : VM.State}
    (ok : check rows m = true) (h : Related rows m s v)
    {loc k cmp goal t after}
    (branch : buildProgram rows s.pc = some ⟨loc, .branch k cmp goal t, after⟩) :
    m.scenes[v.cursor.scene]? = some loc.scene ∧
    ∃ e pc, m.program.fetch v.cursor = some ⟨loc.pc, .test e pc⟩ ∧
      (e.eval v.regs != 0) = cmp.test (s.regs k) goal := by
  obtain ⟨r, op, read, scene, hit, valid⟩ := fetch ok h
  rw [branch] at read
  cases read
  cases op <;> simp [checkOp] at valid
  obtain ⟨_, rfl⟩ := valid
  refine ⟨scene, _, _, hit, ?_⟩
  have truth (b : Bool) : (VM.truth b != 0) = b := by cases b <;> decide
  cases cmp <;> simp [comparison, Cmp.test, VM.Expr.eval, truth, h.regs k]

/-- A lockstep bisimulation, including wrong-site answers and failed steps. -/
theorem step_sim {rows : Array Row} {m : Compiled} {s : State} {v : VM.State}
    (ok : check rows m = true) (h : Related rows m s v) (a : Option Answer) :
    Agree rows m (step (buildProgram rows) s a) (vmStep m v a) := by
  obtain ⟨⟨loc, src, after⟩, op, read, scene, hit, valid⟩ := fetch ok h
  have regs := h.regs
  have stack := h.stack
  have readReg : ∀ j, s.regs j = v.regs.read (slot j) := regs
  cases src with
  | set k n | add k n | copy k n =>
    simp only [checkOp, Bool.and_eq_true, beq_iff_eq] at valid
    obtain ⟨fall, rfl⟩ := valid
    cases a <;> simp [step, read, vmStep, hit, scene, VM.transition, VM.execute, VM.Expr.eval, ← readReg]
    · exact next ⟨fall, stack, write regs k _⟩
    · exact .reject
  | jump t | transfer t | call t | stop =>
    cases op <;> simp [checkOp] at valid
    cases a <;> simp [step, read, vmStep, hit, scene, VM.transition, VM.execute]
    all_goals first
      | exact .reject
      | exact next ⟨valid, stack, regs⟩
      | exact next ⟨valid.2, stack, regs⟩
      | exact next ⟨valid.2, .cons valid.1 stack, regs⟩
      | simp [live, valid]; exact .reject
  | ret | exit =>
    cases op <;> simp [checkOp] at valid
    obtain ⟨pc, sr, ss⟩ := s
    obtain ⟨c, vs, vr⟩ := v
    cases stack <;> cases a <;>
      simp [step, read, vmStep, hit, scene, VM.transition, VM.execute, guard]
    all_goals first
      | exact .reject
      | exact .exited rfl regs
      | exact next ⟨by assumption, by assumption, regs⟩
  | menu k n =>
    simp only [checkOp, Bool.and_eq_true, beq_iff_eq] at valid
    obtain ⟨fall, rfl⟩ := valid
    cases a with
    | none =>
      simp [step, read, vmStep, hit, scene, VM.transition, VM.execute]
      exact .reject
    | some ans =>
      by_cases site : ans.menu = loc <;> by_cases bound : ans.index < n <;>
        simp [step, read, vmStep, hit, scene, VM.transition, VM.execute, guard, site, bound]
      · exact next ⟨fall, stack, write regs k _⟩
      all_goals exact .reject
  | branch k cmp n t =>
    cases op <;> simp [checkOp] at valid
    obtain ⟨⟨fall, jump⟩, rfl⟩ := valid
    cases a with
    | some ans =>
      simp [step, read, vmStep, hit, scene, VM.transition, VM.execute]
      exact .reject
    | none =>
      cases cmp <;>
        simp [step, read, vmStep, hit, scene, VM.transition, VM.execute, comparison, Cmp.test,
          VM.Expr.eval, VM.truth, readReg] <;>
        split
      all_goals first | exact next ⟨fall, stack, regs⟩ | exact next ⟨jump, stack, regs⟩

/-- An explicit advance is required to observe an exit. Extra inputs after
exit and any input after failure are rejected on both sides. -/
def sourceTick (p : Program) (x : Option Result) (a : Option Answer) : Option Result :=
  match x with
  | some (.next s) => step p s a
  | _ => none

def vmTick (m : Compiled) (x : Option Outcome) (a : Option Answer) : Option Outcome :=
  match x with
  | some (.next v) => vmStep m v a
  | _ => none

theorem steps_sim {rows : Array Row} {m : Compiled} (ok : check rows m = true)
    {x y} (h : Agree rows m x y) (inputs : List (Option Answer)) :
    Agree rows m (inputs.foldl (sourceTick (buildProgram rows)) x)
      (inputs.foldl (vmTick m) y) := by
  induction inputs generalizing x y with
  | nil => exact h
  | cons a rest ih =>
    apply ih
    cases h with
    | next related => exact step_sim ok related a
    | reject | exited => exact .reject

end Steam.SourceSim
