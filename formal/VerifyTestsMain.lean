import Checks.Regression

def main : IO Unit := do
  IO.ofExcept Checks.run
  IO.println "Passed source, dispatch, guard, terminal, plan, skip, scoped commitment, sibling, handoff, threshold, reset, condition and first-hit event controls."
