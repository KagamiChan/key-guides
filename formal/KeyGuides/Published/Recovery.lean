import KeyGuides.Published.Base
import KeyGuides.Recovery

namespace KeyGuides.Published
open Lean Reduction

/-- Compare the complete production derivative after each answer and link.
Use the independently checked graph and the original event candidate. -/
def eventTrace (g : Graph) (goal : Event.Goal) (picks : List Required.Pick) :
    Except String Json := do
  let encode := fun i (m : Event.Memory) => Json.arr #[toJson i,toJson (Event.progressCode goal m),
    toJson (goal.pattern.before && m.visited),toJson m.linked,toJson (Event.predict goal m g.rows[i]!.site)]
  let mut i := g.roots[0]!.row
  let mut m : Event.Memory := {}
  let mut states := #[encode i m]
  for a in picks do
    let row := g.rows[i]!
    unless row.site == a.1 do throw "Wrong trace menu"
    let some child := row.children[a.2]? | throw "Wrong trace pick"
    m := Event.answer goal m a
    i := child
    states := states.push (encode i m)
    if Air.validLink g.rows[i]!.site "seen163" then
      let some root := g.roots.find? (fun r => r.scene == "seen163" &&
        r.history == (g.heard.contains i).toNat) | throw "Missing trace link"
      i := root.row
      m := {m with linked := true}
      states := states.push (encode i m)
  return .arr states

/-- Compact preorder of the event product. Each incoming edge carries
its target derivative and the production planner's feasibility bit. -/
abbrev ProductTable := Std.HashMap Nat (Event.Memory × Bool)

def position (g : Graph) (goal : Event.Goal) (i : Nat) (m : Event.Memory) :=
  i * 256 + (Event.progressCode goal m + 1).toNat * 8 +
    (goal.pattern.before && m.visited).toNat * 4 + m.linked.toNat * 2 +
    (Event.predict goal m g.rows[i]!.site).toNat

def visit (g : Graph) (goal : Event.Goal) (bytes : ByteArray) (i : Nat) (m : Event.Memory)
    (atWord : Nat) (seen : ProductTable) : Nat → Except String (Nat × ProductTable × Bool)
  | 0 => throw "Cyclic event product"
  | fuel+1 => do
    let offset := atWord * 4
    unless offset + 3 < bytes.size do throw "Truncated event product"
    let word := bytes[offset]!.toNat + bytes[offset+1]!.toNat * 256 +
      bytes[offset+2]!.toNat * 65536 + bytes[offset+3]!.toNat * 16777216
    let key := position g goal i m
    unless word / 2 == key do throw s!"Wrong event derivative {goal.pattern.id}/{atWord}/{i}"
    let planned := word % 2 == 1
    if let some (_,live) := seen[key]? then
      unless planned == live do throw "Changed plan at repeated derivative"
      return (atWord+1,seen,live)
    let r := g.rows[i]!
    let mut nextWord := atWord+1
    let mut table := seen
    let mut live := Event.predict goal m r.site
    for h : j in [:r.children.size] do
      let (n,t,b) ← visit g goal bytes r.children[j] (Event.answer goal m (r.site,j)) nextWord table fuel
      nextWord := n
      table := t
      live := live || b
    if goal.linked && !m.linked && Air.validLink r.site "seen163" then
      let some root := g.roots.find? (fun b => b.scene == "seen163" &&
        b.history == (g.heard.contains i).toNat) | throw "Missing event transfer"
      let (n,t,b) ← visit g goal bytes root.row {m with linked := true} nextWord table fuel
      nextWord := n
      table := t
      live := live || b
    unless planned == live do throw s!"Wrong event feasibility {goal.pattern.id}/{i}"
    return (nextWord,table.insert key (m,live),live)

def verdict : Recovery.Feasibility → Json
  | .invalid => .str "invalid"
  | .guaranteed => .str "guaranteed"
  | .possible => .str "possible"
  | .impossible => .str "impossible"

local instance : Inhabited Event.Memory := ⟨{}⟩

def joinCase (g : Graph) (goal : Event.Goal) (table : ProductTable) (item : Json) :
    Except String (Bool × Bool) := do
  let join ← str item "join"
  let picks : List Required.Pick ← fromJson? (field item "picks")
  let mut states := #[]
  for (key,m,_) in table.toList do
    let i := key / 256
    if m.linked || g.rows[i]!.site != join then continue
    let some dest := Recovery.replay g.rows i picks | continue
    states := states.push (position g goal dest (picks.foldl (Event.answer goal) m))
  let keys := states.qsort (· < ·)
  let rows := ((keys.map (· / 256)).toList.eraseDups).toArray
  let hit := Recovery.quantify keys.toList fun k => k % 2 == 1
  let feasible := Recovery.quantify keys.toList fun k => table[k]!.2
  let mut statuses := #[]
  if let some i := rows[0]? then
    let r := g.rows[i]!
    unless rows.all (fun j => g.rows[j]!.site == r.site) do throw "Ambiguous join menu"
    for j in [:r.children.size] do
      if hit != .impossible || feasible == .impossible then
        statuses := statuses.push Json.null
      else
        let kept := Recovery.quantify keys.toList fun k =>
          let next := Event.answer goal table[k]!.1 (r.site,j)
          table[position g goal g.rows[k/256]!.children[j]! next]!.2
        statuses := statuses.push (match kept with
          | .guaranteed => .str "viable" | .possible => .str "risk" | _ => .str "trap")
  let accepts := fun x => field x "states" == toJson keys && field x "rows" == toJson rows &&
    field x "feasibility" == verdict feasible && field x "hitScope" == verdict hit &&
    field x "statuses" == .arr statuses
  unless accepts item do throw s!"Wrong event join {join}"
  let merged := keys.size > rows.size
  if merged && accepts (item.setObjVal! "states" (toJson keys.pop)) then throw "Accepted lost derivative"
  for name in ["feasibility","hitScope"] do
    let wrong := if field item name == verdict .possible then verdict .guaranteed else verdict .possible
    if accepts (item.setObjVal! name wrong) then throw "Accepted wrong history quantifier"
  if statuses.contains (.str "trap") &&
      accepts (item.setObjVal! "statuses" (.arr (statuses.map fun s =>
        if s == .str "trap" then .str "viable" else s))) then throw "Accepted wrong option"
  return (merged,statuses.contains (.str "risk"))

/-- Index turns by step so distinct visits to one row can have different
live answers. Check the entire returned suffix, including repeated picks. -/
def checkRecovery (p : Compiled) (g : Graph) (planner item : Json) (event : Option (Event.Goal × ProductTable)) :
    Except String Unit := do
  let id ← str item "id"
  let path : List Required.Pick ← fromJson? (field item "path")
  let start := g.roots[0]!.row
  let some history := Recovery.trace g.rows start path | throw "Invalid recovery trace"
  let saves ← arr planner "saves"
  let mut eligible := #[]
  let mut choices := #[]
  let mut memory : Event.Memory := {}
  let ranks ← if event.isSome then pure #[] else
    Guidance.distances g.rows (Required.parents g.rows) (Commit.target g.rows id)
  for t in history do
    let r := g.rows[t.row]!
    let mut declared := false
    for s in saves do
      if field s "menu" != .str r.site || !(← arr s "rows").contains (toJson t.row) then continue
      if let some _ := event then
        if field s "kind" == .str "events" then
          for c in ← arr s "comparisons" do
            if field c "row" == toJson t.row then
              for outcomes in ← arr c "outcomes" do
                if (← outcomes.getArr?).contains (.str id) then declared := true
      else if ranks[t.row]! > 0 then
        if field s "kind" == .str "compare" then declared := true
        if field s "kind" == .str "resume" then
          if (← arr s "exits").contains (.str id) then declared := true
    eligible := eligible.push declared
    let (options,next) := match event with
      | some (goal,table) =>
        let live := (List.range r.children.size).filter fun j =>
          table[position g goal r.children[j]! (Event.answer goal memory (r.site,j))]!.2
        (live,Event.answer goal memory (r.site,t.pick))
      | none => (Recovery.exits g.rows (Required.bits ranks) t,memory)
    choices := choices.push options
    memory := next
  let turns := history.enum.map fun (i,t) => Recovery.Turn.mk i t.pick
  let live : Recovery.Live := fun t => choices[t.row]!
  let some lost := turns.find? (Recovery.lost live) | throw s!"No lost goal {id}/{choices.size}"
  let some alt := Recovery.alternate live lost | throw "No alternative"
  let loss := field item "loss"
  let suffix : List Required.Pick ← fromJson? (field loss "suffix")
  let menu := path[lost.row]!.1
  unless lost.row+1 == path.length && suffix.head? == some (menu,alt) && loss == Json.mkObj
      [("step",toJson lost.row),("menu",.str menu),("pick",toJson lost.pick),("beforeLink",.bool false),
       ("alternative",toJson alt),("suffix",toJson suffix)] do throw "Wrong first loss"
  let repaired := path.take lost.row ++ suffix
  let some dest := Recovery.replay g.rows start repaired | throw "Invalid repair path"
  let accepts := fun xs => match event with
    | some (goal,_) =>
      let root := g.roots[0]!
      let initial := if root.scene == "seen050" then Kanon.initial root.history else {}
      (Recovery.toHit p goal g.rows[dest]!.site (state ⟨root.entry,0⟩ [] initial)
        (Event.update goal {} (.enter root.entry)) xs 10000).isSome
    | none => follows g.rows id start xs
  unless accepts repaired && !accepts repaired.dropLast && !accepts path do
    throw s!"Invalid repair or accepted a losing suffix for {id}"
  let save := field item "save"
  match Recovery.reload live (fun t => eligible[t.row]!) turns with
  | none => unless event.isSome && save == Json.null do throw "Missing reload witness"
  | some t =>
    let expected := Json.mkObj [("step",toJson t.row),("offset",toJson t.row),
      ("menu",toJson path[t.row]!.1),("beforeLink",.bool false),("suffix",toJson (repaired.drop t.row))]
    let accepts := fun x => x == expected
    unless t.row < lost.row && accepts save && !accepts (save.setObjVal! "step" (toJson (t.row+1))) do
      throw "Wrong reload point"

def products (p : Compiled) (g : Graph) (air : Bool) (planner inventory cases : Json) (bytes : ByteArray) :
    Except String (Nat × Nat × Nat) := do
  let candidates : Array Event.Candidate ← fromJson? inventory
  let events ← arr planner "events"
  let index ← arr cases "events"
  let joins ← arr cases "joins"
  let losses ← arr cases "losses"
  let endings ← arr cases "endings"
  let origins := if air then #[0] else #[0,1,2,3]
  unless index.size == events.size && events.size == (if air then 43 else 41) do throw "Event count"
  let mut cursor := 0
  let mut count := 0
  let mut merged := false
  let mut risk := false
  let mut checked := 0
  let mut recovered := 0
  for e in events, entry in index do
    let id ← str e "id"
    let some a := candidates.find? (fun c => "event:" ++ branch c.site c.polarity == id)
      | throw "Unknown candidate"
    let linked := field (field e "scope") "kind" == .str "linked"
    let goal : Event.Goal := ⟨a,.tested a.site a.polarity,linked,← fromJson? (field e "frontier")⟩
    unless field entry "id" == .str id && field entry "origins" == toJson origins &&
        a.prior.length < 30 && g.rows.size < 2^23 do throw "Wrong event starts or encoding bounds"
    let mut seen : ProductTable := {}
    for root in origins do
      let (n,t,_) ← visit g goal bytes g.roots[root]!.row {} cursor seen (g.rows.size*2+1)
      cursor := n
      seen := t
      if root == 0 then
        for item in joins do
          if field item "id" == .str id then
            let (m,r) ← joinCase g goal seen item
            merged := merged || m
            risk := risk || r
            checked := checked+1
        for loss in losses do
          if field loss "id" == .str id then
            checkRecovery p g planner loss (some (goal,seen))
            recovered := recovered + 1
    unless field entry "end" == toJson cursor do throw "Incomplete event product"
    count := count + seen.size
  unless checked == joins.size && checked == 14 && merged && risk && recovered == losses.size &&
      cursor * 4 == bytes.size do throw "Incomplete planner coverage"
  for batch in [losses,endings] do
    unless batch.size == 2 && field batch[0]! "id" != field batch[1]! "id" do throw "Missing distinct repairs"
  for item in endings do checkRecovery p g planner item none
  return (count,cursor-events.size*origins.size,checked)

def joinControls (g : Graph) (traces : Json) : Except String Unit := do
  let id ← str traces "id"
  let join ← str traces "join"
  let rows := g.rows
  let levels := Required.levels rows.size (fun i => rows[i]!.children) #[g.roots[0]!.row] rows.size
  let origins := (Array.range rows.size).filter fun i => levels[i]! > 0 && rows[i]!.site == join
  if origins.isEmpty then throw "Missing exit join"
  let ranks ← Guidance.distances rows (Required.parents rows) (Commit.target rows id)
  let live := fun i => ranks[i]! > 0
  let classify := fun xs => Recovery.quantify xs (fun i => decide (live i))
  let result := classify origins.toList
  let statuses := rows[origins[0]!]!.children.mapIdx fun j _ =>
    match classify (origins.toList.map fun i => rows[i]!.children[j]!) with
    | .guaranteed => "viable"
    | .possible => "risk"
    | _ => "trap"
  let accepts := fun t => field t "rows" == toJson origins && field t "statuses" == toJson statuses &&
    field t "feasibility" == verdict result
  let wrong := if result == .possible then .guaranteed else Recovery.Feasibility.possible
  unless accepts traces && !accepts (traces.setObjVal! "feasibility" (verdict wrong)) &&
      !accepts (traces.setObjVal! "rows" (toJson origins.pop)) do throw s!"Invalid midway quantifier {join}"

def repairControls (p : Compiled) (seen : Replay.Seen) (g : Graph) (inventory planner repair : Json) :
    Except String Unit := do
  let (kept,suffix) ← fromJson? (α := List Required.Pick × List Required.Pick) (field repair "repair")
  let candidates : Array Event.Candidate ← fromJson? inventory
  let some a := candidates.find? (·.site == "seen163+280266") | throw "Missing event repair"
  let some e := (← arr planner "events").find? (field · "id" == .str "event:seen163+280266:1")
    | throw "Missing published event"
  let goal : Event.Goal := ⟨a,.tested a.site true,true,← fromJson? (field e "frontier")⟩
  let some excluded := a.exclude | throw "Missing exclusion"
  let hit ← eventTrace g goal (kept ++ suffix)
  let miss ← eventTrace g goal (kept ++ suffix.dropLast ++ [excluded])
  unless hit == field repair "hit" && miss == field repair "miss" && hit != miss do
    throw "Changed event transition"
  let entry := g.roots[0]!.entry
  let start := state ⟨entry,0⟩ [] {}
  let replay := fun xs => (Recovery.toHit p goal g.rows[119]!.site start
    (Event.update goal {} (.enter entry)) (kept ++ xs) 10000).map Subtype.val
  let some (some (record,m)) := replay suffix | throw "Repair misses first linked hit"
  let some (other,_) := seen.saves.find? (fun (s,_) => s.read 12019 != record.read 12019)
    | throw "Missing alternate DREAM record"
  let accepts := fun xs s memory => replay xs == some (some (s,memory))
  unless kept.length == 13 && suffix.length == 46 && suffix.head? == some a.pick &&
      suffix.getLast? == some ("seen163+245570",0) && record.read 12019 == 0 &&
      accepts suffix record m && !accepts suffix other m && !accepts suffix record {linked := true} &&
      !accepts suffix.dropLast record m do throw "Invalid linked repair or accepted mutation"

end KeyGuides.Published
