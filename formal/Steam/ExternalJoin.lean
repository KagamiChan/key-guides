import Steam.Source

/-! External IFNs may change the observed arm. Only the guard and finite
jump-only paths to the next retained non-jump are hidden here. -/

namespace Steam.ExternalJoin

structure Witness where
  key : Nat
  site : Loc
  join : Loc

private def writes (key : Nat) : Op → Bool
  | .set k _ | .add k _ | .copy k _ | .menu k _ => k == key
  | _ => false

/-- Discover all guards without a modeled writer, independently of the witness list. -/
def unwritten (rows : Array Row) : List (Nat × Loc) :=
  rows.toList.filterMap fun r => match r.op with
    | .branch k .. => if rows.any (writes k ·.op) then none else some (k, r.loc)
    | _ => none

private def follow (p : Program) : Nat → Loc → Option Row
  | 0, _ => none
  | n + 1, pc => do
    let r ← p pc
    match r.op with
    | .jump t => follow p n t
    | _ => return r

private def checkOne (p : Program) (fuel : Nat) (w : Witness) : Bool :=
  match p w.site, p w.join with
  | some ⟨loc, .branch k _ _ t, after⟩, some r =>
    loc == w.site && k == w.key && r.loc == w.join &&
    follow p fuel ⟨loc.scene, after⟩ == some r && follow p fuel t == some r
  | _, _ => false

def check (rows : Array Row) (ws : List Witness) : Bool :=
  unwritten rows == ws.map (fun w => (w.key, w.site)) &&
  ws.all (checkOne (buildProgram rows) rows.size)

/-- Every intermediate instruction is a real source jump. Both the entire
register file and the continuation stack stay fixed throughout. -/
inductive Silent (p : Program) (regs : Nat → Int) (stack : List Loc) (join : Row) :
    Loc → Prop where
  | done {pc} : p pc = some join → (∀ t, join.op ≠ .jump t) → Silent p regs stack join pc
  | jump {pc loc after t} : p pc = some ⟨loc, .jump t, after⟩ →
      step p ⟨pc, regs, stack⟩ = some (.next ⟨t, regs, stack⟩) →
      Silent p regs stack join t → Silent p regs stack join pc

private theorem follow_sound {p : Program} {fuel : Nat} {pc : Loc} {r : Row}
    (ok : follow p fuel pc = some r) (regs : Nat → Int) (stack : List Loc) :
    Silent p regs stack r pc := by
  induction fuel generalizing pc with
  | zero => contradiction
  | succ n ih =>
    cases hit : p pc with
    | none => simp [follow, hit] at ok
    | some row =>
      obtain ⟨loc, op, after⟩ := row
      cases op <;> simp [follow, hit] at ok
      case jump t => exact .jump hit (by simp [step, hit]) (ih ok)
      all_goals subst r; exact .done hit (by simp)

/-- All valuations, including a fresh arbitrary value on each execution of
the guard, reach one fixed retained row. Allow any raw PC fetching this
guard, so the result applies again when the join is another external IFN. -/
def Stutters (p : Program) (w : Witness) : Prop :=
  ∃ cmp goal t after r,
    p w.site = some ⟨w.site, .branch w.key cmp goal t, after⟩ ∧
    p w.join = some r ∧ r.loc = w.join ∧
    ∀ raw, p raw = p w.site → ∀ (regs : Nat → Int) (stack : List Loc), ∃ pc,
      step p ⟨raw, regs, stack⟩ = some (.next ⟨pc, regs, stack⟩) ∧
      Silent p regs stack r pc

private theorem one_sound {p : Program} {fuel : Nat} {w : Witness}
    (ok : checkOne p fuel w = true) : Stutters p w := by
  cases site : p w.site with
  | none => simp [checkOne, site] at ok
  | some guardRow =>
    obtain ⟨loc, op, after⟩ := guardRow
    cases op <;> simp [checkOne, site] at ok
    case branch k cmp goal t =>
      cases dest : p w.join with
      | none => simp [dest] at ok
      | some r =>
        simp [dest] at ok
        obtain ⟨⟨⟨⟨rfl, rfl⟩, eq⟩, left⟩, right⟩ := ok
        refine ⟨cmp, goal, t, after, r, site, dest, eq, ?_⟩
        intro raw fetch regs stack
        simp only [step, fetch, site, Option.bind_eq_bind, Option.some_bind]
        split
        · exact ⟨_, rfl, follow_sound left regs stack⟩
        · exact ⟨_, rfl, follow_sound right regs stack⟩

theorem check_sound {rows : Array Row} {ws : List Witness} (ok : check rows ws = true) :
    unwritten rows = ws.map (fun w => (w.key, w.site)) ∧
    ∀ w ∈ ws, Stutters (buildProgram rows) w := by
  simp only [check, Bool.and_eq_true, beq_iff_eq, List.all_eq_true] at ok
  exact ⟨ok.1, fun w mem => one_sound (ok.2 w mem)⟩

end Steam.ExternalJoin
