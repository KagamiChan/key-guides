import Lean.Util.CollectAxioms
import Lean.Elab.Command
import VerifyMain
import KeyGuides.Published
import Checks.Regression

open Lean Elab Command

-- Audit the complete import closure by module, including private helpers.
run_cmd do
  let env ← getEnv
  let modules := env.header.moduleNames
  for dir in ["KeyGuides","Checks"] do
    for file in ← System.FilePath.walkDir dir do
      if file.extension == some "lean" then
        let mod := (file.withExtension "").components.foldl Name.str .anonymous
        unless modules.contains mod do throwError "Missing audited module {mod}"
  let allowed := #[``propext,``Classical.choice,``Quot.sound]
  let mut state : CollectAxioms.State := {}
  let mut count := 0
  for (name,info) in env.constants.toList do
    let some idx := env.getModuleIdxFor? name | continue
    let mod := modules[idx.toNat]!
    unless [`KeyGuides,`Checks,`VerifyMain].any (·.isPrefixOf mod) do continue
    if info.isUnsafe && !info.isTheorem then continue
    if info.isTheorem then count := count + 1
    let (_,next) := ((CollectAxioms.collect name).run env).run state
    unless next.axioms.all allowed.contains do
      throwError "{name}: forbidden dependency in {← collectAxioms name}"
    state := next
  unless count > 0 do throwError "Empty audit"
  logInfo m!"Audited {count} theorems. Dependencies: {state.axioms}"
