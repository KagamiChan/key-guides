import KeyGuides.VM

/-! Control-flow semantics for retained Steam records. Raw offsets can address
records skipped by the register projection, including on return. Fetch advances
within the same scene. Native effects of skipped records are outside this model. -/

namespace KeyGuides

structure Loc where
  scene : String
  pc : Nat
  deriving Repr, DecidableEq, Hashable

def Loc.key (l : Loc) := s!"{l.scene}+{l.pc}"

structure Row where
  loc : Loc
  op : Op Loc
  after : Nat
  deriving DecidableEq

def Row.fall (r : Row) : Loc := ⟨r.loc.scene,r.after⟩

/-- Decode a retained row. The compiler emits signed deltas for subtraction. -/
def decodeRow (j : Lean.Json) : Except String Row := do
  let #[scene, pc, op, arg, after] ← j.getArr? | throw "Invalid row shape"
  let scene ← scene.getStr?
  let pc ← pc.getNat?
  let after ← after.getNat?
  unless pc < after do throw s!"Invalid record extent at {scene}+{pc}"
  let code ← op.getNat?
  let op : Op Loc ← match code, arg with
    | 15, _ | 271, _ => pure (.jump ⟨scene, ← arg.getNat?⟩)
    | 277, _ => pure (.jump ⟨← arg.getStr?,0⟩)
    | 278, .arr #[name, target] => pure (.call ⟨← name.getStr?, ← target.getNat?⟩)
    | 279, .null | 281, .null => pure .ret
    | 296, .arr #[key, count] =>
      let count ← count.getNat?
      if count < 2 then throw "Invalid menu width"
      pure (.menu (← key.getNat?) count)
    | 275, .arr #[key, cmp, goal, target] =>
      let cmp : Bin ← match ← cmp.getStr? with
        | "==" => pure .eq
        | "!=" => pure .ne
        | "<=" => pure .le
        | other => throw s!"Unsupported comparison {other}"
      pure (.test (.bin cmp (.read (← key.getNat?)) (.lit (← goal.getInt?))) ⟨scene, ← target.getNat?⟩)
    | 257, .arr #[key, value] => pure (.set (← key.getNat?) (.lit (← value.getInt?)))
    | 259, .arr #[key, delta] | 260, .arr #[key, delta] =>
      let k ← key.getNat?
      pure (.set k (.bin .add (.read k) (.lit (← delta.getInt?))))
    | 256, .arr #[dst, src] => pure (.set (← dst.getNat?) (.read (← src.getNat?)))
    | 793, _ =>
      unless (← arg.getNat?) < 65536 do throw "Invalid exit operand"
      pure .returnmenu
    | 25, .null => pure .stop
    | _, _ => throw s!"Unsupported record {code} at {scene}+{pc}"
  return ⟨⟨scene, pc⟩, op, after⟩

end KeyGuides
