import Checks.Regression

def main : IO Unit := do
  IO.ofExcept Checks.run
  IO.println "Passed source, dispatch, guard, terminal, plan, skip, scoped commitment, sibling, handoff, threshold, reset, condition, first-hit event, step policy, live phase, entry delta, decision, recovery, clear write, marker bypass and Steam grant controls."
