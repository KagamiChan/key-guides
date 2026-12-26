import Steam.Terminal

open Steam Steam.VM

private def fork : Program :=
  ⟨[⟨0, #[⟨10, .test (.read ⟨.f, 1⟩) 2⟩, ⟨20, .returnmenu⟩,
      ⟨30, .returnmenu⟩]⟩]⟩

private def leftExit : TerminalCertificate :=
  ⟨0, [(⟨.f, 1⟩, 1)], [{cursor := ⟨0, 0⟩, branch := some (.read ⟨.f, 1⟩, true)}],
    [.advance], ⟨0, 1⟩⟩

example : checkTerminal fork {leftExit with target := ⟨0, 2⟩} = false := by decide
example : checkTerminal fork {leftExit with visits := leftExit.visits ++ leftExit.visits} = false := by decide
example : checkTerminal fork {leftExit with target := ⟨0, 0⟩, visits := [], actions := []} = false := by decide

private def rightExit : TerminalCertificate := ⟨0, [], [], [.advance], ⟨0, 2⟩⟩

example : checkTerminals fork [leftExit, leftExit] = false := by decide
example : checkTerminals fork [leftExit, rightExit] = true := by decide

-- An exit reached inside a call still has an outstanding return address.
private def nested : Program :=
  ⟨[⟨0, #[⟨10, .call 0 1⟩, ⟨20, .returnmenu⟩]⟩]⟩

example : checkTerminal nested {leftExit with visits := []} = false := by decide
