import Checks.Regression
import KeyGuides.Published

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
  let label := Json.mkObj [("zh",.str "#1"),("en",.str "#1"),("ja",.str "#1")]
  for lang in ["zh","en","ja"] do
    if (Published.checkOrdinal (label.setObjVal! lang (.str "#10")) 1).isOk then
      throw (IO.userError s!"Accepted #10 as #1 in {lang}")
  IO.println "Passed source, dispatch, guard, terminal, plan, skip, scoped commitment, sibling, handoff, threshold, reset, condition, first-hit event, step policy, live phase, entry delta, decision, recovery, clear write, marker bypass and Steam grant controls."
