import KeyGuides.Guidance
import KeyGuides.Recovery

namespace KeyGuides.Saves
open Lean Reduction

abbrev Position := Nat × Event.Memory
abbrev Edge := Option Required.Pick × Position
abbrev Witness := List Required.Pick × String
abbrev Table := Std.HashMap Position (Option Witness)

def hit (g : Graph) (goal : Event.Goal) (x : Position) :=
  Event.predict goal x.2 g.rows[x.1]!.site

def successors (g : Graph) (goal : Event.Goal) (x : Position) : List Edge :=
  let r := g.rows[x.1]!
  if goal.linked && !x.2.linked && Air.validLink r.site "seen163" then
    let root := g.roots.find? fun b => b.scene == "seen163" && b.history == (g.heard.contains x.1).toNat
    [(none,root.get!.row,{x.2 with linked := true})]
  else r.children.toList.enum.map fun (j,i) =>
    let a := (r.site,j)
    (some a,i,Event.answer goal x.2 a)

inductive CanHit (g : Graph) (goal : Event.Goal) : Position → Prop where
  | done {x} (yes : hit g goal x = true) : CanHit g goal x
  | step {x e} (edge : e ∈ successors g goal x) (tail : CanHit g goal e.2) : CanHit g goal x

def dead (t : Table) (x : Position) := t.contains x && t[x]?.join.isNone

def closed (g : Graph) (goal : Event.Goal) (t : Table) :=
  t.keys.all fun x => !dead t x || (!hit g goal x && (successors g goal x).all fun e => dead t e.2)

/-- Absence of a witness is conclusive only inside a closed, hit-free set. -/
theorem exclusion {g goal t x} (ok : closed g goal t = true) (no : dead t x = true) :
    ¬ CanHit g goal x := by
  intro path
  induction path with
  | @done x yes =>
    have mem : x ∈ t.keys := Std.HashMap.mem_keys.mpr (Bool.and_eq_true_iff.mp no).1
    have h := List.all_eq_true.mp ok x mem
    simp [no,yes] at h
  | @step x e edge _ ih =>
    have mem : x ∈ t.keys := Std.HashMap.mem_keys.mpr (Bool.and_eq_true_iff.mp no).1
    have h := List.all_eq_true.mp ok x mem
    simp only [no,Bool.not_true,Bool.false_or,Bool.and_eq_true] at h
    exact ih (List.all_eq_true.mp h.2 e edge)

def outcome (p : Compiled) (goal : Event.Goal) (entry : Nat) (initial : Store)
    (prior : List Required.Pick) (a : Required.Pick) (tail : Option Witness) : Except String Bool :=
  match tail with
  | none => .ok false
  | some (xs,dest) =>
    if (Recovery.toHit p goal dest (state ⟨entry,0⟩ [] initial) (Event.update goal {} (.enter entry))
        (prior ++ a :: xs) 10000).isSome then .ok true
    else .error s!"Unrealized save event {goal.pattern.id}/{a}"

/-- Every positive comparison replays its own prefix, answer and suffix,
including the projected DREAM store on a linked run. -/
theorem outcome_sound {p goal entry initial prior a tail}
    (ok : outcome p goal entry initial prior a tail = .ok true) :
    ∃ xs dest link, tail = some (xs,dest) ∧ Event.ToHit p goal dest (state ⟨entry,0⟩ [] initial)
      (Event.update goal {} (.enter entry)) (prior ++ a :: xs) link := by
  unfold outcome at ok
  split at ok
  · cases ok
  · split at ok
    · rename_i yes
      obtain ⟨cert,_⟩ := Option.isSome_iff_exists.mp yes
      exact ⟨_,_,_,rfl,cert.property⟩
    · contradiction

theorem outcome_excluded {p goal entry initial prior a g t y}
    (ok : closed g goal t = true) (known : t.contains y = true)
    (no : outcome p goal entry initial prior a t[y]?.join = .ok false) :
    ¬ CanHit g goal y := by
  apply exclusion ok
  unfold outcome at no
  split at no
  · rename_i h
    rw [dead,known,h]; rfl
  · split at no <;> cases no

abbrev Comparisons := Std.HashMap Nat (Array Bool)

private def visit (p : Compiled) (g : Graph) (goal : Event.Goal) (entry : Nat) (initial : Store)
    (menu : String) (x : Position) (prior : List Required.Pick) (table : Table)
    (answers : Comparisons) : Nat → Except String (Table × Comparisons)
  | 0 => throw "Cyclic save product"
  | fuel+1 => do
    if table.contains x then return (table,answers)
    let site := g.rows[x.1]!.site
    let mut witness : Option Witness := if hit g goal x then some ([],site) else none
    let mut t := table
    let mut result := answers
    let mut bits := #[]
    for (pick,y) in successors g goal x do
      let (next,updated) ← visit p g goal entry initial menu y (pick.toList ++ prior) t result fuel
      t := next
      result := updated
      let some tail := t[y]? | throw "Missing save successor"
      if site == menu then
        let some a := pick | throw "Expected menu"
        let live ← if hit g goal x then pure false else outcome p goal entry initial prior.reverse a tail
        bits := bits.push live
      if witness.isNone then
        witness := tail.map fun (xs,dest) => (pick.toList ++ xs,dest)
    if site == menu then
      if let some old := result[x.1]? then
        unless old == bits do throw s!"Ambiguous save comparison at {menu}"
      result := result.insert x.1 bits
    return (t.insert x witness,result)

def eventOutcomes (p : Compiled) (g : Graph) (air : Bool) (goal : Event.Goal)
    (menu : String) : Except String Comparisons := do
  let mut answers := {}
  for r in g.roots.filter (·.scene == (if air then "seen170" else "seen050")) do
    let initial := if air then {} else Kanon.initial r.history
    let (t,next) ← visit p g goal r.entry initial menu (r.row,{}) [] {} answers (2*g.rows.size+1)
    unless closed g goal t do throw "Incomplete event exclusion"
    answers := next
  return answers

private def field := Json.getObjValD
private def str (j : Json) (k : String) := (field j k).getStr?

private def eventSave (p : Compiled) (g : Graph) (air : Bool) (goals : Array Event.Goal)
    (menu : String) (live : Array Nat) (targets : Array Json) : Except String Json := do
  let mut linked := false
  let mut products := #[]
  let requested ← if targets.isEmpty then pure goals else targets.mapM fun target => do
    let some goal := goals.find? (fun a => target == Json.mkObj
      [("kind",.str "event"),("id",.str a.pattern.id)]) | throw "Unknown save event"
    return goal
  for goal in requested do
    let a := goal.pattern
    linked := linked || goal.linked
    let table ← eventOutcomes p g air goal menu
    let useful := live.any fun i => table[i]?.any fun bits => bits.any (· != bits[0]!)
    unless useful || targets.isEmpty do throw s!"Ineffective event {a.id}"
    if useful then products := products.push (s!"event:{a.site}:{a.polarity.toNat}",table)
  let mut comparisons := #[]
  let mut rows := #[]
  for i in live do
    let outcomes := (Array.range g.rows[i]!.children.size).map fun j =>
      products.filterMap fun (id,t) => do
        let bits ← t[i]?
        guard (bits[j]! && bits.contains false)
        return id
    if outcomes.all (·.isEmpty) then continue
    rows := rows.push i
    comparisons := comparisons.push (Json.mkObj [("row",toJson i),("outcomes",toJson outcomes)])
  if rows.isEmpty then throw s!"No event comparison at {menu}"
  return Json.mkObj [("menu",.str menu),("kind",.str "events"),("rows",toJson rows),
    ("linked",toJson linked),("comparisons",.arr comparisons)]

def derive (p : Compiled) (g : Graph) (air : Bool) (groups : Array Commit.Group)
    (futures : Array Guidance.Future) (goals : Array Event.Goal) (input : Json) :
    Except String (Array Json) := do
  let mut saves := #[]
  let mut levels : Std.HashMap String (Array Nat) := {}
  for intent in (← input.getObj?).fold (fun xs _ v => xs.push v) #[] do
    let menu ← str intent "at"
    let kind ← str intent "kind"
    let scope := field intent "scope"
    let entry ← str scope "entry"
    let linked := field scope "kind" == .str "linked"
    let expected := if linked then Json.mkObj [("kind",.str "linked"),("entry",.str entry),
        ("from",.str "seen241+415282")] else Json.mkObj [("kind",.str "episode"),("entry",.str entry)]
    unless scope == expected && (!linked || (air && entry == "seen163")) &&
        field intent "timing" == .str "beforeAnswer" && !(saves.any (field · "menu" == .str menu)) do
      throw s!"Invalid save scope, timing or duplicate menu {menu}"
    if !levels.contains entry then
      let seeds := (g.roots.filter (·.scene == entry)).map (·.row)
      levels := levels.insert entry (Required.levels g.rows.size (fun i => g.rows[i]!.children) seeds g.rows.size)
    let d := levels[entry]!
    let live := (Array.range g.rows.size).filter fun i =>
      d[i]! > 0 && g.rows[i]!.site == menu && !g.rows[i]!.children.isEmpty
    if live.isEmpty then throw s!"Unreachable save {menu}"
    let resume := kind == "resume"
    let axis ← if resume then pure "exits" else str intent "dimension"
    let targets ← if resume then pure #[field intent "goal"] else (field intent "goals").getArr?
    unless (← intent.getObj?).size == (if resume then 5 else 6) && (resume || kind == "compare") &&
        (targets.map (field · "id")).toList.eraseDups.length == targets.size do throw s!"Invalid save intent at {menu}"
    if axis == "events" then
      if !linked && entry == "seen163" then throw "Unproved direct event save"
      saves := saves.push (← eventSave p g air goals menu live targets)
      continue
    unless axis == "exits" || (axis == "carry" && targets.isEmpty) do throw "Invalid save dimension"
    let possible := fun i (ids : Array String) => futures[i]!.exits.any ids.contains
    let sets ← targets.mapM fun target => do
      let id ← str target "id"
      unless (← target.getObj?).size == 2 do throw "Invalid save target"
      let exits ← match ← str target "kind" with
        | "exit" => pure #[id]
        | "route" => do
          let some group := groups.find? (·.id == id) | throw "Unknown save route"
          pure group.exits
        | _ => throw "Invalid save goal"
      unless live.any (possible · exits) do throw s!"Unreachable save target {id}"
      return exits
    let rows := live.filter fun i =>
      if resume then possible i sets[0]!
      else
        let children := g.rows[i]!.children
        if sets.isEmpty then
          let changes := Guidance.changes (children.map (futures[·]!))
          if axis == "carry" then changes.carry else changes.exits
        else children.any fun j => sets.any fun ids => possible j ids != possible children[0]! ids
    if rows.isEmpty then throw s!"No comparison at {menu}"
    let detail := if resume then ("exits",toJson sets[0]!) else ("dimension",.str axis)
    saves := saves.push (Json.mkObj [("menu",.str menu),("kind",.str kind),("rows",toJson rows),detail])
  return saves

end KeyGuides.Saves
