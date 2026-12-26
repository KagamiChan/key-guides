import KeyGuides.Dispatch

namespace KeyGuides.Replay
open Reduction

/-- Cached prefixes retain a proof of origin. Extending a sibling never depends
on a store reconstructed from the (deliberately lossy) planner quotient. -/
structure Run (p : Compiled) (start : State) where
  now : State
  reached : Reachable p.program start now

variable {p : Compiled} {start : State}

def Run.take (r : Run p start) (a : Action) : Except String (Run p start) :=
  match h : transition p.program r.now a with
  | none => .error "Rejected VM action"
  | some t => .ok ⟨t,.step r.reached h⟩

def Run.label (r : Run p start) : Option String := do
  let c ← r.now.cursor
  let ⟨line,.test e _⟩ ← p.program.fetch c | none
  return arm (site p c line) (e.eval r.now.regs != 0)

theorem witnessed {r : Run p start} {id} (h : r.label = some id) :
    Guard.Fires p id start := by
  cases pos : r.now.cursor <;> simp [Run.label,pos] at h
  rename_i c
  cases f : p.program.fetch c <;> simp [f] at h
  rename_i ins
  obtain ⟨l,op⟩ := ins
  cases op <;> simp at h
  exact ⟨_,r.reached,_,_,_,_,pos,f,h.symm⟩

def project (s : Store) : Store :=
  (List.range 69).foldl (fun t i => t.write (12001+i) (s.read (12001+i))) {}

theorem projected (s : Store) (k : Nat) :
    (project s).read k = if 12001 ≤ k && k ≤ 12069 then s.read k else 0 := by
  suffices ∀ n, ((List.range n).foldl (fun (t : Store) i =>
      t.write (12001+i) (s.read (12001+i))) {}).read k =
      if 12001 ≤ k ∧ k < 12001+n then s.read k else 0 by
    rw [project,this]
    simp only [Bool.and_eq_true,decide_eq_true_eq]
    split <;> split <;> first | rfl | omega
  intro n
  induction n with
  | zero => rw [if_neg (by omega)]; rfl
  | succ n ih =>
    rw [List.range_succ,List.foldl_append,List.foldl_cons,List.foldl_nil,Store.read_write,ih]
    split
    · subst k; rw [if_pos (by omega)]
    · rename_i ne
      simp only [← Nat.add_assoc, Nat.lt_succ_iff, show k ≤ 12001+n ↔ k < 12001+n from
        ⟨fun h => Nat.lt_of_le_of_ne h ne, Nat.le_of_lt⟩]

structure Seen where
  arms : Std.HashSet String := {}
  exits : Std.HashSet String := {}
  ports : Std.HashSet (Nat × Nat) := {}
  saves : Array Store := #[]

/-- Replay deterministic instructions up to a checked decision. A port is
expanded once per traversal. All sibling actions share this exact boundary. -/
def walk (g : Graph) (i : Nat) (run : Run p start) (seed : Nat)
    (seen : Seen) : Nat → Except String Seen
  | 0 => .error "Non-decreasing replay"
  | fuel+1 => do
    let some c := run.now.cursor | throw "Early title"
    let some ins := p.program.fetch c | throw "Bad cursor"
    let some row := g.rows[i]? | throw "Invalid replay row"
    let mut out := seen
    match ins.op with
    | .returnmenu =>
      let key := site p c ins.line
      unless row.site == key && row.children.isEmpty do throw "Wrong terminal"
      let title ← run.take .advance
      unless title.now.cursor.isNone do throw "Missing title return"
      if key == "seen241+415282" then
        out := {out with saves := out.saves.push (project run.now.regs)}
      return {out with exits := out.exits.insert key}
    | .menu _ n =>
      unless row.site == site p c ins.line && row.children.size == n do throw "Menu mismatch"
      for j in [:n] do
        let pick := (j + (((hash (i,seed)).toNat >>> 32) % n)) % n
        if out.ports.contains (i,pick) then continue
        out := {out with ports := out.ports.insert (i,pick)}
        out ← walk g row.children[pick]! (← run.take (.choose pick)) seed out fuel
      return out
    | _ =>
      if let some id := run.label then out := {out with arms := out.arms.insert id}
      walk g i (← run.take .advance) seed out fuel

def cover (p : Compiled) (g : Graph) (rows : Array Row) (missing : Array String)
    (count : Nat) : Except String Seen := do
  let mut seen : Seen := {}
  -- A quotient row may have multiple concrete prefixes. Rotate the first
  -- visitor deterministically to cover guards that do not affect decisions.
  -- This is only a witness search budget. Exhaustion never proves absence.
  for seed in [:count] do
    seen := {seen with ports := {}, saves := #[]}
    for r in g.roots do
      let regs := if r.scene == "seen163" then seen.saves.filter (fun s => s.read 12019 == (r.history : Int))
        else if r.scene == "seen050" then #[Kanon.initial r.history] else #[{}]
      if regs.isEmpty then throw "Missing DREAM save"
      for s in regs do
        let origin := state ⟨r.entry,0⟩ [] s
        seen ← walk g r.row (p := p) (start := origin) ⟨origin,.refl⟩ seed seen (rows.size * g.rows.size)
    if seen.arms.size == count then break
  unless Guard.inventory rows seen.arms.toList missing count do
    let gaps := (Guard.outcomes rows).filter fun id => !seen.arms.contains id && !missing.contains id
    throw s!"Incomplete guard inventory ({seen.arms.size}/{count}): {gaps}"
  return seen

end KeyGuides.Replay
