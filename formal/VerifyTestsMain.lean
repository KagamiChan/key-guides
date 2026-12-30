import Checks.Regression
import KeyGuides.Published

open Lean KeyGuides

private def petition (vm events : Json) : IO (Array Sibling.RawWindow) := do
  let build ← load "Kanon" "build"
  let table ← load "Kanon" "messages"
  let windows ← IO.ofExcept (Sibling.windows build vm table)
  let some w := windows.find? (fun w => w.scene == "seen198" && w.start == 178612) | throw (IO.userError "Missing petition window")
  let events ← IO.ofExcept events.getArr?
  let some e := events.find? (·.getObjValD "id" == .str "petition") | throw (IO.userError "Missing petition")
  let a : Sibling.Contrast ← IO.ofExcept (fromJson? (e.getObjValD "contrast"))
  unless Sibling.distinct w.offsets a 20 (some 178612) &&
      !Sibling.distinct w.offsets {a with positive := [178613]} 1 (some 178613) &&
      !(Sibling.windows build vm (table.setObjVal! "sha256" (.str "wrong"))).isOk do
    throw (IO.userError "Unbound petition coordinates")
  return windows

-- Variant bindings depend only on the unordered destinations and event arms.
-- The full verifier certifies the basis, polarity and causality separately.
private def collapseAudit (p : Compiled) (g : Graph) (air : Bool) (fuel : Nat)
    (seen : Replay.Seen) (nodes : Json) (events : Array Json) : Except String (Array Json) := do
  let mut stages : Array Condition.ScopedStage := #[]
  for code in p.program, scene in [:p.program.size] do
    for ins in code, i in [:code.size] do
      let .test (.bin _ (.read r) _) _ := ins.op | continue
      let c := Cursor.mk scene i
      let id := Reduction.site p c ins.line
      let .ok node := nodes.getObjVal? id | continue
      unless (← node.getObjVal? "kind") == .str "gate" do continue
      -- Keep the forced prerequisite even though only its false arm is sampled.
      unless !air && id == "seen180+184000" do
        let some a := seen.samples[Reduction.arm id true]? | continue
        let some b := seen.samples[Reduction.arm id false]? | continue
        -- Some reads of 6006 in seen198 represent picks rather than counters.
        if !air && [6002,6003,6006].contains r &&
            (Condition.candidates air seen id r a b).isEmpty then continue
      let some f := Condition.fork p c fuel | throw s!"Missing outcomes {id}"
      stages := stages.push ("",⟨id,.null,true,f.target true,f.target false⟩)
  let ⟨dest,_⟩ ← Display.normalize stages
  let mut audit := #[]
  for (_,s) in stages do
    let shared := Display.collapse g (dest.getD s.yes s.yes) (dest.getD s.no s.no)
    if shared == .null then continue
    let arms := events.filterMap fun e =>
      if e.getObjValD "site" == .str s.site then some (e.getObjValD "polarity") else none
    audit := audit.push <| Json.mkObj [("site",.str s.site),("collapse",shared),("eventArms",.arr arms)]
  return audit

private def galleryControls (game : String) : IO Unit := do
  let evidence ← Published.readJson ("../data/evidence" / game : System.FilePath) "gallery"
  let raw := evidence.getObjValD "raw"
  let vm ← load game "vm"
  let rows ← IO.ofExcept (vm.getObjVal? "program" >>= Json.getArr? >>= (·.mapM decodeRow))
  let p ← IO.ofExcept (compile rows)
  let air := game == "AIR"
  let ⟨g,_⟩ ← candidateGraph game p
  if air then
    let secondary ← IO.FS.readFile "../data/evidence/AIR/secondary_flags.json"
    IO.ofExcept (Checks.secondaryChecks rows p g secondary)
  let closure := vm.getObjValD "with_carry"
  let idx := Replay.index rows
  let missing ← IO.ofExcept (fromJson? (closure.getObjValD "missing_guard_arms"))
  let count ← IO.ofExcept (closure.getObjValD "guard_arms").getNat?
  let trace ← IO.ofExcept (Replay.cover p g rows missing count idx)
  let seen := trace.val.seen
  let persistence ← Published.readJson ("../data/evidence" / game : System.FilePath) "persistence"
  let tasks ← IO.FS.readFile s!"../data/evidence/{game}/tasks.json"
  let calls ← IO.ofExcept (fromJson? (evidence.getObjValD "taskCalls"))
  IO.ofExcept (Checks.taskChecks air tasks calls)
  let assignments ← Published.readJson ("../data/evidence" / game : System.FilePath) "assignments"
  let events ← Published.readJson ("../data/evidence" / game : System.FilePath) "events"
  let nodes := (← load game "graph").getObjValD "nodes"
  let variants ← IO.FS.readFile s!"../data/evidence/{game}/variants.json"
  IO.ofExcept do
    unless air do
      -- Check the counter inventory and contributions without replaying every entry.
      let counters := fun rs => Condition.histories p {g with roots := #[]} false rs nodes seen
      let _ ← counters rows
      let some i := rows.findIdx? (fun r => match r.op with
        | .test (.bin _ (.read 6002) _) _ => true
        | _ => false) | throw "Missing counter test"
      if (counters (rows.eraseIdx! i)).isOk then
        throw "Accepted missing counter test"
    let audit ← collapseAudit p g air rows.size seen nodes (← events.getArr?)
    Checks.variantChecks air p g audit assignments (← Json.parse tasks >>= fromJson?) variants
  let check := fun e => Gallery.check air vm persistence e seen (Replay.cover_sound trace.val)
  let ⟨(_,cmds),_⟩ ← IO.ofExcept (check evidence)
  IO.ofExcept (Checks.pipelineChecks air p g rows seen assignments)
  let direct ← IO.ofExcept (DirectCollections.read evidence)
  let eligibility ← IO.FS.readFile s!"../data/evidence/{game}/eligibility.json"
  IO.ofExcept (Checks.eligibilityChecks air evidence eligibility)
  let debug ← IO.FS.readFile s!"../data/evidence/{game}/debug_access.json"
  IO.ofExcept (Checks.debugChecks air rows p g evidence eligibility debug)
  let report ← IO.ofExcept (Json.parse eligibility >>= fromJson?)
  let native ← Published.readJson ("../data/evidence" / game : System.FilePath) "native"
  let requests ← IO.FS.readFile s!"../data/evidence/{game}/achievements.json"
  IO.ofExcept (Checks.achievementChecks air rows vm native report requests)
  IO.ofExcept (Checks.jointCollectionChecks idx p g ⟨air,direct,calls,report⟩ seen.spans.toList)
  let collections ← IO.FS.readFile s!"../data/evidence/{game}/collections.json"
  IO.ofExcept (Checks.collectionChecks air direct seen.spans.toList collections)
  let outcomes ← IO.FS.readFile s!"../data/evidence/{game}/task_outcomes.json"
  IO.ofExcept (Checks.outcomeChecks air direct calls seen.spans.toList outcomes)
  let reject := fun name e => do
    if (check e).isOk then throw (IO.userError s!"Accepted {name}")
  let table := raw.getObjValD "table"
  let size ← IO.ofExcept (table.getObjValD "size").getNat?
  let change := fun k v => evidence.setObjVal! "raw" (raw.setObjVal! k v)
  reject "leftover bytes" (change "table" (table.setObjVal! "size" (toJson (size+2))))
  let records ← IO.ofExcept (raw.getObjValD "commands").getArr?
  let some i := records.findIdx? (·.getObjValD "opcode" == toJson 0x17b)
    | throw (IO.userError "Missing SETBGMFLAG")
  let system := raw.getObjValD "system"
  let flag := records[i]!.setObjVal! "scene" (system.getObjValD "scene")
  reject "system flag in story" (change "commands" (.arr (records.push flag)))
  if air then
    for id in [1162,1142] do
      reject "unsupported AIR image" (evidence.setObjVal! "missingCG" (toJson [id]))
    return
  let some ids := (fromJson? (α := List (List Nat)) (system.getObjValD "cg")).toOption.bind List.head?
    | throw (IO.userError "No CG enumeration")
  let backgrounds := ids.filter (· < 1001)
  let grid ← IO.ofExcept (evidence.getObjValD "grid").getArr?
  unless backgrounds.length == 7 && cmds.any (·.resource == 1039) do throw (IO.userError "Wrong controls")
  reject "background slots" (evidence.setObjVal! "grid" (.arr (grid ++ backgrounds.toArray.map toJson)))
  let pages ← IO.ofExcept (table.getObjValD "pages").getArr?
  let first ← IO.ofExcept pages[0]!.getArr?
  let some slot := first.findIdx? (fun k => k.getNat?.isOk) | throw (IO.userError "No direct slot")
  let bad := pages.modify 0 fun _ => Json.arr (first.modify slot (fun _ => toJson 1039))
  reject "reverse -1" (change "table" (table.setObjVal! "pages" (.arr bad)))
  reject "omitted subscene loads" (change "commands" (.arr (records.filter (·.getObjValD "opcode" != toJson 0x137))))
  let items ← IO.ofExcept events.getArr?
  let find := fun id key => (do
    let some item := items.find? (·.getObjValD "id" == .str id) | throw "Missing event"
    fromJson? (α := List Nat) (← item.getObjVal? key) : Except String _)
  let ws : Array Sibling.Window ← IO.ofExcept (fromJson? (raw.getObjValD "windows"))
  let windows ← petition vm events
  let bindings ← Published.readJson "../data/semantics/Kanon" "guide"
  IO.ofExcept (Checks.eventChecks p g seen windows ws rows cmds bindings events)
  IO.ofExcept do
    let start := Sibling.trace rows Sibling.origin
    let gate := "seen166+129488"
    let yes ← start (← find "bathroom-door" "answers") gate
    let no ← start (← find "bathroom-door" "bypass") gate
    let enter ← Sibling.trace rows yes.state [0] "seen166+137840"
    let back ← Sibling.trace rows yes.state [1] "seen166+137840"
    let skip ← Sibling.trace rows no.state [] "seen166+137840"
    let cg := fun t => Sibling.loads cmds t 1074
    unless cg enter && !cg back && !cg skip do throw "Incorrect CG 1074 attribution"
    let unpack ← find "ayu-unpacking" "answers"
    let fork ← start unpack "seen090+224514"
    let decline ← Sibling.trace rows fork.state [1] "seen090+253938"
    let bypass ← start (unpack.set 1 1 ++ List.replicate 7 0) "seen090+253938"
    unless bypass.state.regs.read 2 == 1 && !bypass.picks.contains ("seen090+224514",0) &&
        !Sibling.fetched bypass "seen090" 224696 && !Sibling.fetched decline "seen090" 224696 do
      throw "Unpacking bypass counted"
    let answers ← find "outside-council" "answers"
    let check := fun xs n => (Sibling.compareTraces rows ws cmds false xs n (some 228818)).isOk
    unless check answers 39 && !check answers.dropLast 39 && !check answers 40 do throw "Invalid council contrast"
    let saved ← start answers "seen198+220698"
    let a ← Sibling.trace rows saved.state [1] "seen198+235666"
    let b ← Sibling.trace rows saved.state [0] "seen198+235666"
    let inflated : Sibling.Window := ⟨"seen198",228818,235666,[228818,235218]⟩
    unless Sibling.fetched a "seen198" 235218 && Sibling.difference a b inflated == [228818] &&
        Sibling.loads cmds a 10407 && !Sibling.exclusive cmds a b ⟨"seen198",235122⟩ do
      throw "Shared tail or sprite counted as exclusive"

def main : IO Unit := do
  IO.ofExcept Checks.run
  Checks.jointReport
  galleryControls "AIR"
  galleryControls "Kanon"
  let label := Json.mkObj [("zh",.str "#1"),("en",.str "#1"),("ja",.str "#1")]
  IO.ofExcept (Published.checkOrdinal label 1)
  for lang in ["zh","en","ja"] do
    if (Published.checkOrdinal (label.setObjVal! lang (.str "#10")) 1).isOk then
      throw (IO.userError s!"Accepted #10 as #1 in {lang}")
  IO.println "Passed source, dispatch, guard, terminal, plan, skip, scoped commitment, sibling, handoff, threshold, reset, condition, first-hit event, step policy, live phase, entry delta, decision, recovery, clear write, marker bypass, gallery, joint collection, achievement protocol, event contrast and Steam grant controls."
