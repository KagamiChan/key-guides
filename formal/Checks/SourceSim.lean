import Steam.SourceSim
import Steam.ExternalJoin

open Steam

-- Call into the middle of b. Return to a+18 in the gap before the menu.
private def rows : Array Row := #[
  ⟨⟨"a", 10⟩, .call ⟨"b", 35⟩, 18⟩,
  ⟨⟨"a", 40⟩, .menu 1 2, 50⟩,
  ⟨⟨"a", 50⟩, .jump ⟨"a", 75⟩, 60⟩,
  ⟨⟨"a", 60⟩, .stop, 70⟩,
  ⟨⟨"a", 80⟩, .branch 1 .eq 0 ⟨"a", 105⟩, 90⟩,
  ⟨⟨"a", 90⟩, .exit, 100⟩,
  ⟨⟨"a", 110⟩, .transfer "c", 120⟩,
  ⟨⟨"b", 10⟩, .stop, 20⟩,
  ⟨⟨"b", 40⟩, .set 2 9, 50⟩,
  ⟨⟨"b", 50⟩, .add 2 (-4), 60⟩,
  ⟨⟨"b", 60⟩, .copy 3 2, 70⟩,
  ⟨⟨"b", 70⟩, .ret, 80⟩,
  ⟨⟨"c", 20⟩, .exit, 30⟩]

#guard (compile rows).any (SourceSim.check rows)

-- Mutate only the compiled image. The wrong jump still targets a valid instruction.
private def acceptsChange (line : Nat) (op : VM.Op) : Bool :=
  (compile rows).any fun m =>
    let scenes := m.program.sceneList.map fun sc =>
      if sc.id == 0 then
        {sc with code := sc.code.map fun i => if i.line == line then {i with op} else i}
      else sc
    SourceSim.check rows {m with program := ⟨scenes⟩}

#guard acceptsChange 50 (.go 4)
#guard !acceptsChange 50 (.go 5)
#guard acceptsChange 80 (.test (.bin .eq (.read (slot 1)) (.lit 0)) 6)
#guard !acceptsChange 80 (.test (.bin .ne (.read (slot 1)) (.lit 0)) 6)
#guard !acceptsChange 40 (.menu (slot 1) 3)

private def replay (pc pick : Nat) : Option (Loc × Int) := do
  let m ← compile rows
  let inputs := List.replicate 5 none ++ [some (Answer.mk ⟨"a", pc⟩ pick), none, none, none]
  let inputs := if pick == 1 then inputs ++ [none] else inputs
  let start := SourceSim.Outcome.next {cursor := ⟨0, 0⟩}
  let .exited loc store ← inputs.foldl (SourceSim.vmTick m) (some start) | none
  return (loc, store.read (slot 3))

#guard replay 40 0 == some (⟨"a", 90⟩, 5)
#guard replay 40 1 == some (⟨"c", 20⟩, 5)
#guard (replay 18 0).isNone
#guard (replay 40 2).isNone

private def rejects (c : VM.Cursor) (stack : List VM.Cursor) : Bool :=
  (compile rows).any fun m => (SourceSim.vmStep m ⟨c, stack, []⟩ none).isNone

#guard rejects ⟨1, 0⟩ [] -- unresolved stop
#guard rejects ⟨1, 4⟩ [] -- return underflow
#guard rejects ⟨0, 5⟩ [⟨0, 1⟩] -- exit with a pending return

private def diamond (extra : Array Row) : Array Row :=
  #[⟨⟨"s", 10⟩, .branch 98 .ne 0 ⟨"s", 40⟩, 20⟩] ++ extra ++ #[
    ⟨⟨"s", 30⟩, .jump ⟨"s", 50⟩, 40⟩,
    ⟨⟨"s", 50⟩, .exit, 60⟩]

private def joins : List ExternalJoin.Witness := [⟨98, ⟨"s", 10⟩, ⟨"s", 50⟩⟩]

#guard ExternalJoin.check (diamond #[]) joins
#guard !ExternalJoin.check (diamond #[]) []
-- The guard is still unwritten and the arms still reach the same exit.
#guard !ExternalJoin.check (diamond #[⟨⟨"s", 20⟩, .set 7 1, 30⟩]) joins
