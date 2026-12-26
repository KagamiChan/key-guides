import KeyGuides.Dispatch
import KeyGuides.Goals

/-! Classify a loss relative to each occurrence of a menu before combining
histories. Chapter exits are leaves even when a later chapter can be started. -/
namespace KeyGuides.Guidance
open Lean Reduction

inductive Reaches (rows : Rows) (goal : Nat → Bool) : Nat → Prop where
  | done {i} (bound : i < rows.size) (leaf : rows[i].children.isEmpty = true)
      (hit : goal i = true) : Reaches rows goal i
  | step {i j} (bound : i < rows.size) (valid : j < rows[i].children.size)
      (next : Reaches rows goal rows[i].children[j]) : Reaches rows goal i

/-- Zero labels are closed under all answers. A positive label must lead
to a target or admit a strictly decreasing positive continuation. -/
def certified (rows : Rows) (goal : Nat → Bool) (rank : Nat → Nat) : Bool :=
  Required.allLt rows.size fun i b =>
    let row := rows[i]'b
    if row.children.isEmpty then (rank i > 0) == goal i
    else if rank i = 0 then row.children.all fun j => rank j == 0
    else row.children.any fun j => j < rows.size && 0 < rank j && rank j < rank i

theorem certified_iff {rows : Rows} {goal : Nat → Bool} {rank : Nat → Nat}
    (ok : certified rows goal rank = true) {i : Nat} (b : i < rows.size) :
    0 < rank i ↔ Reaches rows goal i := by
  have atRow (u : Nat) (h : u < rows.size) := Required.allLt_true ok u h (Nat.zero_le _)
  constructor
  · intro positive
    generalize eq : rank i = n
    induction n using Nat.strongRecOn generalizing i with
    | ind n ih =>
      have row := atRow i b
      by_cases leaf : rows[i].children.isEmpty = true
      · apply Reaches.done b leaf
        simpa [leaf,positive] using row
      simp [leaf, Nat.ne_of_gt positive, Array.any_eq_true] at row
      obtain ⟨j,valid,⟨bound,pos⟩,lt⟩ := row
      exact .step b valid (ih _ (eq ▸ lt) bound pos rfl)
  · intro reached
    clear b
    induction reached with
    | done bound leaf hit =>
      simpa [leaf,hit] using atRow _ bound
    | @step u j bound valid next ih =>
      have row := atRow _ bound
      by_cases zero : rank u = 0
      · have nonempty : rows[u].children.isEmpty = false := by
          simp [Array.isEmpty, Nat.ne_of_gt (Nat.zero_lt_of_lt valid)]
        simp [nonempty,zero,Array.all_eq_true] at row
        exact False.elim ((Nat.ne_of_gt ih) (row j valid))
      · exact Nat.pos_of_ne_zero zero

inductive Effect where
  | ending_fork | carry_fork | no_exit_change
  deriving DecidableEq, ToJson

structure Future where
  exits : Array String := #[]
  carry : Array Nat := #[]
  deriving Inhabited, ToJson

def classify (a b : Future) : Effect :=
  if a.exits != b.exits then .ending_fork
  else if a.carry != b.carry then .carry_fork
  else .no_exit_change

def validEffect (a b : Future) (e : Effect) : Bool :=
  match e with
  | .ending_fork => a.exits != b.exits
  | .carry_fork => a.exits == b.exits && a.carry != b.carry
  | .no_exit_change => a.exits == b.exits && a.carry == b.carry

theorem effect_iff (a b : Future) (e : Effect) :
    validEffect a b e = true ↔ classify a b = e := by
  cases e <;> cases he : (a.exits == b.exits) <;> cases hc : (a.carry == b.carry) <;>
    simp [classify,validEffect,bne,he,hc]

def distances (rows : Rows) (back : Required.Parents) (goal : Nat → Bool) :
    Except String (Array Nat) := do
  let seeds := (Array.range rows.size).filter fun i => rows[i]!.children.isEmpty && goal i
  let d := Required.levels rows.size (fun i => back[i]!.map Prod.fst) seeds rows.size
  unless certified rows goal (Required.bits d) do throw "Invalid reachability ranks"
  return d

def witness (rows : Rows) (d : Array Nat) (root : Nat) :
    Except String (Array Required.Pick) := do
  let mut i := root
  let mut path := #[]
  for _ in [:d[root]! - 1] do
    let r := rows[i]!
    let some j := r.children.findIdx? (fun k => d[k]! + 1 == d[i]!)
      | throw "No descending edge"
    path := path.push (r.site,j)
    i := r.children[j]!
  return path

/-- Commitment and exclusion are local to this answer in this row. -/
def edge (a b : Future) : Json :=
  Json.mkObj [("excludes",toJson (a.exits.filter (!b.exits.contains ·))),
    ("commitsTo",toJson (if a.exits.size > 1 && b.exits.size == 1 then b.exits[0]? else none))]

def derive (g : Graph) (exits : Array String) : Except String Json := do
  let back := Required.parents g.rows
  let mut futures := Array.mkArray g.rows.size ({} : Future)
  let mut plans := #[]
  let mut cache : Std.HashMap (String × Array Required.Pick × Array Required.Pick) Nat := {}
  let mut targets := #[]
  for goal in exits do
    let d ← distances g.rows back (fun i => g.rows[i]!.site == goal)
    for i in [:g.rows.size] do
      if d[i]! > 0 then futures := futures.modify i fun f => {f with exits := f.exits.push goal}
    for h : ri in [:g.roots.size] do
      let root := g.roots[ri].row
      if d[root]! == 0 then continue
      let path ← witness g.rows d root
      let must := Required.required g.rows back root goal path
      unless checkPlanWith g.rows back root goal path must do throw s!"Bad plan to {goal}"
      -- Share the output only after certifying each root independently.
      let key := (goal,path,must)
      if !cache.contains key then
        cache := cache.insert key plans.size
        plans := plans.push (Json.mkObj [("exit",toJson goal),("witness",toJson path),
          ("required",toJson must),("optional",toJson (path.filter (!must.contains ·)))])
      targets := targets.push (Json.mkObj [("root",toJson ri),("plan",toJson cache[key]!)])
  if !g.heard.isEmpty then
    for h in [:2] do
      let d ← distances g.rows back fun i =>
        g.rows[i]!.site == "seen241+415282" && g.heard.contains i == (h == 1)
      for i in [:g.rows.size] do
        if d[i]! > 0 then futures := futures.modify i fun f => {f with carry := f.carry.push h}
  let mut nodes := #[]
  for h : i in [:g.rows.size] do
    let kids := g.rows[i].children
    let f := futures[i]!
    if f.exits.isEmpty then throw s!"Dead planner row {i}"
    let mut fields := [("reachable",toJson f),("choices",toJson (kids.map (edge f futures[·]!)))]
    if let #[a,b] := kids then
      let e := classify futures[a]! futures[b]!
      unless validEffect futures[a]! futures[b]! e do throw "Inconsistent fork"
      fields := ("effect",toJson e) :: fields
    nodes := nodes.push (Json.mkObj fields)
  return Json.mkObj [("plans",.arr plans),("targets",.arr targets),("nodes",.arr nodes)]

end KeyGuides.Guidance
