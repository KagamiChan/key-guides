import KeyGuides.Verify

open Lean

def main (args : List String) : IO Unit := do
  let strict := args.contains "--strict-gaps"
  let output : Option System.FilePath ← match args.erase "--strict-gaps" with
    | [] => pure none
    | ["--emit"] => pure (some "certified-facts.json")
    | ["--emit",file] => pure (some file)
    | _ => throw (IO.userError "Usage: key-guides-verify [--strict-gaps] [--emit [FILE]]")
  let results ← ["AIR","Kanon"].mapM fun game => do
    let (_,_,_,_,facts) ← timed game fun _ => verify strict game
    pure (game,facts)
  if let some file := output then
    IO.FS.writeFile file ((Json.mkObj results).compress ++ "\n")
    IO.println s!"Wrote {file}"
