import Steam.Reduction

/-! Check the executable projection of a version 1 PlannerGraph. The compiler
preserves reduction indices, including distinct rows for different scores.
Carry is a later chapter admission, never a child of a terminal row. -/
namespace Steam.PlannerExport
open Lean Reduction

structure State where
  site : String
  children : Array Nat
  score : Int
  carry : Option String
  deriving FromJson, DecidableEq

def State.row (s : State) : Required.Row := ⟨s.site, s.children⟩

structure Policy where
  clearBits : Json := Json.mkObj []
  scoreRegister : Option Nat := none
  carry : Nat → String → Option String := fun _ _ => none

def expected (rows : Rows) (scores : Array Int) (policy : Policy) : Array State :=
  rows.mapIdx fun i row =>
    ⟨row.site, row.children, scores[i]?.getD 0, policy.carry i row.site⟩

def check (rows : Rows) (scores : Array Int) (policy : Policy) (states : Array State) : Bool :=
  decide (states = expected rows scores policy)

/-- The exported decision table inherits the VM certificate at the same root,
including the order of all choices and the location of every exit. -/
theorem check_sound {rows scores policy states} {p : Compiled} {post : Post} {q : Key} {s : VM.Store}
    (ok : check rows scores policy states = true) (vm : Matches p rows post q s) :
    Matches p (states.map State.row) post q s := by
  have eq : states = expected rows scores policy := of_decide_eq_true ok
  have projection : states.map State.row = rows := by
    rw [eq, expected]
    apply Array.ext
    · simp
    · intro i h₁ h₂
      simp [Array.getElem_map, Array.getElem_mapIdx, State.row]
  rwa [projection]

def verify (model graph roots : Json) (rows : Rows) (scores : Array Int) (policy : Policy)
    (planner : Json) : Except String Unit := do
  unless (← planner.getObjVal? "version") == toJson 1 do throw "Unsupported planner version"
  for key in ["game", "build", "sha256"] do
    unless (← planner.getObjVal? key) == (← model.getObjVal? key) do
      throw s!"Planner {key} mismatch"
  unless (← planner.getObjVal? "clearBits") == policy.clearBits &&
      (← planner.getObjValAs? (Option Nat) "scoreRegister") == policy.scoreRegister do
    throw "Planner register mismatch"
  unless (← planner.getObjVal? "roots") == roots do throw "Planner root mismatch"
  -- Compare the full catalog objects. Decoding Card alone would erase marker
  -- values and normalize predicates and absent score deltas.
  unless (← planner.getObjVal? "nodes") == (← graph.getObjVal? "nodes") do
    throw "Planner catalog mismatch"
  let states : Array State ← fromJson? (← planner.getObjVal? "rows")
  unless scores.size == (if policy.scoreRegister.isSome then rows.size else 0) do
    throw "Planner score count mismatch"
  unless check rows scores policy states do throw "Planner decision table mismatch"

end Steam.PlannerExport
