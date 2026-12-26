import Steam.SourceSim
import Steam.ExternalJoin
import Steam.Opportunities
import Steam.Diagram
import Steam.PlannerExport
import Steam.Coverage
import Steam.Goals
import Kanon.Catalog
import Air.Catalog

open Lean Steam

private def decodeAnswer (j : Json) : Except String Answer := do
  let #[s, pc, i] ← j.getArr? | throw "Invalid answer"
  return ⟨⟨← s.getStr?, ← pc.getNat?⟩, ← i.getNat?⟩

private def checkPath (accept : String → Nat → List Answer → Loc → Option Trace)
    (events : Array (String × Event)) (goals : Json) (routes : List (String × EventRoute))
    (normalize : GoalPicks) (seen : Coverage) (indexes : PlanIndexes) (i : Nat)
    (j : Json) : Except String (Coverage × PlanIndexes) := do
  let entry ← (← j.getObjVal? "entry").getStr?
  let h ← (← j.getObjVal? "history").getNat?
  let #[scene, pc] ← (← j.getObjVal? "exit").getArr? | throw "Invalid exit"
  let expected := Loc.mk (← scene.getStr?) (← pc.getNat?)
  let answers ← (← (← j.getObjVal? "answers").getArr?).toList.mapM decodeAnswer
  let some trace := accept entry h answers expected | throw s!"Invalid path to {repr expected}"
  let goal ← fromJson? (j.getObjValD "event")
  let covered ← seen.record events i answers expected trace goal
  let chapter : Option String ← fromJson? (j.getObjValD "plan")
  let some start := chapter | do
    if goal.isSome then throw "Event replay lacks starting chapter"
    return (covered,indexes)
  let picks := answers.map (fun a => (a.menu.key,a.index))
  return (covered, ← indexes.record normalize goals routes start goal i entry h picks expected.key)

private def verifyGame (cases : Json) (planners : Option Json) (game : String) : IO String := do
  let model ← IO.ofExcept (Json.parse (← IO.FS.readFile s!"Steam/{game}.json"))
  let rows ← IO.ofExcept <| (model.getObjVal? "program" >>= Json.getArr?) >>= (·.mapM decodeRow)
  let p := buildProgram rows
  unless rows.all (fun r => p r.loc == some r) do throw (IO.userError "Source index mismatch")
  if game == "Kanon" && !Kanon.checkEvidence p then throw (IO.userError "Kanon evidence mismatch")
  if game == "AIR" && !Air.checkEvidence rows then throw (IO.userError "AIR evidence mismatch")
  let some compiled := compile rows | throw (IO.userError "Unresolved source target")
  unless SourceSim.check rows compiled do
    throw (IO.userError s!"{game} source/VM correspondence failed")
  let joins := if game == "Kanon" then Kanon.externalJoins else Air.externalJoins
  unless ExternalJoin.check rows joins do
    throw (IO.userError s!"{game} external guard joins failed")
  let graph ← IO.ofExcept (Json.parse (← IO.FS.readFile s!"../data/steam/{game}/graph.json"))
  let build ← IO.ofExcept <| model.getObjVal? "build" >>= Json.getNat?
  let catalog ← IO.ofExcept (Catalog.decode graph build)
  let diagram ← IO.ofExcept (Json.parse (← IO.FS.readFile s!"../data/steam/{game}/diagram.json"))
  IO.ofExcept (Diagram.verify catalog build diagram)
  let accept := if game == "Kanon" then Kanon.verifyPath compiled catalog
                else Air.verifyPath compiled catalog
  let bundle ← IO.ofExcept (cases.getObjVal? game)
  let paths ← IO.ofExcept <| bundle.getObjVal? "paths" >>= Json.getArr?
  let goals ← IO.ofExcept (Json.parse (← IO.FS.readFile s!"../data/steam/{game}/goals.json"))
  let entries := if game == "Kanon" then Kanon.entries else Air.entries
  let refs ← IO.ofExcept (Json.parse (← IO.FS.readFile s!"../data/steam/{game}/references.json"))
  let start ← IO.ofExcept (bundle.getObjVal? "referenceStart" >>= Json.getNat?)
  let examples ← IO.ofExcept (refs.getObjVal? "examples" >>= Json.getArr?)
  unless checkExamples paths start examples do throw (IO.userError s!"{game} reference mismatch")
  let content ← IO.ofExcept (Json.parse (← IO.FS.readFile s!"../data/steam/{game}/events.json"))
  let events ← IO.ofExcept (decodeEvents content)
  let plans ← IO.ofExcept (Json.parse (← IO.FS.readFile s!"../data/steam/{game}/event-goals.json"))
  let adapt ← if game == "AIR" then IO.ofExcept (Air.eventRoute catalog) else pure ordinaryRoute
  let routes ← IO.ofExcept (eventRoutes entries events adapt plans)
  let graphRows : Reduction.Rows ← IO.ofExcept (bundle.getObjVal? "rows" >>= fromJson?)
  let roots ← IO.ofExcept (bundle.getObjVal? "roots")
  let advice ← IO.ofExcept (Json.parse (← IO.FS.readFile s!"../data/steam/{game}/opportunities.json"))
  IO.ofExcept (Opportunities.verifyRoots graphRows roots)
  IO.ofExcept (Opportunities.verify graphRows content graph advice)
  let eligible : EventEligibility ← if game == "AIR" then
    IO.ofExcept (Air.eventEligibility catalog graphRows roots bundle)
    else pure (fun _ _ root event => event.reachable graphRows root (fun _ => none))
  IO.ofExcept (verifyEventInventory entries events roots plans eligible)
  let normalize := if game == "AIR" then Air.goalPicks else ordinaryPicks
  let mut indexes : PlanIndexes := {}
  let mut covered : Coverage := {}
  for i in [:paths.size] do
    match checkPath accept events goals routes normalize covered indexes i paths[i]! with
    | .error msg => throw (IO.userError s!"{game} witness {i}: {msg}")
    | .ok (result,rest) =>
      covered := result
      indexes := rest
  let goalIndex ← IO.ofExcept (planIndexJson goals indexes.goals)
  let eventIndex ← IO.ofExcept (planIndexJson plans indexes.events)
  let closure ← IO.ofExcept (model.getObjVal? "with_carry")
  IO.ofExcept (covered.verify rows closure events)
  let allowed : Reduction.Post := fun _ id =>
    .lit (covered.arms.contains id || covered.options.contains (id,0) || covered.exits.contains id)
  let post ← if game == "AIR" then IO.ofExcept (Air.chapterPost compiled bundle allowed)
             else pure (fun _ => allowed)
  let scores : Array Int ← if game == "Kanon" then
    IO.ofExcept (bundle.getObjVal? "scores" >>= fromJson?) else pure #[]
  let validate := if game == "Kanon" then Kanon.validate compiled allowed scores else Air.validate compiled post
  IO.ofExcept (covered.verifyGates catalog)
  let catalogTask ← IO.asTask (IO.lazyPure fun _ =>
    if game == "Kanon" then Kanon.verifyCatalog catalog bundle scores
    else Air.verifyCatalog catalog bundle)
  let (required, optional) ← verifyGoalsPar compiled entries validate bundle goals
  IO.ofExcept (← IO.wait catalogTask >>= IO.ofExcept)
  if let some exports := planners then
    let planner ← IO.ofExcept (exports.getObjVal? game)
    let policy ← if game == "AIR" then IO.ofExcept (Air.plannerPolicy bundle)
                  else pure Kanon.plannerPolicy
    IO.ofExcept (PlannerExport.verify model graph roots graphRows scores policy planner
      |>.mapError (fun msg => s!"{game}: {msg}"))
  unless checkTerminals compiled.program (covered.terminals.toList.map Prod.snd) do
    throw (IO.userError s!"{game} terminal certificate coverage failed")
  return (covered.report game build rows paths.size required optional goalIndex eventIndex).compress

def main (args : List String) : IO Unit := do
  let (file, planners) ← match args with
    | [file] => pure (file, none)
    | [file, path] => do
      let planners ← IO.ofExcept (Json.parse (← IO.FS.readFile path))
      pure (file, some planners)
    | _ => throw (IO.userError "Expected a witness file and optional planner exports")
  let cases ← IO.ofExcept (Json.parse (← IO.FS.readFile file))
  -- Leave the worker pool available for the catalog and chapter tasks even
  -- on two-core runners. Each game waits for those tasks before returning.
  let lines ← #["Kanon", "AIR"].mapM (verifyGame cases planners)
  for line in lines do
    IO.println line
