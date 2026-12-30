import KeyGuides.Published.Base
import KeyGuides.Published.Check
import KeyGuides.Published.Recovery

namespace KeyGuides.Published
open Lean Reduction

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
  let accept := fun p ss => check g paths facts guide menus manifest p native ss
  IO.ofExcept (accept planner sections)
  let events ← IO.ofExcept (arr planner "events")
  let casesDir : System.FilePath := ← IO.ofExcept (str repair "dir")
  let cases ← readJson casesDir game
  let bytes ← IO.FS.readBinFile (casesDir / (game ++ ".bin"))
  let started ← IO.monoMsNow
  let (states,edges,joins) ← IO.ofExcept (products p g (game == "AIR") planner inventory cases bytes)
  IO.println s!"{game}: {events.size} events, {states} states, {edges} edges, {joins} event joins, 4 recoveries ({(← IO.monoMsNow)-started} ms)"
  let exitJoins ← IO.ofExcept (arr cases "exitJoins")
  unless exitJoins.size == (if game == "AIR" then 2 else 3) do throw (IO.userError "Missing exit joins")
  for item in exitJoins do IO.ofExcept (joinControls g item)
  IO.ofExcept (saveControls planner sections accept)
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
  let acceptManifest := fun m => check g paths facts guide menus m planner native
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
