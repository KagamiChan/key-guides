import KeyGuides.Condition

namespace KeyGuides.Condition
open Lean Reduction

structure Claim where
  basis : Basis
  yes : Bool

def candidates (air : Bool) (seen : Replay.Seen) (id : String) (r : Slot) (a b : Replay.Sample) :
    Array Claim := Id.run do
  if air && r == 69 then return #[⟨.phase .returnVisit,id != "seen230+32"⟩]
  if air && r == 93 then return #[⟨.phase .secondSearch,true⟩]
  if !air then
    for axis in [Kanon.nayuki,Kanon.mai] do
      if r == axis.register then return #[⟨.priorClear axis,false⟩]
  if r ≥ 100 && !(r == 6006 && id.startsWith "seen198+") then return #[]
  let mut out := #[]
  for (yes,pos,neg) in [(false,b,a),(true,a,b)] do
    for h : i in [:seen.picks.size] do
      if pos.every.testBit i && !neg.somePick.testBit i then
        let (menu,j) := seen.picks[i]
        out := out.push ⟨.picked menu j,yes⟩
        if a.linked then out := out.push ⟨.carried menu j,yes⟩
  return out

def certify (p : Compiled) (g : Graph) (air : Bool) (id : String) (linkedScope : Bool)
    (claim : Claim) : Bool :=
  let tests := ({} : Std.HashMap String (List Cursor × Bool)).insert id ([],claim.yes)
  if air then check p ⟨claim.basis,{},tests,linkedScope⟩ g.roots[0]!.entry
  else g.roots.all fun root =>
    check p ⟨claim.basis,Kanon.initial root.history,tests,linkedScope⟩ root.entry

def question : Basis → Except String Json
  | .picked id i => pure <| Json.mkObj [("kind",.str "picked"),("menu",.str id),("index",toJson i)]
  | .carried id i => pure <| Json.mkObj [("kind",.str "carried"),("menu",.str id),("index",toJson i)]
  | .priorClear a => pure <| Json.mkObj [("kind",.str "priorClear"),("axis",.str a.id)]
  | .phase f => pure <| Json.mkObj [("kind",.str "phase"),
      ("phase",.str (if f == .secondSearch then "secondSearch" else "returnVisit"))]
  | _ => throw "No reader template for this basis"


structure Stage where
  site : String
  basis : Json
  yesPass : Bool
  yes : String
  no : String
  deriving ToJson

def Stage.edges (s : Stage) := [s.yes,s.no]

def terminals (steps : List Stage) :=
  (steps.flatMap Stage.edges).eraseDups.filter fun id => !steps.any (·.site == id)

/-- Stages form an ordered decision DAG. Each non-root has a previous
parent, and every edge ends at a later check or a declared outcome. -/
def complete (steps : List Stage) (outcomes : List String) : Bool :=
  let sites := steps.map Stage.site
  !sites.isEmpty && !outcomes.isEmpty && decide sites.Nodup &&
    decide (outcomes.Perm (terminals steps)) &&
    steps.enum.all fun (i,s) =>
      (i == 0 || (steps.take i).any (·.edges.contains s.site)) &&
      s.edges.all fun id => outcomes.contains id || (sites.drop (i+1)).contains id

def partitions (air : Bool) (all : Array (Bool × Stage)) : Except String (Array Json) := do
  let mut out := #[]
  let mut used : Std.HashSet String := {}
  for (linkedScope,start) in all do
    if used.contains start.site then continue
    let mut steps := [start]
    used := used.insert start.site
    -- A short circuit has a common early result and a next test on the other edge.
    for _ in [:all.size] do
      let some prev := steps.getLast? | throw "Missing stage"
      if prev.yes == prev.no then break
      let some (_,child) := all.find? (fun (scope,s) =>
        scope == linkedScope && !used.contains s.site && s.yes != s.no &&
        ((prev.yes == s.site && s.edges.contains prev.no) ||
         (prev.no == s.site && s.edges.contains prev.yes))) | break
      used := used.insert child.site
      steps := steps ++ [child]
    let outcomes := terminals steps
    unless complete steps outcomes do throw s!"Incomplete partition {start.site}"
    let scope := if linkedScope then
        Json.mkObj [("kind",.str "linked"),("entry",.str "seen163"),("from",.str "seen241+415282")]
      else Json.mkObj [("kind",.str "episode"),("entry",.str (if air then "seen170" else "seen050"))]
    out := out.push <| Json.mkObj [("scope",scope),("steps",toJson steps),("outcomes",toJson outcomes)]
  return out

def derive (p : Compiled) (g : Graph) (air : Bool) (source : Array Row) (seen : Replay.Seen)
    (nodes : Json) : Except String (Array Json × Array Json × Array String) := do
  let mut stages := #[]
  let mut starts := #[]
  let mut deferred := #[]
  for h : scene in [:p.program.size] do
    let code := p.program[scene]
    for i in [:code.size] do
      let c := Cursor.mk scene i
      let some ins := p.program.fetch c | throw "Missing instruction"
      let id := site p c ins.line
      if let .menu k n := ins.op then
        for j in [:n] do
          if let some dest := dispatch p k j (next c) source.size then
            starts := starts.push <| Json.mkObj [("menu",.str id),("index",toJson j),("at",.str dest.val)]
      let .test (.bin _ (.read r) _) _ := ins.op | continue
      let .ok node := nodes.getObjVal? id | continue
      unless (← node.getObjVal? "kind") == .str "gate" do continue
      let some a := seen.samples[arm id true]? | continue
      let some b := seen.samples[arm id false]? | continue
      let options := candidates air seen id r a b
      let some claim := options.find? (certify p g air id a.linked) | do
        deferred := deferred.push id
        continue
      let basis ← question claim.basis
      let some f := fork p c source.size | throw s!"No first outcome for {id}"
      let stage : Stage := ⟨id,basis,claim.yes,f.target claim.yes,f.target (!claim.yes)⟩
      stages := stages.push (a.linked,stage)
  unless stages.size == (if air then 194 else 233) && deferred.size == (if air then 16 else 24) do
    throw s!"Unexpected condition inventory: {stages.size} stages, deferred {deferred}"
  return (← partitions air stages, starts, deferred)

end KeyGuides.Condition
