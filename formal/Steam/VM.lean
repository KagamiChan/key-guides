import Std.Data.HashMap.Lemmas
import Std.Data.HashSet.Basic

/-! The retained Steam instruction set. A scene is a flat array indexed by
instruction position. Each line identifies the original byte offset. -/
namespace Steam.VM

inductive Reg where
  | f | g | a
  deriving DecidableEq, Repr, Inhabited, Hashable

structure Slot where
  bank : Reg
  index : Nat
  deriving DecidableEq, Repr, Inhabited, Hashable

inductive Bin where
  | add | eq | ne | le | ge | and | or
  deriving Repr, Inhabited, DecidableEq, Hashable

inductive Expr where
  | lit (n : Int)
  | read (slot : Slot)
  | bin (op : Bin) (lhs rhs : Expr)
  deriving Repr, Inhabited, DecidableEq, Hashable

inductive Op where
  | set (dst : Slot) (value : Expr)
  | test (cond : Expr) (onFalse : Nat)
  | go (pc : Nat)
  | jump (scene pc : Nat)
  | call (scene pc : Nat)
  | ret | returnmenu
  | menu (dst : Slot) (arity : Nat)
  deriving Repr, Inhabited, DecidableEq

structure Instr where
  line : Nat
  op : Op
  deriving Repr, Inhabited, DecidableEq

structure Cursor where
  scene : Nat
  pc : Nat
  deriving DecidableEq, Repr, Inhabited, Hashable

structure Scene where
  id : Nat
  code : Array Instr

structure Program where
  sceneList : List Scene

def Program.fetch (p : Program) (c : Cursor) : Option Instr := do
  let scene ← p.sceneList.find? (·.id == c.scene)
  scene.code[c.pc]?

abbrev Store := List (Slot × Int)

def Store.read (s : Store) (r : Slot) : Int := (s.lookup r).getD 0

def Store.write (s : Store) (r : Slot) (n : Int) : Store :=
  let rest := s.filter (·.1 != r)
  if n == 0 then rest else (r, n) :: rest

theorem Store.lookupFilter (s : Store) (p : Slot → Bool) (k : Slot) :
    (s.filter (p ·.1)).lookup k = if p k then s.lookup k else none := by
  induction s with
  | nil => simp only [List.filter_nil, List.lookup_nil, ite_self]
  | cons pair tail ih =>
    obtain ⟨r,v⟩ := pair
    by_cases eq : k = r
    · subst r; cases h : p k <;>
        simp only [List.filter, h, List.lookup_cons, beq_self_eq_true, ↓reduceIte, Bool.false_eq_true, ih]
    · cases h : p r <;>
        simp only [List.filter, h, List.lookup_cons, beq_false_of_ne eq, Bool.false_eq_true, ↓reduceIte, ih]

theorem Store.read_write (s : Store) (r k : Slot) (v : Int) :
    (s.write r v).read k = if k = r then v else s.read k := by
  have f := Store.lookupFilter s (· != r) k
  unfold Store.read Store.write
  split
  · rename_i z
    rw [f]
    have zv : v = 0 := eq_of_beq z
    by_cases e : k = r
    · simp only [e, bne_self_eq_false, Bool.false_eq_true, ↓reduceIte, Option.getD_none, zv]
    · simp only [e, ↓reduceIte, bne_iff_ne, ne_eq, not_false_eq_true]
  · simp only [List.lookup_cons, f]
    by_cases e : k = r
    · simp only [e, beq_self_eq_true, ↓reduceIte, Option.getD_some]
    · simp only [e, beq_false_of_ne e, Bool.false_eq_true, ↓reduceIte, bne_iff_ne, ne_eq, not_false_eq_true]

def truth (p : Bool) : Int := if p then 1 else 0

def Expr.eval (s : Store) : Expr → Int
  | .lit n => n
  | .read r => s.read r
  | .bin op a b =>
    let x := a.eval s
    let y := b.eval s
    match op with
    | .add => x+y
    | .eq => truth (x == y)
    | .ne => truth (x != y)
    | .le => truth (x ≤ y)
    | .ge => truth (x ≥ y)
    | .and => truth (x != 0 && y != 0)
    | .or => truth (x != 0 || y != 0)

structure State where
  cursor : Cursor
  stack : List Cursor := []
  regs : Store := []

inductive Action where
  | advance
  | choose (index : Nat)
  deriving Repr, Inhabited, DecidableEq

/-- A return needs a caller. Chapter exits have no successor. -/
def execute (s : State) (op : Op) (action : Action) : Option State := do
  let c := s.cursor
  let next : Cursor := { c with pc := c.pc + 1 }
  let advance := { s with cursor := next }
  let write := fun r n => { advance with regs := s.regs.write r n }
  match op, action with
  | .set r e, .advance => return write r (e.eval s.regs)
  | .test e pc, .advance => return if e.eval s.regs != 0 then advance
      else { s with cursor := { c with pc } }
  | .go pc, .advance => return { s with cursor := { c with pc } }
  | .jump id pc, .advance => return { s with cursor := ⟨id, pc⟩ }
  | .call id pc, .advance => return { s with cursor := ⟨id, pc⟩, stack := next :: s.stack }
  | .ret, .advance =>
    let dest :: rest := s.stack | none
    return { s with cursor := dest, stack := rest }
  | .menu r n, .choose i => guard (i < n); return write r i
  | _, _ => none

def transition (p : Program) (s : State) (action : Action) : Option State := do
  execute s (← p.fetch s.cursor).op action

structure Observation where
  cursor : Cursor
  action : Option Action := none
  branch : Option (Expr × Bool) := none

def Observation.matches (o : Observation) (s : State) (a : Action) : Bool :=
  s.cursor == o.cursor && o.action.all (· == a) &&
    o.branch.all (fun (e,taken) => (e.eval s.regs != 0) == taken)

/-- Ordered observations on a single execution from the supplied state. -/
inductive Visits (p : Program) : State → List Observation → State → Prop where
  | done {s : State} : Visits p s [] s
  | skip {s : State} {a : Action} {t : State} {os : List Observation} {u : State} :
      transition p s a = some t → Visits p t os u → Visits p s os u
  | hit {o : Observation} {s : State} {a : Action} {t : State} {os : List Observation} {u : State} :
      o.matches s a = true → transition p s a = some t →
      Visits p t os u → Visits p s (o :: os) u

def observe (s : State) (a : Action) : List Observation → List Observation
  | [] => []
  | o :: rest => if o.matches s a then rest else o :: rest

def replayVisits (p : Program) (s : State) (os : List Observation) :
    List Action → Option (State × List Observation)
  | [] => some (s,os)
  | a :: rest => do
    let t ← transition p s a
    replayVisits p t (observe s a os) rest

theorem replayVisits_sound {p : Program} {s : State} {os : List Observation}
    {actions : List Action} {t : State} (h : replayVisits p s os actions = some (t,[])) :
    Visits p s os t := by
  induction actions generalizing s os with
  | nil =>
    have eq := Option.some.inj h
    cases eq
    exact .done
  | cons a rest ih =>
    cases e : transition p s a with
    | none => simp only [replayVisits, e, Option.bind_eq_bind, Option.none_bind] at h; contradiction
    | some u =>
      have tail := ih (s := u) (os := observe s a os)
        (by simpa only [replayVisits, e, Option.bind_eq_bind, Option.some_bind] using h)
      cases os with
      | nil => exact .skip e tail
      | cons o more =>
        by_cases hit : o.matches s a = true
        · exact .hit hit e (by simpa only [observe, hit, ↓reduceIte] using tail)
        · exact .skip e (by simpa only [observe, hit, ↓reduceIte] using tail)

end Steam.VM
