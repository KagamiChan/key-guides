import KeyGuides.Published

def main (args : List String) : IO Unit := do
  let [air,kanon,repair] := args | throw (IO.userError "Expected AIR and Kanon directories and an event repair")
  let traces ← IO.ofExcept (Lean.Json.parse repair)
  KeyGuides.Published.run "AIR" air traces
  KeyGuides.Published.run "Kanon" kanon traces
