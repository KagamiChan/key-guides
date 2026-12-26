import KeyGuides.Source

namespace KeyGuides

structure Compiled where
  program : Program
  scenes : Array String

def Op.relocate (f : Loc → Cursor) : Op Loc → Op Cursor
  | .jump t => .jump (f t)
  | .call t => .call (f t)
  | .test e t => .test e (f t)
  | .ret => .ret
  | .menu k n => .menu k n
  | .set k e => .set k e
  | .returnmenu => .returnmenu
  | .stop => .stop

/-- Count retained instructions strictly before a raw address in its scene.
The exclusive end of a scene is a valid unused fallthrough, never a fetch. -/
def address (rows : Array Row) (names : Array String) (t : Loc) : Cursor :=
  ⟨(names.findIdx? (· == t.scene)).getD names.size,
    ((rows.toList.filter (·.loc.scene == t.scene)).takeWhile (·.loc.pc < t.pc)).length⟩

def compile (rows : Array Row) : Except String Compiled := do
  let names := (rows.map (·.loc.scene)).toList.eraseDups.toArray
  let groups := names.map fun name => rows.filter (·.loc.scene == name)
  let resolve := fun (t : Loc) =>
    let i := (names.findIdx? (· == t.scene)).getD names.size
    Cursor.mk i (((groups[i]?.getD #[]).findIdx? (·.loc.pc ≥ t.pc)).getD (groups[i]?.getD #[]).size)
  let mut scenes := #[]
  for group in groups do
    let mut code := #[]
    let mut after := 0
    for r in group do
      unless after ≤ r.loc.pc do throw s!"Overlapping records at {r.loc.key}"
      after := r.after
      code := code.push (Instr.mk r.loc.pc (r.op.relocate resolve))
    scenes := scenes.push code
  return ⟨scenes,names⟩

end KeyGuides
