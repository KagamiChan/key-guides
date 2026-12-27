import KeyGuides.Published

def main (args : List String) : IO Unit := do
  let [air,kanon] := args | throw (IO.userError "Expected AIR and Kanon publication directories")
  KeyGuides.Published.run "AIR" air
  KeyGuides.Published.run "Kanon" kanon
