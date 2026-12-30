import Lean.Data.Json
import Std.Data.HashMap.Lemmas
import Std.Data.HashSet.Lemmas

namespace KeyGuides

abbrev Slot := Nat

/-- Pack the four Steam register banks. Keep the mapping injective even outside the pins. -/
def rank (k : Nat) : Nat :=
  if k < 100 then k
  else if 6000 ≤ k ∧ k < 6010 then k - 5900
  else if 12000 ≤ k ∧ k < 12100 then k - 11890
  else if 24000 ≤ k ∧ k < 24010 then k - 23790
  else k + 220

theorem rank_injective {a b : Nat} : rank a = rank b ↔ a = b := by
  refine ⟨?_, by rintro rfl; rfl⟩
  unfold rank
  (repeat' split) <;> omega

structure Store where
  data : Array Int := #[]
  deriving Inhabited, DecidableEq

def Store.read (s : Store) (r : Slot) := s.data[rank r]?.getD 0

def Store.write (s : Store) (r : Slot) (v : Int) : Store :=
  let a := if rank r < s.data.size then s.data
    else s.data ++ Array.mkArray (rank r + 1 - s.data.size) 0
  ⟨a.setIfInBounds (rank r) v⟩

theorem Store.read_write (s : Store) (r k : Slot) (v : Int) :
    (s.write r v).read k = if k = r then v else s.read k := by
  simp only [write,read,Array.getElem?_setIfInBounds,rank_injective]
  split
  · subst k
    split <;> simp_all
    rw [if_pos (by omega)]
    rfl
  · rename_i ne
    rw [if_neg (Ne.symm ne)]
    split
    · rfl
    rw [Array.getElem?_append]
    split
    · rfl
    · rename_i h
      rw [Array.getElem?_eq_none (by omega : s.data.size ≤ rank k)]
      simp [Array.getElem?_mkArray]
      split <;> rfl

inductive Bin where
  | add | eq | ne | le
  deriving DecidableEq, Hashable

inductive Expr where
  | lit (n : Int)
  | read (slot : Slot)
  | bin (op : Bin) (lhs rhs : Expr)
  deriving DecidableEq, Hashable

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

structure Cursor where
  scene : Nat
  pc : Nat
  deriving DecidableEq, Hashable, Inhabited

inductive Op (α : Type) where
  | set (dst : Slot) (value : Expr)
  | test (cond : Expr) (onFalse : α)
  | jump (dst : α)
  | call (dst : α)
  | ret | returnmenu | stop
  | menu (dst : Slot) (count : Nat)
  deriving DecidableEq

structure Instr where
  line : Nat
  op : Op Cursor
  deriving DecidableEq

abbrev Program := Array (Array Instr)
def Program.fetch (p : Program) (c : Cursor) := p[c.scene]?.bind (·[c.pc]?)

structure Machine (α : Type) where
  cursor : Option α
  stack : List α := []
  regs : Store := {}
  deriving DecidableEq

abbrev State := Machine Cursor

inductive Action where
  | advance
  | choose (index : Nat)
  deriving DecidableEq

def execute {α : Type} (s : Machine α) (next : α) (op : Op α) (action : Action) :
    Option (Machine α) := do
  let advance := { s with cursor := some next }
  let write := fun r n => { advance with regs := s.regs.write r n }
  match op, action with
  | .set r e, .advance => return write r (e.eval s.regs)
  | .test e dst, .advance => return if e.eval s.regs != 0 then advance
      else { s with cursor := some dst }
  | .jump dst, .advance => return { s with cursor := some dst }
  | .call dst, .advance => return { s with cursor := some dst, stack := next :: s.stack }
  | .ret, .advance =>
    let dst :: rest := s.stack | none
    return { s with cursor := some dst, stack := rest }
  | .returnmenu, .advance =>
    guard s.stack.isEmpty
    return { s with cursor := none }
  | .menu r n, .choose i => guard (i < n); return write r i
  | _, _ => none

def next (c : Cursor) : Cursor := ⟨c.scene,c.pc+1⟩

def transition (p : Program) (s : State) (action : Action) : Option State := do
  let c ← s.cursor
  execute s (next c) (← p.fetch c).op action

theorem transition_some {p : Program} {c ks r i a}
    (f : p.fetch c = some i) :
    transition p ⟨some c,ks,r⟩ a = execute ⟨some c,ks,r⟩ (next c) i.op a := by
  simp only [transition,bind,Option.some_bind,f]

theorem transition_advance_choose_disjoint {p : Program} {s t u j}
    (move : transition p s .advance = some t)
    (pick : transition p s (.choose j) = some u) : False := by
  obtain ⟨_|c,ks,r⟩ := s
  · contradiction
  cases f : p.fetch c with
  | none => simp only [transition,bind,Option.some_bind,f,Option.none_bind] at move; contradiction
  | some i =>
    rw [transition_some f] at move pick
    cases h : i.op <;> rw [h] at move pick <;> contradiction

theorem execute_menu {s : State} {d k n j} :
    execute s d (.menu k n) (.choose j) =
      if j < n then some { s with cursor := some d, regs := s.regs.write k j } else none := by
  by_cases h : j < n <;> simp [execute,guard,h]

theorem execute_exit {s : State} {d} :
    execute s d .returnmenu .advance =
      if s.stack.isEmpty then some { s with cursor := none } else none := by
  cases h : s.stack.isEmpty <;> simp [execute,guard,h]

inductive Reachable (p : Program) (s : State) : State → Prop where
  | refl : Reachable p s s
  | step {t u a} : Reachable p s t → transition p t a = some u → Reachable p s u

end KeyGuides
