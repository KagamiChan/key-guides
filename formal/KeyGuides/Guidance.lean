import KeyGuides.Commit

namespace KeyGuides.Guidance
open Lean Reduction

structure Future where
  exits : Array String := #[]
  carry : Array Nat := #[]
  deriving Inhabited, ToJson

structure Changes where
  exits : Bool
  carry : Bool
  deriving ToJson, DecidableEq

/-- Outcome sets live on child rows in answer order. -/
def changes (answers : Array Future) : Changes :=
  let first := answers[0]?.getD ({} : Future)
  ⟨answers.any (fun a => decide (a.exits ≠ first.exits)), answers.any (fun a => decide (a.carry ≠ first.carry))⟩

theorem changes_iff (a : Future) (rest : List Future) :
    let result := changes (a :: rest).toArray
    (result.exits = true ↔ ∃ b ∈ rest, b.exits ≠ a.exits) ∧
    (result.carry = true ↔ ∃ b ∈ rest, b.carry ≠ a.carry) := by
  simp [changes,← Array.any_toList]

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
def edge (groups : Array Commit.Group) (a b : Future) : Json :=
  Json.mkObj [("excludes",toJson (Commit.loss a.exits b.exits)),
    ("routes",toJson ((groups.filter fun g => Commit.locks a.exits b.exits g.exits).map (·.id))),
    ("commitsTo",toJson (if a.exits.size > 1 && b.exits.size == 1 then b.exits[0]? else none))]

def derive (groups : Array Commit.Group) (g : Graph) (exits : Array String) : Except String Json := do
  let back := Required.parents g.rows
  let mut futures := Array.mkArray g.rows.size ({} : Future)
  let mut plans := #[]
  let mut cache : Std.HashMap (String × Array Required.Pick × Array Required.Pick) Nat := {}
  let mut targets := #[]
  for goal in exits do
    let d ← distances g.rows back (Commit.target g.rows goal)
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
    let answers := kids.map (futures[·]!)
    nodes := nodes.push (Json.mkObj [("reachable",toJson f),("changes",toJson (changes answers)),
      ("choices",toJson (answers.map (edge groups f)))])
  return Json.mkObj [("plans",.arr plans),("targets",.arr targets),("nodes",.arr nodes),
    ("groups",toJson groups)]

end KeyGuides.Guidance
