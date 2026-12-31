import KeyGuides.Saves
import KeyGuides.AchievementProtocol
import KeyGuides.ExitOperands
import KeyGuides.Reset
import KeyGuides.SecondaryFlags
import KeyGuides.Variants
import KeyGuides.DebugAccess
import KeyGuides.RetryProgress
import KeyGuides.TaskOutcomes
import KeyGuides.AirCompletion
import KeyGuides.Score
import KeyGuides.JointReport
import KeyGuides.Gallery
import KeyGuides.Unlock
import KeyGuides.SkipCauses
import KeyGuides.Display
import KeyGuides.Callbacks
import KeyGuides.Admission
import KeyGuides.Opaque
import KeyGuides.Episode
import KeyGuides.Erasure
import KeyGuides.KanonClosure

open Lean KeyGuides

def timed {α : Type} (label : String) (work : Unit → IO α) : IO α := do
  let t ← IO.monoMsNow
  let value ← work ()
  IO.println s!"{label} {(← IO.monoMsNow) - t} ms"
  return value

def load (game file : String) : IO Json := do
  IO.ofExcept (Json.parse (← IO.FS.readFile s!"../data/source/{game}/{file}.json"))

private def checked {α : Type} (action : Except String α) : IO {x // action = .ok x} :=
  match action with
  | .ok x => pure ⟨x,rfl⟩
  | .error msg => throw (IO.userError msg)

def candidateGraph (game : String) (p : Compiled) :
    IO {g // ∃ raw, Graph.decode p (game == "AIR") raw = .ok g} := do
  let out ← IO.Process.run {cmd := "python", args := #["-B","candidates.py",game]}
  let raw ← IO.ofExcept (Json.parse out)
  let ⟨g,h⟩ ← checked (Graph.decode p (game == "AIR") raw)
  return ⟨g,raw,h⟩

private def episodes (air : Bool) (g : Graph) : IO Unit := do
  let expected := if air then
    #[("seen170",0,37,87),("seen700",0,0,0),("seen800",0,0,0),
      ("seen163",0,1,14),("seen163",1,1,17)]
    else #[("seen050",0,44,96),("seen050",1,44,96),("seen050",2,44,97),("seen050",3,44,97)]
  let t := Episode.derive g.rows
  unless Episode.checked g.rows t && g.roots.size == expected.size do
    throw (IO.userError "Invalid episode bounds or repeated physical menu")
  for r in g.roots, (scene,history,lo,hi) in expected do
    unless r.scene == scene && r.history == history && Episode.exactRange t r.row lo hi do
      throw (IO.userError s!"Expected {scene}/{history} with {lo}–{hi} answers, got {r.scene}/{r.history} with {(t.get r.row).lo}–{(t.get r.row).hi}")
    IO.println s!"{r.scene}/{r.history}: {(t.get r.row).lo}–{(t.get r.row).hi} answers"

/-- Direct prerequisites on attainable ordinary title states, without overrides. -/
def chapterUnlocks (air : Bool) : Except String Json := do
  if !air then return .arr #[]
  let mut rules := #[]
  for scene in Admission.air.starts.tail do
    let page := rules.size + 1
    let flags := (Air.clears.filter fun (_,id) => AirCompletion.index id + 1 == page).map Prod.fst
    unless !flags.isEmpty && AirCompletion.masks.all (fun v =>
        (flags.all fun k => AirCompletion.bit v k == 1) == decide (page < AirCompletion.count v)) do
      throw s!"Invalid chapter prerequisites for {scene}"
    rules := rules.push (Json.mkObj [("scene",.str scene),("flags",toJson flags)])
  return .arr rules

namespace KeyGuides.Verify

def buildNumber (air : Bool) := if air then 25389580 else 25386434

/-- Reconstruct all emitted metadata from the same VM and graph used by
the passes below. A matching build number alone cannot validate the counts. -/
def metadata (air : Bool) (vm nodes : Json) (rows : Array Row) : Except String Json := do
  let app ← vm.getObjVal? "app" >>= Json.getNat?
  let scenes ← vm.getObjVal? "entries" >>= Json.getObj?
  let graph ← nodes.getObj?
  let gates := graph.fold (fun n _ node =>
    if node.getObjValD "kind" == .str "gate" then n+1 else n) 0
  let mut menus := 0
  let mut options := 0
  let mut exits := 0
  for r in rows do
    match r.op with
    | .menu _ n => menus := menus+1; options := options+n
    | .returnmenu => exits := exits+1
    | _ => pure ()
  let counts := Json.mkObj [("scenes",toJson scenes.size),("menus",toJson menus),
    ("options",toJson options),("gates",toJson gates),("exits",toJson exits),
    ("retainedInstructions",toJson rows.size)]
  return Json.mkObj [("game",.str (if air then "AIR" else "Kanon")),("app",toJson app),
    ("build",toJson (buildNumber air)),("sha256",.str (Gallery.taskInventory air).1),
    ("schema",toJson 1),("counts",counts)]

def handoff (air : Bool) (graph : Json) : Except String Json := do
  let entries ← graph.getObjVal? "entries" >>= Json.getArr?
  let links := entries.filter fun e => (e.getObjVal? "carry").isOk
  unless links.size == (if air then 1 else 0) do throw "Unexpected links"
  if !air then return .null
  let scene ← links[0]!.getObjVal? "scene" >>= Json.getStr?
  let carry ← links[0]!.getObjVal? "carry"
  let fromSite ← carry.getObjVal? "source" >>= Json.getStr?
  unless Air.validLink fromSite scene && carry.getObjValD "first" == toJson 12001 &&
      carry.getObjValD "last" == toJson 12069 do throw "Unproved chapter link"
  return Json.mkObj [("source",.str fromSite),("scene",.str scene),("heardPick",toJson Air.heardPick)]

def program (vm : Json) := vm.getObjVal? "program" >>= Json.getArr? >>= (·.mapM decodeRow)

def guardData (vm : Json) : Except String (Array String × Nat) := do
  let closure ← vm.getObjVal? "with_carry"
  return (← closure.getObjVal? "missing_guard_arms" >>= fromJson?,
    ← closure.getObjVal? "guard_arms" >>= Json.getNat?)

def eventFacts (air : Bool) (p : Compiled) (g : Graph) (rows : Array Row) (seen : Replay.Seen)
    (cmds : List Gallery.Command) (build vm messages evidence bindings inventory : Json) := do
  let windows ← Sibling.windows build vm messages
  let extra ← fromJson? ((evidence.getObjValD "raw").getObjValD "windows")
  Event.derive p g air seen windows extra rows cmds bindings inventory

def entrances (air : Bool) (p : Compiled) (g : Graph) (rows : Array Row) (missing : Array String)
    (stages : Array Condition.ScopedStage) : Except String (Array SkipCauses.Entrance × Array Json) := do
  let menus := rows.filterMap fun r => match r.op with
    | .menu .. => some r.loc.key
    | _ => none
  let picks ← SkipCauses.choices g menus
  return (picks,← SkipCauses.gates p g rows missing (if air then 6001 else 6004) stages picks)

/-- Raw inputs are shared by the passes that consume them. -/
structure Inputs where
  vm : Json
  graph : Json
  nodes : Json
  persistence : Json
  bindings : Json
  gallery : Json
  messages : Json
  inventory : Json

structure Context where
  build : Json
  events : Array Json
  guide : Json
  saves : Array Json
  unlocks : Json
  handoff : Json
  missing : Array String
  markers : Json
  skips : Array Json
  absent : Array String

structure Facts where
  gallery : Json
  conditions : Array Json
  audit : Array Json
  paths : Array Display.Path
  arms : List Condition.PhaseArm
  starts : Array Json
  counters : Array Json

def encode (air : Bool) (g : Graph) (ctx : Context) (facts : Facts) : Json :=
  let ⟨build,events,guide,saves,unlocks,handoff,missing,markers,skips,absent⟩ := ctx
  let ⟨gallery,conditions,audit,paths,arms,starts,counters⟩ := facts
  let splits := Condition.splits air
  let axes := if air then #[] else #[Kanon.nayuki, Kanon.mai]
  let historyAxes := axes.map fun a =>
    let present := (Array.range g.roots.size).filter fun i =>
      (Kanon.initial g.roots[i]!.history).read a.register == 1
    Json.mkObj [("id",toJson a.id),("register",toJson a.register),("bit",toJson a.bit),
      ("exit",toJson a.exit),("roots",toJson present)]
  Json.mkObj [("build",build),("saves",.arr saves),("gallery",gallery),("events",.arr events),("plannerGraph",toJson g),("guidance",guide),
    ("chapterUnlocks",unlocks),("gaps",toJson Persistence.gaps),("handoff",handoff),("historyAxes",.arr historyAxes),("conditions",.arr conditions),
    ("conditionAudit",.arr audit),("paths",toJson paths),("phaseArms",toJson arms),("splits",toJson splits),
    ("afterAnswers",.arr starts),("counterTests",.arr counters),
    ("missingGuardArms",toJson missing),("terminals",markers),
    ("skipCauses",.arr skips),("unreachable",toJson absent)]

structure Outputs where
  inputs : Inputs
  air : Bool
  p : Compiled
  g : Graph
  rows : Array Row
  context : Context
  source : SourceSim.check rows p = true
  trace : Replay.Trace p g rows
  count : Nat
  inventory : Guard.inventory rows trace.seen.arms.toList context.missing count = true
  gallery : {result : Json × List Gallery.Command // Gallery.Sound air p rows g result.1 result.2}
  derived : Condition.Result p g air
  parts : Array {j // Condition.Partition derived.stages j}
  display : {paths : Array Display.Path // ∀ path ∈ paths, Display.Explained g derived.stages (derived.answers.map Subtype.val) path}
  audit : Array {j // Display.Audited p g air derived.stages display.val context.events j}

/-- Equations retain the exact result of each fallible pass, including the
shared inputs and the order of the arrays used by the serializer. -/
structure Upstream (b : Outputs) : Prop where
  build : metadata b.air b.inputs.vm b.inputs.nodes b.rows = .ok b.context.build
  program : Verify.program b.inputs.vm = .ok b.rows
  compiled : compile b.rows = .ok b.p
  graph : ∃ raw, Graph.decode b.p b.air raw = .ok b.g
  nodes : b.inputs.graph.getObjVal? "nodes" = .ok b.inputs.nodes
  handoff : Verify.handoff b.air b.inputs.graph = .ok b.context.handoff
  copy : (!b.air || Dispatch.copyBlocks b.rows) = true
  guards : guardData b.inputs.vm = .ok (b.context.missing,b.count)
  dispatch : Dispatch.certify b.p b.g b.air b.context.missing b.inputs.nodes b.rows = .ok ()
  persistence : Persistence.verify b.air b.inputs.vm b.inputs.persistence b.rows b.g = .ok ()
  chapters : chapterUnlocks b.air = .ok b.context.unlocks
  replay : Replay.cover b.p b.g b.rows b.context.missing b.count = .ok ⟨b.trace,b.inventory⟩
  gallery : Gallery.check b.air b.inputs.vm b.inputs.persistence b.inputs.gallery b.trace.seen
    (Replay.cover_sound b.trace) = .ok b.gallery
  -- The save pass must consume the same futures and event goals that produced
  -- the serialized guidance and events, including the same terminal inventory.
  saves : ∃ exits groups futures goals intent,
    Terminals.verify b.air b.inputs.vm b.inputs.nodes b.inputs.persistence b.rows b.g =
      .ok (exits,b.context.markers,b.context.absent) ∧
    Terminals.exact exits b.trace.seen.exits.toList.toArray = true ∧
    Commit.groups b.inputs.bindings exits = .ok groups ∧
    Guidance.derive b.air groups b.g exits = .ok (b.context.guide,futures) ∧
    eventFacts b.air b.p b.g b.rows b.trace.seen b.gallery.val.2 b.context.build b.inputs.vm
      b.inputs.messages b.inputs.gallery b.inputs.bindings b.inputs.inventory = .ok (b.context.events,goals) ∧
    b.inputs.bindings.getObjVal? "saves" = .ok intent ∧
    Saves.derive b.p b.g b.air groups futures goals intent = .ok b.context.saves
  callbacks : ∃ raw, Callbacks.Certified b.air b.rows b.p b.context.events raw
  conditions : Condition.derive b.p b.g b.air b.rows b.trace.seen b.inputs.nodes = .ok b.derived
  partitions : Condition.partitions b.derived.stages = .ok b.parts
  skips : ∃ picks gates, entrances b.air b.p b.g b.rows b.context.missing b.derived.stages =
    .ok (picks,gates) ∧ b.context.skips = gates ++ picks.map toJson
  display : Display.derive b.g b.derived.stages (b.derived.answers.map Subtype.val) = .ok b.display
  audit : Display.audit b.p b.g b.trace.seen b.air b.derived.stages b.display.val b.context.events
    b.rows = .ok b.audit

structure Bundle extends Outputs where
  verified : Upstream toOutputs

def Bundle.facts (b : Bundle) : Facts :=
  ⟨b.gallery.val.1,b.parts.map Subtype.val,b.audit.map Subtype.val,b.display.val,
    b.derived.arms,b.derived.starts,b.derived.counters⟩

structure Sound (b : Bundle) (f : Facts) : Prop where
  upstream : Upstream b.toOutputs
  exactOutput : f = b.facts
  source : SourceSim.check b.rows b.p = true
  trace : Replay.Sound b.p b.g b.rows b.trace.seen
  inventory : ∀ key, key ∈ Guard.outcomes b.rows ↔
    key ∈ b.trace.seen.arms.toList ∨ key ∈ b.context.missing
  gallery : Gallery.Sound b.air b.p b.rows b.g f.gallery b.gallery.val.2
  partitions : ∀ j ∈ f.conditions, ∃ entry steps outcomes,
    j = Condition.partitionJson entry steps outcomes ∧ Condition.Ordered steps outcomes ∧
      ∀ s ∈ steps, Condition.StageSound b.p b.g b.air (entry,s)
  counters : ∀ j ∈ f.counters, Condition.Impact b.p b.g j
  answers : ∀ j ∈ f.starts, ∃ a, Condition.After b.p a ∧ j = Condition.answerJson a
  phases : f.arms.all (Condition.phaseBound b.derived.stages) = true
  decisions : Condition.valid b.g f.arms (Condition.splits b.air) = true
  paths : ∀ path ∈ f.paths, Display.Explained b.g b.derived.stages (b.derived.answers.map Subtype.val) path
  audit : ∀ j ∈ f.audit, Display.Audited b.p b.g b.air b.derived.stages f.paths b.context.events j

theorem facts_sound (b : Bundle) : Sound b b.facts :=
  ⟨b.verified,rfl,b.source,Replay.cover_sound b.trace,(Guard.inventory_sound b.inventory).2.2,
    b.gallery.property,
    fun _ h => Condition.partitions_sound b.derived b.parts h,
    (Condition.derive_sound b.derived).2.1,fun _ h => Condition.answers_sound b.derived h,
    b.derived.phases,(Condition.derive_sound b.derived).2.2,
    b.display.property,Display.audit_sound b.audit⟩

def Certified (b : Bundle) (json : Json) : Prop :=
  ∃ f, Sound b f ∧ json = encode b.air b.g b.context f

theorem verify_sound (b : Bundle) : Certified b (encode b.air b.g b.context b.facts) :=
  ⟨b.facts,facts_sound b,rfl⟩

def emit (b : Bundle) : {json // Certified b json} :=
  ⟨encode b.air b.g b.context b.facts,verify_sound b⟩

end KeyGuides.Verify

private def prepare (strict : Bool) (game : String) : IO Verify.Bundle := do
  let air := game == "AIR"
  let supplied ← load game "build"
  let vm ← load game "vm"
  let graph ← load game "graph"
  let ⟨nodes,nodesOk⟩ ← checked (graph.getObjVal? "nodes")
  let ⟨handoff,linkOk⟩ ← checked (Verify.handoff air graph)
  let ⟨rows,programOk⟩ ← checked (Verify.program vm)
  let ⟨build,buildOk⟩ ← checked (Verify.metadata air vm nodes rows)
  unless supplied == build do throw (IO.userError "Unpinned build or invalid inventory")
  let ⟨p,compiled⟩ ← checked (compile rows)
  let source ← IO.ofExcept (Replay.requireProof (SourceSim.check rows p = true) "Source mismatch")
  let copy ← IO.ofExcept (Replay.requireProof ((!air || Dispatch.copyBlocks rows) = true) "Source mismatch")
  timed "source correspondence" fun _ => do
    let raw ← IO.FS.readFile s!"../data/evidence/{game}/exits.json"
    let inventory : ExitOperands.Inventory ← IO.ofExcept (Json.parse raw >>= fromJson?)
    let _ ← IO.ofExcept (ExitOperands.verify air vm raw inventory)
    let reset ← IO.FS.readFile s!"../data/evidence/{game}/reset.json"
    let _ ← IO.ofExcept (Reset.verify air rows reset (Reset.inventory air))
    let retry ← IO.FS.readFile s!"../data/evidence/{game}/retry.json"
    let _ ← IO.ofExcept (Persistence.Retry.verify air vm retry (Persistence.Retry.inventory air))
    let audit ← IO.ofExcept (Json.parse (← IO.FS.readFile s!"../data/evidence/{game}/opaque.json"))
    let _ ← IO.ofExcept (Persistence.Opaque.verify p.program air vm (← IO.ofExcept (fromJson? audit)))
    pure ()
  let assignments ← IO.ofExcept (Json.parse (← IO.FS.readFile s!"../data/evidence/{game}/assignments.json"))
  timed "assignment erasure" fun _ => do
    IO.println (← IO.ofExcept (Erasure.verify air rows assignments))
  let ⟨g,graphOk⟩ ← timed "candidate graph" fun _ => candidateGraph game p
  let title ← IO.FS.readFile s!"../data/evidence/{game}/admission.json"
  let _ ← IO.ofExcept (Admission.verify air p g title)
  let ⟨(missing,count),guardsOk⟩ ← checked (Verify.guardData vm)
  IO.println s!"{game} {Verify.buildNumber air}: {rows.size} instructions, {g.rows.size} planner rows"
  let ⟨(),dispatchOk⟩ ← timed "static dispatch" fun _ =>
    checked (Dispatch.certify p g air missing nodes rows)
  timed "episode lengths and physical menu uniqueness" fun _ => episodes air g
  let audit ← IO.ofExcept (Json.parse (← IO.FS.readFile s!"../data/evidence/{game}/persistence.json"))
  let ⟨(),persistOk⟩ ← checked (Persistence.verify air vm audit rows g)
  let ⟨(exits,markers,absent),terminalsOk⟩ ← checked (Terminals.verify air vm nodes audit rows g)
  if air then
    timed "AIR completion" fun _ => do
      unless AirCompletion.certificate p g do throw (IO.userError "Invalid AIR completion certificate")
      let masks := AirCompletion.masks
      let classes := masks.length + (masks.filter (·.contains AirFrame.misuzu)).length
      IO.println s!"{masks.length} AIR masks, {classes} history classes, minimum episodes through First Sky {masks.map (fun v => (AirCompletion.remaining v).length)}"
  else
    timed "Kanon cross-run closure" fun _ => IO.ofExcept (Kanon.Closure.verify p g rows exits)
  timed "conditional title journeys" fun _ => do
    IO.ofExcept (Unlock.MultiRun.check air g)
    IO.ofExcept (Unlock.checkJourneys p g air)
  IO.println s!"{(← IO.ofExcept (vm.getObjVal? "markers" >>= Json.getArr?)).size} all-path markers, {(Persistence.clears air).length} clear exits"
  if strict then
    unless absent == (if air then #["seen233+31358"] else #[]) do
      throw (IO.userError "Unexpected unreachable menu inventory")
    if air then
      let evidence ← IO.ofExcept (vm.getObjVal? "exclusion" >>= (·.getObjVal? "missing_menus"))
      unless evidence == toJson absent do throw (IO.userError "Independent AIR exclusion mismatch")
  let bindings ← IO.ofExcept (Json.parse (← IO.FS.readFile s!"../data/semantics/{game}/guide.json"))
  let ⟨groups,groupsOk⟩ ← checked (Commit.groups bindings exits)
  let ⟨(guide,futures),guideOk⟩ ← timed "guidance" fun _ => checked (Guidance.derive air groups g exits)
  let idx := Replay.index rows
  let ⟨⟨trace,inventoryOk⟩,replayOk⟩ ← timed "replay" fun _ =>
    checked (Replay.cover p g rows missing count idx)
  let seen := trace.seen
  let evidence ← IO.ofExcept (Json.parse (← IO.FS.readFile s!"../data/evidence/{game}/gallery.json"))
  unless air do
    let table ← timed "score conservation" fun _ => IO.ofExcept (Kanon.Score.verify p g rows seen)
    IO.println s!"seen500 caller inputs {table}"
  let tasks ← IO.FS.readFile s!"../data/evidence/{game}/tasks.json"
  let calls ← IO.ofExcept (fromJson? (evidence.getObjValD "taskCalls"))
  let taskData ← IO.ofExcept (Json.parse tasks >>= fromJson?)
  let _ ← IO.ofExcept (TaskLifecycle.verify air tasks calls taskData)
  let ⟨checkedGallery,galleryOk⟩ ← timed "gallery and task states" fun _ =>
    checked (Gallery.check air vm audit evidence seen (Replay.cover_sound trace))
  let gallery := checkedGallery.val.1
  let cmds := checkedGallery.val.2
  let raw ← IO.FS.readFile s!"../data/evidence/{game}/collections.json"
  let eligibility ← IO.FS.readFile s!"../data/evidence/{game}/eligibility.json"
  let src ← IO.ofExcept (Eligibility.readSource evidence)
  let report ← IO.ofExcept (Eligibility.verify air src eligibility)
  let debug ← IO.FS.readFile s!"../data/evidence/{game}/debug_access.json"
  let _ ← IO.ofExcept (DebugAccess.verify air rows p g src report debug)
  let direct := src.data
  let _ ← IO.ofExcept (DirectCollections.verify air direct seen.spans.toList raw)
  let outcomes ← IO.FS.readFile s!"../data/evidence/{game}/task_outcomes.json"
  let _ ← IO.ofExcept (TaskOutcomes.verify air direct calls seen.spans.toList outcomes
    (← IO.ofExcept (Json.parse outcomes >>= fromJson?)))
  let tapes := JointCollections.tapes air
  let joint ← timed s!"joint collections ({tapes.length} episodes)" fun _ =>
    IO.ofExcept (JointCollections.verify idx p g ⟨air,direct,calls,report.val⟩ 0 (!air) tapes)
  let native ← IO.ofExcept (Json.parse (← IO.FS.readFile s!"../data/evidence/{game}/native.json"))
  let rawRequests ← IO.FS.readFile s!"../data/evidence/{game}/achievements.json"
  let protocol ← IO.ofExcept (AchievementProtocol.verify air rows vm native report.val rawRequests)
  have _ := AchievementProtocol.inventory_run protocol.property joint.down
  IO.println gallery.compress
  let inventory ← IO.ofExcept (Json.parse (← IO.FS.readFile s!"../data/evidence/{game}/events.json"))
  let messages ← load game "messages"
  let ⟨(events,goals),eventsOk⟩ ← timed "event monitors" fun _ =>
    checked (Verify.eventFacts air p g rows seen cmds build vm messages evidence bindings inventory)
  let ⟨intent,intentOk⟩ ← checked (bindings.getObjVal? "saves")
  let ⟨saves,savesOk⟩ ← checked (Saves.derive p g air groups futures goals intent)
  timed "joint events" fun _ => Joint.Report.verify p g air inventory
  if air then
    let secondary ← IO.FS.readFile "../data/evidence/AIR/secondary_flags.json"
    let _ ← IO.ofExcept (SecondaryFlags.verify rows p g secondary)
  else unless Persistence.inventory p g false do throw (IO.userError "Wrong exit write sequence")
  let callbacks ← IO.FS.readFile s!"../data/evidence/{game}/callbacks.json"
  let callbackOk ← IO.ofExcept (Callbacks.verify air rows p events callbacks)
  IO.println s!"{events.size} certified events"
  let ⟨derived,derivedOk⟩ ← timed "conditions" fun _ =>
    checked (Condition.derive p g air rows seen nodes)
  let stages := derived.stages
  let ⟨parts,partsOk⟩ ← checked (Condition.partitions stages)
  let ⟨(picks,gates),skipsOk⟩ ← timed "static entrances" fun _ =>
    checked (Verify.entrances air p g rows missing stages)
  let refined := (picks.filter (!·.enough)).size
  if strict then
    unless (gates.size,refined) == (if air then (62,23) else (3,88)) do
      throw (IO.userError s!"Unexpected {game} entrance counts: {gates.size} gates, {refined} refined")
  IO.println s!"{gates.size} sufficient gate cuts, {picks.size} scoped menu cuts ({refined} refined to exact predicates)"
  let skips := gates ++ picks.map toJson
  IO.println s!"{parts.size} partitions, {derived.counters.size} internal two-way counter tests"
  let ⟨display,displayOk⟩ ← checked (Display.derive g stages (derived.answers.map Subtype.val))
  let ⟨checkedAudit,auditOk⟩ ← timed "condition audit" fun _ =>
    checked (Display.audit p g seen air stages display.val events rows)
  let inputs : Verify.Inputs := ⟨vm,graph,nodes,audit,bindings,evidence,messages,inventory⟩
  let audit := checkedAudit.map Subtype.val
  let variants ← IO.FS.readFile s!"../data/evidence/{game}/variants.json"
  let _ ← IO.ofExcept (Variants.verify air p.program audit assignments taskData variants)
  let countStrength := fun k => (audit.filter (fun a => a.getObjValD "strength" == .str k)).size
  IO.println s!"{countStrength "independentCausal"} independent, {countStrength "nonFlippable"} non-flippable, {countStrength "localEquivalence"} non-choice"
  let exactExits ← IO.ofExcept (Replay.requireProof (Terminals.exact exits seen.exits.toList.toArray = true) "Missing exit")
  IO.println s!"{count} witnessed arms, {missing.size} excluded, {exits.size} exits, unreachable menus {absent}"
  let ⟨unlocks,unlocksOk⟩ ← checked (chapterUnlocks air)
  let output : Verify.Outputs := ⟨inputs,air,p,g,rows,⟨build,events,guide,saves,unlocks,handoff,missing,markers,skips,absent⟩,
    source.down,trace,count,inventoryOk,checkedGallery,derived,parts,display,checkedAudit⟩
  return ⟨output,⟨buildOk,programOk,compiled,graphOk,nodesOk,
    linkOk,copy.down,guardsOk,dispatchOk,persistOk,unlocksOk,replayOk,galleryOk,
    ⟨exits,groups,futures,goals,intent,terminalsOk,exactExits.down,groupsOk,guideOk,eventsOk,intentOk,savesOk⟩,
    ⟨callbacks,callbackOk.down⟩,derivedOk,partsOk,⟨picks,gates,skipsOk,rfl⟩,
    displayOk,auditOk⟩⟩

def verify (strict : Bool) (game : String) : IO (Compiled × Replay.Seen × Graph × Array Display.Path × Json) := do
  let b ← prepare strict game
  return (b.p,b.trace.seen,b.g,b.display.val,(Verify.emit b).val)
