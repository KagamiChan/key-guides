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

def candidateGraph (game : String) (p : Compiled) : IO Graph := do
  let out ← IO.Process.run {cmd := "python", args := #["-B","candidates.py",game]}
  IO.ofExcept (Json.parse out >>= Graph.decode p (game == "AIR"))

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

/-- Fields owned by the other independent verification passes. -/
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

structure Bundle where
  air : Bool
  p : Compiled
  g : Graph
  rows : Array Row
  context : Context
  source : SourceSim.check rows p = true
  trace : Replay.Trace p g rows
  inventory : ∃ count, Guard.inventory rows trace.seen.arms.toList context.missing count = true
  gallery : {result : Json × List Gallery.Command // Gallery.Sound air rows g result.1 result.2}
  derived : Condition.Result p g air
  parts : Array {j // Condition.Partition derived.stages j}
  display : {paths : Array Display.Path // ∀ path ∈ paths, Display.Explained g derived.stages (derived.answers.map Subtype.val) path}
  audit : Array {j // Display.Audited p g air derived.stages display.val context.events j}

def Bundle.facts (b : Bundle) : Facts :=
  ⟨b.gallery.val.1,b.parts.map Subtype.val,b.audit.map Subtype.val,b.display.val,
    b.derived.arms,b.derived.starts,b.derived.counters⟩

structure Sound (b : Bundle) (f : Facts) : Prop where
  source : SourceSim.check b.rows b.p = true
  trace : Replay.Sound b.p b.g b.rows b.trace.seen
  inventory : ∀ key, key ∈ Guard.outcomes b.rows ↔
    key ∈ b.trace.seen.arms.toList ∨ key ∈ b.context.missing
  gallery : Gallery.Sound b.air b.rows b.g f.gallery b.gallery.val.2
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
  ⟨b.source,Replay.cover_sound b.trace,by obtain ⟨_,h⟩ := b.inventory; exact (Guard.inventory_sound h).2.2,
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
  let build ← load game "build"
  let vm ← load game "vm"
  let number ← IO.ofExcept (build.getObjVal? "build" >>= Json.getNat?)
  unless number == (if air then 25389580 else 25386434) do throw (IO.userError "Unpinned build")
  let graph ← load game "graph"
  let nodes ← IO.ofExcept (graph.getObjVal? "nodes")
  let entries ← IO.ofExcept (graph.getObjVal? "entries" >>= Json.getArr?)
  let links := entries.filter fun e => (e.getObjVal? "carry").isOk
  unless links.size == (if air then 1 else 0) do throw (IO.userError "Unexpected links")
  let handoff ← if air then do
    let scene ← IO.ofExcept (links[0]!.getObjVal? "scene" >>= Json.getStr?)
    let fromSite ← IO.ofExcept (links[0]!.getObjVal? "carry" >>= (·.getObjVal? "source") >>= Json.getStr?)
    let carry ← IO.ofExcept (links[0]!.getObjVal? "carry")
    unless Air.validLink fromSite scene && carry.getObjValD "first" == toJson 12001 &&
        carry.getObjValD "last" == toJson 12069 do throw (IO.userError "Unproved chapter link")
    pure (Json.mkObj [("source",.str fromSite),("scene",.str scene),("heardPick",toJson Air.heardPick)])
  else pure Json.null
  let ⟨rows,p,source⟩ ← timed (α := Σ rows : Array Row, Σ p : Compiled, PLift (SourceSim.check rows p = true)) "source correspondence" fun _ => do
    let rows ← IO.ofExcept (vm.getObjVal? "program" >>= Json.getArr? >>= (·.mapM decodeRow))
    let p ← IO.ofExcept (compile rows)
    let source ← IO.ofExcept (Replay.requireProof (SourceSim.check rows p = true) "Source mismatch")
    unless !air || Dispatch.copyBlocks rows do
      throw (IO.userError "Source mismatch")
    let raw ← IO.FS.readFile s!"../data/evidence/{game}/exits.json"
    let inventory : ExitOperands.Inventory ← IO.ofExcept (Json.parse raw >>= fromJson?)
    let _ ← IO.ofExcept (ExitOperands.verify air vm raw inventory)
    let reset ← IO.FS.readFile s!"../data/evidence/{game}/reset.json"
    let _ ← IO.ofExcept (Reset.verify air rows reset (Reset.inventory air))
    let retry ← IO.FS.readFile s!"../data/evidence/{game}/retry.json"
    let _ ← IO.ofExcept (Persistence.Retry.verify air vm retry (Persistence.Retry.inventory air))
    let audit ← IO.ofExcept (Json.parse (← IO.FS.readFile s!"../data/evidence/{game}/opaque.json"))
    let _ ← IO.ofExcept (Persistence.Opaque.verify p.program air vm (← IO.ofExcept (fromJson? audit)))
    pure (Sigma.mk rows (Sigma.mk p source))
  let assignments ← IO.ofExcept (Json.parse (← IO.FS.readFile s!"../data/evidence/{game}/assignments.json"))
  timed "assignment erasure" fun _ => do
    IO.println (← IO.ofExcept (Erasure.verify air rows assignments))
  let g ← timed "candidate graph" fun _ => candidateGraph game p
  let title ← IO.FS.readFile s!"../data/evidence/{game}/admission.json"
  let _ ← IO.ofExcept (Admission.verify air p g title)
  let closure ← IO.ofExcept (vm.getObjVal? "with_carry")
  let missing : Array String ← IO.ofExcept (closure.getObjVal? "missing_guard_arms" >>= fromJson?)
  IO.println s!"{game} {number}: {rows.size} instructions, {g.rows.size} planner rows"
  timed "static dispatch" fun _ => do
    IO.ofExcept (Dispatch.certify p g air missing nodes rows)
  timed "episode lengths and physical menu uniqueness" fun _ => episodes air g
  let count ← IO.ofExcept (closure.getObjVal? "guard_arms" >>= Json.getNat?)
  let audit ← IO.ofExcept (Json.parse (← IO.FS.readFile s!"../data/evidence/{game}/persistence.json"))
  IO.ofExcept (Persistence.verify air vm audit rows g)
  let (exits,markers,absent) ← IO.ofExcept (Terminals.verify air vm nodes audit rows g)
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
  let groups ← IO.ofExcept (Commit.groups bindings exits)
  let (guide,futures) ← timed "guidance" fun _ => IO.ofExcept (Guidance.derive air groups g exits)
  let menus := rows.filterMap fun r => match r.op with
    | .menu .. => some r.loc.key
    | _ => none
  let idx := Replay.index rows
  let ⟨trace,inventoryOk⟩ ← timed "replay" fun _ => IO.ofExcept (Replay.cover p g rows missing count idx)
  let seen := trace.seen
  let evidence ← IO.ofExcept (Json.parse (← IO.FS.readFile s!"../data/evidence/{game}/gallery.json"))
  unless air do
    let table ← timed "score conservation" fun _ => IO.ofExcept (Kanon.Score.verify p g rows seen)
    IO.println s!"seen500 caller inputs {table}"
  let tasks ← IO.FS.readFile s!"../data/evidence/{game}/tasks.json"
  let calls ← IO.ofExcept (fromJson? (evidence.getObjValD "taskCalls"))
  let taskData ← IO.ofExcept (Json.parse tasks >>= fromJson?)
  let _ ← IO.ofExcept (TaskLifecycle.verify air tasks calls taskData)
  let checkedGallery ← timed "gallery and task states" fun _ => IO.ofExcept (Gallery.check air vm audit evidence seen (Replay.cover_sound trace))
  let (gallery,cmds) := checkedGallery.val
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
  let windows ← IO.ofExcept (Sibling.windows build vm (← load game "messages"))
  let extra : Array Sibling.Window ← IO.ofExcept (fromJson? ((evidence.getObjValD "raw").getObjValD "windows"))
  let (events,goals) ← timed "event monitors" fun _ => IO.ofExcept (Event.derive p g air seen windows extra rows cmds bindings inventory)
  let saves ← IO.ofExcept (Saves.derive p g air groups futures goals (← IO.ofExcept (bindings.getObjVal? "saves")))
  timed "joint events" fun _ => Joint.Report.verify p g air inventory
  if air then
    let secondary ← IO.FS.readFile "../data/evidence/AIR/secondary_flags.json"
    let _ ← IO.ofExcept (SecondaryFlags.verify rows p g secondary)
  else unless Persistence.inventory p g false do throw (IO.userError "Wrong exit write sequence")
  let callbacks ← IO.FS.readFile s!"../data/evidence/{game}/callbacks.json"
  let _ ← IO.ofExcept (Callbacks.verify air rows p events callbacks)
  IO.println s!"{events.size} certified events"
  let derived ← timed "conditions" fun _ =>
    IO.ofExcept (Condition.derive p g air rows seen nodes)
  let stages := derived.stages
  let parts ← IO.ofExcept (Condition.partitions stages)
  let skips ← timed "static entrances" fun _ => do
    let picks ← IO.ofExcept (SkipCauses.choices g menus)
    let gates ← IO.ofExcept (SkipCauses.gates p g rows missing (if air then 6001 else 6004) stages picks)
    let refined := (picks.filter (!·.enough)).size
    if strict then
      unless (gates.size,refined) == (if air then (62,23) else (3,88)) do
        throw (IO.userError s!"Unexpected {game} entrance counts: {gates.size} gates, {refined} refined")
    IO.println s!"{gates.size} sufficient gate cuts, {picks.size} scoped menu cuts ({refined} refined to exact predicates)"
    pure (gates ++ picks.map toJson)
  IO.println s!"{parts.size} partitions, {derived.counters.size} internal two-way counter tests"
  let display ← IO.ofExcept (Display.derive g stages (derived.answers.map Subtype.val))
  let checkedAudit ← timed "condition audit" fun _ =>
    IO.ofExcept (Display.audit p g seen air stages display.val events rows)
  let audit := checkedAudit.map Subtype.val
  let variants ← IO.FS.readFile s!"../data/evidence/{game}/variants.json"
  let _ ← IO.ofExcept (Variants.verify air p.program audit assignments taskData variants)
  let countStrength := fun k => (audit.filter (fun a => a.getObjValD "strength" == .str k)).size
  IO.println s!"{countStrength "independentCausal"} independent, {countStrength "nonFlippable"} non-flippable, {countStrength "localEquivalence"} non-choice"
  unless Terminals.exact exits seen.exits.toList.toArray do throw (IO.userError "Missing exit")
  IO.println s!"{count} witnessed arms, {missing.size} excluded, {exits.size} exits, unreachable menus {absent}"
  let unlocks ← IO.ofExcept (chapterUnlocks air)
  return ⟨air,p,g,rows,⟨build,events,guide,saves,unlocks,handoff,missing,markers,skips,absent⟩,
    source.down,trace,⟨count,inventoryOk⟩,checkedGallery,derived,parts,display,checkedAudit⟩

def verify (strict : Bool) (game : String) : IO (Compiled × Replay.Seen × Graph × Array Display.Path × Json) := do
  let b ← prepare strict game
  return (b.p,b.trace.seen,b.g,b.display.val,(Verify.emit b).val)
