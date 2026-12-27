import Checks.Regression
import KeyGuides.Verify

open Lean KeyGuides

private def petition : IO Unit := do
  let build ← load "Kanon" "build"
  let vm ← load "Kanon" "vm"
  let table ← load "Kanon" "messages"
  let windows ← IO.ofExcept (Sibling.windows build vm table)
  let some w := windows.find? (·.scene == "seen198") | throw (IO.userError "Missing petition window")
  let events ← IO.ofExcept (Json.parse (← IO.FS.readFile "../data/evidence/Kanon/events.json") >>= Json.getArr?)
  let some e := events.find? (·.getObjValD "id" == .str "petition") | throw (IO.userError "Missing petition")
  let a : Sibling.Contrast ← IO.ofExcept (fromJson? (e.getObjValD "contrast"))
  unless Sibling.distinct w a 20 (some 178612) &&
      !Sibling.distinct w {a with positive := [178613]} 1 (some 178613) &&
      !(Sibling.windows build vm (table.setObjVal! "sha256" (.str "wrong"))).isOk do
    throw (IO.userError "Unbound petition coordinates")

def main : IO Unit := do
  IO.ofExcept Checks.run
  petition
  IO.println "Passed source, dispatch, guard, terminal, plan, skip, scoped commitment, sibling, handoff, threshold, reset, condition, first-hit event, step policy, live phase, entry delta, decision, recovery, clear write, marker bypass and Steam grant controls."
