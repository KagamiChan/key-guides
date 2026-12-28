import KeyGuides.Verify
import KeyGuides.Recovery

namespace KeyGuides.Published
open Lean Reduction

def field := Json.getObjValD
def str (o : Json) (k : String) := (field o k).getStr?
def arr (o : Json) (k : String) := (field o k).getArr?
def option (a : Required.Pick) := s!"{a.1}:{a.2}"
def branch (s : String) (b : Bool) := s!"{s}:{b.toNat}"
def eventId (e : Json) : Except String String := do
  let t := field e "trigger"
  return "event:" ++ branch (← str t "site") (← (field t "pass").getBool?)

/-- Transfer the checked policy through equality of the published columns.
The next choice may be read at any compatible row, including deviations. -/
theorem published_policy_sound {p rows post c ks i s goal rank nextPick published}
    (m : Matches p rows post (c,ks,i) s)
    (ok : Guidance.certified rows (Commit.target rows goal) rank = true)
    (guide : StepPlan.checked rows rank nextPick = true)
    (equal : ∀ j, published j = nextPick j)
    (b : i < rows.size) (pos : 0 < rank i) :
    ∃ path, StepPlan.Recommended rows published i path ∧ Plays p goal c ks s path := by
  rw [funext equal]
  exact StepPlan.suffix_plan m ok guide b pos

abbrev Wires := Std.HashMap (String × String × Nat) (Array Nat)

def expectedFlow (g : Graph) (paths : Array Display.Path) : Wires := Id.run do
  let mut first : Std.HashMap Required.Pick String := {}
  let mut edges : Wires := {}
  for path in paths do
    let mut dest := path.target
    for (id,pass) in path.via.reverse do
      let arm := branch id pass
      edges := (edges.insert (id,arm,pass.toNat) #[]).insert (arm,dest,0) #[]
      dest := id
    first := first.insert path.pick dest
  for h : i in [:g.rows.size] do
    let r := g.rows[i]
    for v : j in [:r.children.size] do
      let pick := (r.site,j)
      let dest := first[pick]?.getD g.rows[r.children[j]]!.site
      let key := (option pick,dest,0)
      edges := edges.insert key ((edges[key]?.getD #[]).push i)
  return edges

def checkConditionAudit (facts planner : Json) : Except String Unit := do
  let gates := (← arr facts "skipCauses").filter (field · "root" == .null)
  unless (← arr planner "conditionAudit") == (← arr facts "conditionAudit") do
    throw "Changed condition strength, witness or observation"
  unless (← arr planner "gateCuts") == gates do throw "Changed gate cut or root overlap"

def checkPlanner (g : Graph) (paths : Array Display.Path) (facts planner : Json) : Except String Unit := do
  checkConditionAudit facts planner
  unless field planner "graph" == toJson g && field planner "paths" == toJson paths do
    throw "Changed graph, root, score or display domain"
  for k in ["historyAxes","handoff","guidance"] do
    unless field planner k == field facts k do throw s!"Changed published {k}"
  let mut compounds := #[]
  for part in ← arr facts "conditions" do
    if (← arr part "steps").any (fun s => field (field s "basis") "kind" == .str "outcomes") then
      compounds := compounds.push part
  unless field planner "compounds" == .arr compounds do throw "Changed outcome formula or scope"
  let events ← (← arr facts "events").mapM fun e => do
    return e.setObjVal! "id" (.str (← eventId e))
  unless field planner "events" == .arr events do throw "Changed event monitor"

def details (n : Json) (kind : String) : Except String (Array Json) := do
  return (← arr n "details").filter fun d => field (field d "fact") "kind" == .str kind

-- Every accepted kind has a corresponding value and multiplicity check
-- below. In particular a valid fact on the wrong type of node is invalid.
def detailTypes (node : Json) : Except String Unit := do
  for d in ← arr node "details" do
    if field d "source" == .str "editorial" && field d "fact" == .null then continue
    let kind ← str (field d "fact") "kind"
    let (host,owner,purpose,priority,scope) ← match kind with
      | "prompt" => pure ("menu","menu","background","summary","all")
      | "unreachable" => pure ("menu","menu","warning","caution","all")
      | "fork" => pure ("menu","menu","advice","hint","rows")
      | "skip" => pure ("menu","menu","prerequisite","rule","roots")
      | "score" => pure ("option","option","outcome","rule","all")
      | "checkpoint" | "phase" => pure ("option","condition","outcome","rule","all")
      | "choice_effect" => pure ("option","option","outcome","rule","rows")
      | "related" => pure ("option","option","outcome","path","all")
      | "guidance" => pure ("ending","path","advice","hint","all")
      | "clearWrite" => pure ("ending","path","outcome","summary","all")
      | "marker" => pure ("ending","path","background","path","all")
      | "event" => pure ("event","path","prerequisite","rule","all")
      | _ => throw s!"Unknown derived fact {kind}"
    unless field node "kind" == .str host && field d "source" == .str "derived" &&
        field d "ownership" == .str owner && field d "purpose" == .str purpose &&
        field d "priority" == .str priority && field (field d "scope") "kind" == .str scope do
      throw s!"Misplaced {kind} at {field node "id"}"

def choiceCaption (menu label : Json) (index : Nat) : Except String Json := do
  let pairs ← ["zh","en","ja"].mapM fun lang => do
    let sep := if lang == "ja" then "・" else " · "
    return (lang,Json.str ((← str menu lang) ++ sep ++ s!"[{index}] " ++ (← str label lang)))
  return Json.mkObj pairs

def exactFact (n : Json) (kind : String) (expected : Option Json) : Except String Unit := do
  let ds ← details n kind
  unless ds.map (field · "fact") == expected.toArray &&
      ds.all (fun d => field (field d "scope") "kind" == .str "all") do
    throw s!"Changed {kind} on {field n "id"}"

def splitFact (s : Condition.Split) :=
  Json.mkObj [("kind",.str "checkpoint"),("priority",.str "first"),
    ("cases",toJson s.cases),("otherwise",.str s.otherwise)]

-- Track the save occurrence through a complete event product, including
-- the particular DREAM leaf that feeds the linked chapter.
def eventOutcomes (g : Graph) (goal : Event.Goal) (menu : String) :
    Except String (Std.HashSet (Nat × Nat)) := do
  let mut pending : List (Nat × Event.Memory × Option (Nat × Nat)) := [(g.roots[0]!.row,{},none)]
  let mut visited : Std.HashSet (Nat × Event.Memory × Option (Nat × Nat)) := {}
  let mut live : Std.HashSet (Nat × Nat) := {}
  for _ in [:g.rows.size*2+1] do
    if pending.isEmpty then return live
    let mut work := []
    for x in pending do
      if visited.contains x then continue
      visited := visited.insert x
      let (i,m,origin) := x
      let r := g.rows[i]!
      if Event.predict goal m r.site then
        if let some a := origin then live := live.insert a
        continue
      if r.site == "seen241+415282" && goal.linked then
        let some root := g.roots.find? (fun b => b.scene == "seen163" &&
          b.history == (g.heard.contains i).toNat) | throw "Missing linked root"
        work := (root.row,{m with linked := true},origin)::work
      for h : j in [:r.children.size] do
        let next := Event.consume goal (Event.consume goal m (.beforeMenu r.site)) (.answered r.site j)
        let src := if r.site == menu then some (i,j) else origin
        work := (r.children[j],next,src)::work
    pending := work
  throw "Non-terminating save comparison"

def checkSaves (g : Graph) (guide facts planner inventory : Json)
    (nodes : Std.HashMap String Json) : Except String Unit := do
  let saves ← arr planner "saves"
  let intents ← (field guide "saves").getObj?
  unless saves.size == intents.size do throw "Save inventory"
  let policy ← arr (field facts "guidance") "nodes"
  let candidates : Array Event.Candidate ← fromJson? inventory
  for intent in intents.fold (fun xs _ v => v::xs) [] do
    let menu ← str intent "at"
    let axis ← str intent "dimension"
    let entry ← str (field intent "scope") "entry"
    let seeds := (g.roots.filter (·.scene == entry)).map (·.row)
    let d := Required.levels g.rows.size (fun i => g.rows[i]!.children) seeds g.rows.size
    let mut rows := #[]
    let mut comparisons := #[]
    let mut products := #[]
    let mut linked := false
    let goals ← arr intent "goals"
    if axis == "events" then
      for target in goals do
        let id ← str target "id"
        let some c := candidates.find? (·.id == id) | throw "Unknown event"
        let some e := (← arr facts "events").find? (field · "id" == .str id) | throw "Uncertified event"
        let link := field (field e "scope") "kind" == .str "linked"
        linked := linked || link
        let goal : Event.Goal := ⟨c,.tested c.site c.polarity,link,← fromJson? (field e "frontier")⟩
        products := products.push (← eventId e,← eventOutcomes g goal menu)
    else unless goals.isEmpty do throw "Unsupported comparison"
    for h : i in [:g.rows.size] do
      let r := g.rows[i]
      if r.site != menu || d[i]! == 0 then continue
      if axis == "events" then
        let outcomes := (Array.range r.children.size).map fun j =>
          products.filterMap fun (id,live) => if live.contains (i,j) then some id else none
        if outcomes.all (· == outcomes[0]!) then continue
        comparisons := comparisons.push (Json.mkObj [("row",toJson i),("outcomes",toJson outcomes)])
      else if field (field policy[i]! "changes") axis != .bool true then continue
      rows := rows.push i
    let base := [("menu",.str menu),("rows",toJson rows)]
    let save := Json.mkObj (base ++ if axis == "events" then
        [("kind",.str "events"),("linked",toJson linked),("comparisons",.arr comparisons)]
      else [("kind",.str "compare"),("dimension",.str axis)])
    unless saves.contains save do throw s!"Wrong save comparison at {menu}"
    let some n := nodes[menu]? | throw "Missing save menu"
    let ds ← details n "fork"
    unless ds.map (fun a => field (field a "scope") "rows") == #[toJson rows] do throw "Wrong save scope"

-- Number all source menus, including unreachable ones, in chapter and script order.
def menuOrder (bindings : Array Json) (menus : Json) : Except String (Array String) := do
  let scenes := (← bindings.mapM (arr · "scenes")).flatten
  let mut order : RBMap (Nat × Nat) String (compareLex (compareOn Prod.fst) (compareOn Prod.snd)) := {}
  for site in (← menus.getObj?).fold (fun xs k _ => k::xs) [] do
    let [scene,offset] := site.splitOn "+" | throw s!"Invalid menu {site}"
    let some rank := scenes.findIdx? (· == .str scene) | throw s!"Missing scene {scene}"
    let some pos := offset.toNat? | throw s!"Invalid offset {site}"
    order := order.insert (rank,pos) site
  return order.toList.toArray.map Prod.snd

def checkOrdinal (label : Json) (number : Nat) : Except String Unit := do
  for lang in ["zh","en","ja"] do
    let sep := if lang == "ja" then "・" else " · "
    unless ((← str label lang).splitOn sep).head? == some s!"#{number}" do
      throw s!"Wrong {lang} menu ordinal at #{number}"

def calendarDay (date : Json) : Except String String := do
  let pad := fun (n : Nat) => if n < 10 then s!"0{n}" else toString n
  let month ← if field date "month" == .null then pure "unknown" else pad <$> (field date "month").getNat?
  return month ++ "-" ++ pad (← (field date "day").getNat?)

/-- Both pinned catalogs consist exactly of native requests. This says
nothing about a Steam grant. Check the complete key set, including zero. -/
def checkRequests (native facts manifest : Json) : Except String Unit := do
  let build := field facts "build"
  let t := field native "trophies"
  let ends ← arr facts "terminals"
  let story := (ends.filterMap fun e => (field e "markerOnAllPaths").getNat?.toOption).toList.mergeSort
  let n := story.length
  unless field native "game" == field build "game" && field native "build" == field build "build" &&
      field native "archiveSha256" == field build "sha256" && field t "format" == .str "ACHIEVEMENT_%03d" &&
      field t "story" == toJson story && field t "completion" == toJson 0 &&
      field t "gallery" == toJson (n+1) && field t "music" == toJson (n+2) do
    throw "Native request inventory"
  let mut pending := (0 :: story ++ [n+1,n+2]).map fun i =>
    "ACHIEVEMENT_" ++ (String.mk (List.replicate (3 - (toString i).length) '0')) ++ toString i
  for a in ← arr manifest "achievements" do
    let key ← str a "apiKey"
    unless pending.contains key && field a "status" == .str "native_request_checked" do
      throw "Changed native request"
    pending := pending.erase key
  unless pending.isEmpty do throw "Missing native request"

def check (g : Graph) (paths : Array Display.Path) (facts guide menus manifest planner inventory native : Json)
    (sections : Array Json) : Except String Unit := do
  checkPlanner g paths facts planner
  checkRequests native facts manifest
  let game ← str guide "game"
  let air := game == "AIR"
  let axes ← arr facts "historyAxes"
  let ends ← arr facts "terminals"
  let bindings ← arr guide "sections"
  let ids := fun (xs : Array Json) => xs.map (field · "id")
  unless field manifest "game" == .str game && field manifest "build" == field guide "build" &&
      field manifest "exits" == .arr (ends.map (field · "site")) &&
      field manifest "gallery" == field facts "gallery" &&
      field manifest "markedExits" == toJson (ends.filter (field · "markerOnAllPaths" != .null)).size &&
      ids bindings == ids (← arr manifest "sections") && ids sections == ids bindings do
    throw "Manifest inventory"
  let routes ← arr manifest "routes"
  let declared ← (field guide "routes").getObj?
  unless routes.size == declared.size do throw "Route inventory"
  for (id,binding) in declared.fold (fun xs k v => (k,v)::xs) [] do
    let some route := routes.find? (field · "id" == .str id) | throw "Missing route"
    unless field route "section" == field binding "section" &&
        field route "parent" == field binding "parent" do throw "Wrong route binding"
  let mut scenes : Std.HashMap String String := {}
  for b in bindings do
    for s in ← arr b "scenes" do scenes := scenes.insert (← s.getStr?) (← str b "id")
  let entry := field manifest "entry"
  if air then
    let hand := field facts "handoff"
    unless field entry "kind" == .str "carry" &&
        scenes[← str hand "scene"]? == some (← str entry "section") &&
        field (field (field entry "source") "ref") "id" == field hand "source" &&
        field (field (field entry "menu") "ref") "id" == (← (field hand "heardPick").getArrVal? 0) do
      throw "Changed DREAM entry"
  else
    unless field entry "kind" == .str "history" &&
        (← arr entry "sources").map (fun a => field (field a "ref") "id") == axes.map (field · "exit") do
      throw "Changed clear sources"
  let owners := field manifest "owners"
  let mut nodes : Std.HashMap String Json := {}
  let mut wires := expectedFlow g paths
  let mut partitions := #[]
  let mut seenEdges : Std.HashSet (String × String) := {}
  let mut actual : Wires := {}
  let mut related : Std.HashSet (String × String) := {}
  for chapter in sections do
    let id ← str chapter "id"
    for part in ← arr chapter "partitions" do partitions := partitions.push (id,part)
    for node in ← arr chapter "nodes" do
      detailTypes node
      let key ← str node "id"
      let physical ← if field node "kind" == .str "event" then str node "occurrence" else pure key
      unless !nodes.contains key && field owners key == .str id &&
          scenes[(physical.splitOn "+").head!]? == some id do throw s!"Invalid owner {key}"
      nodes := nodes.insert key node
      for d in ← details node "related" do
        let t := field (field d "fact") "event"
        let dest ← str (field t "ref") "id"
        unless field (field t "ref") "kind" == .str "event" &&
            field owners dest == field t "section" && field t "section" != .str id &&
            !related.contains (key,dest) do throw "Invalid cross-chapter reference"
        related := related.insert (key,dest)
    for e in (← arr chapter "edges") ++ (← arr chapter "links") do
      let src ← str e "from"
      let dst ← str e "to"
      let other := field e "section"
      let localEdge := other == .null
      unless field owners src == .str id && field owners dst == (if localEdge then .str id else other) &&
          !seenEdges.contains (src,dst) do throw "Invalid edge ownership"
      seenEdges := seenEdges.insert (src,dst)
      if field e "kind" == .str "requires" then
        unless localEdge && !related.contains (src,dst) do throw "Invalid event edge"
        related := related.insert (src,dst)
      else
        let port ← if localEdge then (field e "port").getNat? else pure 0
        let rows : Array Nat ← if field e "rows" == .null then pure #[] else fromJson? (field e "rows")
        actual := actual.insert (src,dst,port) (rows.qsort (· < ·))
  unless (← owners.getObj?).size == nodes.size do throw "Orphan owner"
  let checkToken := fun (token : Json) (kind : String) => (do
    let ref := field token "ref"
    let id ← str ref "id"
    let some dest := nodes[id]? | throw "Missing token target"
    unless field ref "kind" == .str kind && field token "section" == field owners id &&
        field token "label" == field dest "label" && field token "full" == field dest "full" do
      throw s!"Changed reference to {id}" : Except String Unit)
  if air then
    checkToken (field entry "source") "exit"
    checkToken (field entry "menu") "menu"
  else
    for token in ← arr entry "sources" do checkToken token "exit"
  checkSaves g guide facts planner inventory nodes
  let mut pending := nodes
  let takeNode := fun (id kind : String) => (do
    let some n := nodes[id]? | throw s!"Missing {id}"
    unless field n "kind" == .str kind do throw s!"Wrong type at {id}"
    pure n : Except String Json)
  let phases ← arr facts "phaseArms"
  let absent ← arr facts "unreachable"
  let skips ← arr facts "skipCauses"
  let saves ← arr planner "saves"
  let ordered ← menuOrder bindings menus
  let mut days : RBMap String (Array Json) compare := {}
  for h : i in [:ordered.size] do
    let site := ordered[i]
    let menu := field menus site
    let n ← takeNode site "menu"
    pending := pending.erase site
    checkOrdinal (field n "label") (i+1)
    unless field n "date" == field menu "date" do throw "Changed menu date"
    if !air then
      let day ← calendarDay (field menu "date")
      let item := Json.mkObj [("id",.str site),("label",field n "label")]
      days := days.insert day (((days.find? day).getD #[]).push item)
    let prompt := field menu "prompt"
    exactFact n "prompt" (if prompt == .null then none else some
      (Json.mkObj [("kind",.str "prompt"),("text",prompt)]))
    exactFact n "unreachable" (if absent.contains (.str site) then
      some (Json.mkObj [("kind",.str "unreachable")]) else none)
    unless (← details n "fork").size == (saves.filter (field · "menu" == .str site)).size do
      throw "Unexpected save advice"
    let mut remaining := skips.filter fun a => field a "target" == .str site && field a "root" != .null
    for d in ← details n "skip" do
      let rule := field (field d "fact") "rule"
      let roots ← arr (field d "scope") "roots"
      if roots.isEmpty then throw "Empty skip scope"
      for root in roots do
        let key := rule.setObjVal! "root" root
        let some i := remaining.findIdx? (· == key) | throw s!"Invalid skip rule at {site}"
        remaining := remaining.eraseIdx! i
    unless remaining.isEmpty do throw s!"Missing skip rule at {site}"
    let labels ← arr menu "options"
    let names := (Array.range labels.size).map fun j => option (site,j)
    unless field n "options" == toJson names do throw s!"Wrong options at {site}"
    for h : j in [:labels.size] do
      let key := option (site,j)
      let o ← takeNode key "option"
      pending := pending.erase key
      unless field o "menu" == .str site && field o "index" == toJson j && field o "label" == labels[j] do
        throw s!"Wrong physical pick {key}"
      wires := wires.insert (site,key,j) #[]
      for d in ← details o "related" do checkToken (field (field d "fact") "event") "event"
      let split := (Condition.splits air).find? (·.pick == (site,j))
      exactFact o "checkpoint" (split.map splitFact)
      let phase := phases.find? (field · "pick" == toJson (site,j))
      exactFact o "phase" (phase.map fun a => Json.mkObj [("kind",.str "phase"),
        ("search",field a "search"),("later",field a "later")])
      let mut delta := 0
      let mut affected := #[]
      let policy ← arr (field planner "guidance") "nodes"
      for h : i in [:g.rows.size] do
        if g.rows[i].site != site then continue
        if !air then delta := g.scores[g.rows[i].children[j]!]! - g.scores[i]!
        let choices ← arr policy[i]! "choices"
        if !(← arr choices[j]! "excludes").isEmpty then affected := affected.push i
      exactFact o "score" (if delta == 0 then none else some (Json.mkObj [("kind",.str "score"),("delta",toJson delta)]))
      let effects ← details o "choice_effect"
      unless effects.map (fun d => field (field d "scope") "rows") ==
          (if affected.isEmpty then #[] else #[toJson affected]) do throw "Wrong exclusion scope"
  let calendar := days.toList.map fun (day,items) => Json.mkObj [("day",.str day),("menus",.arr items)]
  unless field manifest "calendar" == .arr calendar.toArray do throw "Changed calendar"
  for t in ends do
    let id ← str t "site"
    let n ← takeNode id "ending"
    exactFact n "guidance" (some (Json.mkObj [("kind",.str "guidance")]))
    pending := pending.erase id
    unless field n "route" == field (field (field guide "endings") id) "route" do throw "Wrong route"
    exactFact n "clearWrite" (if field t "clear" == .null then none else some (Json.mkObj [("kind",.str "clearWrite")]))
    let marker := field t "markerOnAllPaths"
    exactFact n "marker" (if marker == .null then none else some (Json.mkObj [("kind",.str "marker"),("number",marker)]))
  for e in ← arr planner "events" do
    let id ← str e "id"
    let n ← takeNode id "event"
    exactFact n "event" (some (Json.mkObj [("kind",.str "event")]))
    pending := pending.erase id
    unless field n "occurrence" == field (field e "trigger") "site" do throw "Wrong event trigger"
    for a in (← arr e "prior").push (field e "pick") do
      let src := option (← fromJson? a)
      unless related.contains (src,id) do throw s!"Missing reverse link {src} → {id}"
      related := related.erase (src,id)
  unless related.isEmpty do throw "Unexpected event reference"
  let mut live : Std.HashSet String := {}
  for path in paths do
    for (id,pass) in path.via do
      let key := branch id pass
      let n ← takeNode key "condition_branch"
      unless field n "pass" == toJson pass && field n "condition" == .str id do throw "Changed polarity"
      pending := pending.erase key
      live := live.insert id
  let mut count := 0
  for part in ← arr facts "conditions" do
    let steps ← arr part "steps"
    if !steps.any (fun s => live.contains ((str s "site").toOption.getD "")) then continue
    count := count+1
    for stage in steps do
      let id ← str stage "site"
      if !live.contains id then continue
      let n ← takeNode id "condition"
      unless partitions.contains (← str owners id,part) do throw s!"Changed or misplaced partition at {id}"
      pending := pending.erase id
      let b := field stage "basis"
      let ref ← if field b "kind" == .str "priorClear" then do
          let some axis := axes.find? (field · "id" == field b "axis") | throw "Invalid axis"
          pure (Json.mkObj [("kind",.str "exit"),("id",field axis "exit")])
        else pure (Json.mkObj [("kind",.str "choice"),("id",field b "menu"),("index",field b "index")])
      let target ← str ref "id"
      let label ← if field ref "kind" == .str "exit" then do
          pure (field (← takeNode target "ending") "label")
        else do
          let j ← (field ref "index").getNat?
          let menu ← takeNode target "menu"
          let choice ← takeNode (option (target,j)) "option"
          choiceCaption (field menu "label") (field choice "label") j
      unless field n "ref" == ref && field n "label" == label &&
          field n "partition" == field steps[0]! "site" do throw "Changed question"
  unless pending.isEmpty && count == partitions.size do throw "Orphan node or partition"
  unless wires.size == actual.size do throw "Extra or missing displayed arm"
  for (key,rows) in wires.toList do
    unless actual[key]? == some rows do throw s!"Wrong display domain {key}"

def readJson (dir : System.FilePath) (name : String) : IO Json := do
  IO.ofExcept (Json.parse (← IO.FS.readFile (dir / (name ++ ".json"))))

-- Apply mutations after decoding the real files. No checksum failure can
-- accidentally satisfy a negative control here.
def controls (planner : Json) (sections : Array Json)
    (accepts : Json → Array Json → Except String Unit) : Except String Unit := do
  let reject := fun (name : String) p ss => do
    if (accepts p ss).isOk then throw s!"Accepted mutated {name}"
  let events ← arr planner "events"
  for id in ["event:seen140+302966:1","event:seen166+129488:0","event:seen090+224632:1","event:seen198+220860:1"] do
    let some i := events.findIdx? (field · "id" == .str id) | throw "Missing event"
    let bad := events.modify i (·.setObjVal! "frontier" (.arr #[]))
    reject "event boundary" (planner.setObjVal! "events" (.arr bad)) sections
  let graph := field planner "graph"
  let roots ← arr graph "roots"
  let borrowed := roots.modify 0 (·.setObjVal! "row" (field roots[1]! "row"))
  reject "entry" (planner.setObjVal! "graph" (graph.setObjVal! "roots" (.arr borrowed))) sections
  let rows ← arr graph "rows"
  let child := rows.modify 12755 (·.setObjVal! "children" (toJson #[12754,12755]))
  reject "child" (planner.setObjVal! "graph" (graph.setObjVal! "rows" (.arr child))) sections
  let guide := field planner "guidance"
  let policy ← arr guide "nodes"
  let changed := policy.modify 0 (·.setObjVal! "next" (.arr #[]))
  reject "next" (planner.setObjVal! "guidance" (guide.setObjVal! "nodes" (.arr changed))) sections
  let common := sections[0]!
  let nodes ← arr common "nodes"
  let some i := nodes.findIdx? (field · "id" == .str "seen160+165324:0") | throw "Missing #79"
  let ds ← arr nodes[i]! "details"
  let some k := ds.findIdx? (fun d => field (field d "fact") "kind" == .str "checkpoint") | throw "Missing split"
  let f := field ds[k]! "fact"
  let cases ← arr f "cases"
  for bad in [f.setObjVal! "priority" .null, f.setObjVal! "cases" (.arr cases.reverse),
      f.setObjVal! "cases" (.arr (cases.modify 1 (·.setObjVal! "minimum" (toJson 16))))] do
    let changed := ds.modify k (·.setObjVal! "fact" bad)
    let ns := nodes.modify i (·.setObjVal! "details" (.arr changed))
    reject "first match" planner (sections.modify 0 (·.setObjVal! "nodes" (.arr ns)))
  let edges ← arr sections[1]! "edges"
  let some j := edges.findIdx? (field · "from" == .str "seen236+10306:1") | throw "Missing #99"
  let dead := edges[j]!.setObjVal! "to" (.str "seen236+115026")
  for bad in [edges.eraseIdx! j,edges.push dead,edges.modify j (·.setObjVal! "rows" (toJson #[0]))] do
    reject "display arm" planner (sections.modify 1 (·.setObjVal! "edges" (.arr bad)))

def airControls (manifest : Json) (sections : Array Json)
    (accepts : Json → Array Json → Except String Unit) : Except String Unit := do
  let dream := sections[0]!
  let nodes ← arr dream "nodes"
  let find := fun id => (do
    let some i := nodes.findIdx? (field · "id" == .str id) | throw s!"Missing {id}"
    return i : Except String Nat)
  let question ← find "seen170+109764"
  let other ← find "seen170+151242"
  let first ← find "seen170+28458"
  let third ← find "seen170+81448"
  let pick ← find "seen170+49474:1"
  let ds ← arr nodes[pick]! "details"
  let bogus := Json.mkObj [("source",.str "derived"),("ownership",.str "option"),
    ("purpose",.str "warning"),("priority",.str "caution"),
    ("scope",Json.mkObj [("kind",.str "all")]),("fact",Json.mkObj [("kind",.str "unreachable")])]
  for (name,changed) in [
      ("menu ordinal",nodes.modify first (·.setObjVal! "label" (field nodes[third]! "label"))),
      ("condition label",nodes.modify question (·.setObjVal! "label" (field nodes[other]! "label"))),
      ("option reachability",nodes.modify pick (·.setObjVal! "details" (.arr (ds.push bogus))))] do
    if (accepts manifest (sections.set! 0 (dream.setObjVal! "nodes" (.arr changed)))).isOk then
      throw s!"Accepted mutated {name}"
  let parts ← arr dream "partitions"
  let some i := parts.findIdx? (fun p => ((arr p "steps").toOption.getD #[]).any
      (field · "site" == field nodes[question]! "id")) | throw "Missing DREAM partition"
  let some j := sections.findIdx? (field · "id" == .str "misuzu") | throw "Missing Misuzu"
  let moved := (← arr sections[j]! "partitions").push parts[i]!
  let ss := sections.modify 0 (·.setObjVal! "partitions" (.arr (parts.eraseIdx! i)))
  if (accepts manifest (ss.modify j (·.setObjVal! "partitions" (.arr moved)))).isOk then
    throw "Accepted misplaced DREAM partition"
  let bad := (field manifest "entry").setObjVal! "section" (.str "summer")
  if (accepts (manifest.setObjVal! "entry" bad) sections).isOk then throw "Accepted wrong handoff chapter"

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
def checkRecovery (g : Graph) (planner item : Json) (event : Option (Event.Goal × ProductTable)) :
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
      else if field s "kind" == .str "compare" && ranks[t.row]! > 0 then declared := true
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
  if let some (goal,_) := event then
    unless Event.predict goal (repaired.foldl (Event.answer goal) {}) g.rows[dest]!.site do
      throw "Repair misses event"
  else unless Commit.target g.rows id dest do throw "Repair misses ending"
  let save := field item "save"
  match Recovery.reload live (fun t => eligible[t.row]!) turns with
  | none => unless event.isSome && save == Json.null do throw "Missing reload witness"
  | some t =>
    let expected := Json.mkObj [("step",toJson t.row),("offset",toJson t.row),
      ("menu",toJson path[t.row]!.1),("beforeLink",.bool false),("suffix",toJson (repaired.drop t.row))]
    let accepts := fun x => x == expected
    unless t.row < lost.row && accepts save && !accepts (save.setObjVal! "step" (toJson (t.row+1))) do
      throw "Wrong reload point"

def products (g : Graph) (air : Bool) (planner inventory cases : Json) (bytes : ByteArray) :
    Except String (Nat × Nat × Nat) := do
  let candidates : Array Event.Candidate ← fromJson? inventory
  let events ← arr planner "events"
  let index ← arr cases "events"
  let joins ← arr cases "joins"
  let loss := field cases "loss"
  let origins := if air then #[0] else #[0,1,2,3]
  unless index.size == events.size && events.size == (if air then 43 else 41) do throw "Event count"
  let mut cursor := 0
  let mut count := 0
  let mut merged := false
  let mut risk := false
  let mut checked := 0
  let mut recovered := false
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
        if field loss "id" == .str id then
          checkRecovery g planner loss (some (goal,seen))
          recovered := true
    unless field entry "end" == toJson cursor do throw "Incomplete event product"
    count := count + seen.size
  unless checked == joins.size && checked == 7 && merged && risk && recovered &&
      cursor * 4 == bytes.size do throw "Incomplete planner coverage"
  checkRecovery g planner (field cases "ending") none
  return (count,cursor-events.size*origins.size,checked)

def joinControls (g : Graph) (traces : Json) : Except String Unit := do
  let rows := g.rows
  let levels := Required.levels rows.size (fun i => rows[i]!.children) #[g.roots[0]!.row] rows.size
  let origins := (Array.range rows.size).filter fun i => levels[i]! > 0 && rows[i]!.site == "seen090+267412"
  let ranks ← Guidance.distances rows (Required.parents rows) (Commit.target rows "seen412+300626")
  let live := fun i => ranks[i]! > 0
  let classify := fun xs => Recovery.quantify xs (fun i => decide (live i))
  let result := classify origins.toList
  let statuses := rows[origins[0]!]!.children.mapIdx fun j _ =>
    match classify (origins.toList.map fun i => rows[i]!.children[j]!) with
    | .guaranteed => "viable"
    | .possible => "risk"
    | _ => "trap"
  let accepts := fun t => field t "rows" == toJson origins && field t "statuses" == toJson statuses &&
    field t "feasibility" == .str (match result with
      | .possible => "possible" | .guaranteed => "guaranteed"
      | .impossible => "impossible" | .invalid => "invalid")
  unless result == .possible && accepts traces &&
      !accepts (traces.setObjVal! "feasibility" (.str "guaranteed")) do throw "Invalid midway quantifier"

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

def run (game : String) (dir : System.FilePath) (repair : Json) : IO Unit := do
  let manifest ← readJson dir "manifest"
  unless dir.fileName == (str manifest "hash").toOption do throw (IO.userError "Publication directory mismatch")
  let guide ← readJson ("../data/semantics" / game : System.FilePath) "guide"
  let menus ← load game "menus"
  let planner ← readJson dir "planner"
  let inventory ← readJson ("../data/evidence" / game : System.FilePath) "events"
  let sections ← (← IO.ofExcept (arr guide "sections")).mapM fun s => do
    readJson (dir / "sections") (← IO.ofExcept (str s "id"))
  let (p,seen,g,paths,facts) ← verify true game
  let native ← readJson ("../data/evidence" / game : System.FilePath) "native"
  let accept := fun p ss => check g paths facts guide menus manifest p inventory native ss
  IO.ofExcept (accept planner sections)
  let events ← IO.ofExcept (arr planner "events")
  let casesDir : System.FilePath := ← IO.ofExcept (str repair "dir")
  let cases ← readJson casesDir game
  let bytes ← IO.FS.readBinFile (casesDir / (game ++ ".bin"))
  let started ← IO.monoMsNow
  let (states,edges,joins) ← IO.ofExcept (products g (game == "AIR") planner inventory cases bytes)
  IO.println s!"{game}: {events.size} events, {states} states, {edges} edges, {joins} event joins, 2 recoveries ({(← IO.monoMsNow)-started} ms)"
  let swapped := events.modify 0 (·.setObjVal! "identity" (field events[1]! "identity"))
  if (accept (planner.setObjVal! "events" (.arr swapped)) sections).isOk then
    throw (IO.userError "Accepted swapped event evidence")
  for key in ["conditionAudit","gateCuts"] do
    let entries ← IO.ofExcept (arr planner key)
    for bad in [entries.pop,entries.modify 0 (·.setObjVal! "strength" .null)] do
      if (accept (planner.setObjVal! key (.arr bad)) sections).isOk then
        throw (IO.userError s!"Accepted changed {key}")
  let compounds ← IO.ofExcept (arr planner "compounds")
  let first ← IO.ofExcept (arr compounds[0]! "steps")
  let bad := first.modify 0 (·.setObjVal! "basis" (Json.mkObj [("kind",.str "outcomes")]))
  let lost := compounds.modify 0 (·.setObjVal! "steps" (.arr bad))
  if (accept (planner.setObjVal! "compounds" (.arr lost)) sections).isOk then
    throw (IO.userError "Accepted missing expression")
  let acceptManifest := fun m => check g paths facts guide menus m planner inventory native
  let requests ← IO.ofExcept (arr manifest "achievements")
  let wrong := requests.modify 0 (·.setObjVal! "status" (.str "unverified"))
  if (acceptManifest (manifest.setObjVal! "achievements" (.arr wrong)) sections).isOk then
    throw (IO.userError "Accepted changed request status")
  let inflated := (field manifest "gallery").setObjVal! "referenced" (field (field facts "gallery") "tracks")
  if (acceptManifest (manifest.setObjVal! "gallery" inflated) sections).isOk then
    throw (IO.userError "Accepted system tracks as story references")
  let trigger := field events[0]! "trigger"
  let flipped := trigger.setObjVal! "pass" (toJson (!(← IO.ofExcept (field trigger "pass").getBool?)))
  let changed := events.modify 0 (·.setObjVal! "trigger" flipped)
  if (accept (planner.setObjVal! "events" (.arr changed)) sections).isOk then
    throw (IO.userError "Accepted reversed event arm")
  if game == "Kanon" then
    IO.ofExcept (joinControls g repair)
    IO.ofExcept (controls planner sections accept)
    let calendar ← IO.ofExcept (arr manifest "calendar")
    let bad := calendar.modify 0 (·.setObjVal! "day" (.str "01-06"))
    if (acceptManifest (manifest.setObjVal! "calendar" (.arr bad)) sections).isOk then
      throw (IO.userError "Accepted changed calendar day")
  else
    let some i := events.findIdx? (field · "exclude" != .null) | throw (IO.userError "No event exclusion")
    let dropped := events.modify i (·.setObjVal! "exclude" .null)
    if (accept (planner.setObjVal! "events" (.arr dropped)) sections).isOk then
      throw (IO.userError "Accepted dropped exclusion")
    IO.ofExcept (airControls manifest sections acceptManifest)
    IO.ofExcept (repairControls p seen g inventory planner repair)
  IO.println s!"{game}: checked {sections.size} sections, {paths.size} caller paths and {g.rows.size} rows"

end KeyGuides.Published
