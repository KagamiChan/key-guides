import KeyGuides.Compile

namespace KeyGuides.SourceSim

def lower (f : Loc → Cursor) (s : Machine Loc) : State :=
  ⟨s.cursor.map f, s.stack.map f, s.regs⟩

theorem execute_map (f : Loc → Cursor) (s : Machine Loc) (t : Loc) (op : Op Loc) (a : Action) :
    execute (lower f s) (f t) (op.relocate f) a =
      (execute s t op a).map (lower f) := by
  obtain ⟨pos,stack,regs⟩ := s
  cases op <;> cases a <;> simp [execute,lower,Op.relocate,guard]
  all_goals first | (split <;> rfl) | (cases stack <;> rfl)

def checkRow (p : Compiled) (f : Loc → Cursor) (r : Row) :=
  p.scenes[(f r.loc).scene]? == some r.loc.scene &&
  p.program.fetch (f r.loc) == some ⟨r.loc.pc,r.op.relocate f⟩ &&
  next (f r.loc) == f r.fall

def check (rows : Array Row) (p : Compiled) :=
  (p.program.map Array.size).toList.sum == rows.size &&
  rows.all (checkRow p (address rows p.scenes))

/-- Raw control transfers and return frames may target records omitted by the
register projection. Fetch takes the first retained row at or beyond that
address without modeling the skipped records' native effects. -/
def fetch (rows : Array Row) (l : Loc) :=
  (rows.toList.filter (·.loc.scene == l.scene)).find? (l.pc ≤ ·.loc.pc)

private theorem before {pc : Nat} {r : Row} {xs : List Row}
    (hit : xs.find? (pc ≤ ·.loc.pc) = some r) :
    xs.takeWhile (·.loc.pc < pc) = xs.takeWhile (·.loc.pc < r.loc.pc) := by
  have le := List.find?_some hit
  simp at le
  induction xs with
  | nil => rfl
  | cons a xs ih =>
    by_cases h : pc ≤ a.loc.pc
    · simp [List.find?,h] at hit
      subst a
      simp [List.takeWhile,Nat.not_lt.mpr le]
    · simp [List.find?,h] at hit
      simp [List.takeWhile,Nat.lt_of_not_le h,Nat.lt_of_lt_of_le (Nat.lt_of_not_le h) le,ih hit]

theorem step {rows : Array Row} {p : Compiled} (ok : check rows p = true)
    {l : Loc} {r : Row} (hit : fetch rows l = some r)
    (stack : List Loc) (s : Store) (a : Action) :
    let f := address rows p.scenes
    let raw : Machine Loc := ⟨some l,stack,s⟩
    transition p.program (lower f raw) a = (execute raw r.fall r.op a).map (lower f) := by
  unfold fetch at hit
  obtain ⟨member,scene⟩ := List.mem_filter.mp (List.mem_of_find?_eq_some hit)
  have mem : r ∈ rows := Array.mem_toList.mp member
  have gap : address rows p.scenes l = address rows p.scenes r.loc := by
    simp only [address,eq_of_beq scene,before hit]
  have good := Array.all_eq_true_iff_forall_mem.mp (Bool.and_eq_true_iff.mp ok).2 _ mem
  simp only [checkRow,Bool.and_eq_true,beq_iff_eq] at good
  dsimp only
  rw [← execute_map]
  simp only [transition,lower,Option.map_some',Option.bind_eq_bind,Option.some_bind,gap,
    good.1.2,good.2]

end KeyGuides.SourceSim
