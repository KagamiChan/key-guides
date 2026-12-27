import KeyGuides.Dispatch

namespace KeyGuides.Preconditions

/-- Compare only entries of the same chapter. The AIR handoff is a
history requirement in the event scope, never a title unlock bit. -/
abbrev Bits := List Nat

def missing (need current : Bits) := need.filter (!current.contains ·)

def exact (entries : List (Bits × Bool)) (need : Bits) :=
  entries.all fun (current,live) =>
    (live == (missing need current).isEmpty) &&
    entries.any fun (other,ok) => ok && decide (other.Perm (current ++ missing need current))

/-- Adding precisely these bits yields a live modelled entry, and every
successful entry contains every missing bit. No monotonicity assumption. -/
theorem required_root_bits {entries need current live}
    (ok : exact entries need = true) (entry : (current,live) ∈ entries) :
    (live = true ↔ missing need current = []) ∧
    (∃ other, (other,true) ∈ entries ∧ other.Perm (current ++ missing need current)) ∧
    ∀ other, (other,true) ∈ entries → ∀ bit ∈ missing need current, bit ∈ other := by
  have h := List.all_eq_true.mp ok _ entry
  simp [List.any_eq_true] at h
  refine ⟨by simp [h.1],h.2,?_⟩
  intro other mem bit absent
  have liveOther := (Bool.and_eq_true_iff.mp (List.all_eq_true.mp ok _ mem)).1
  simp [missing,List.filter_eq_nil_iff] at liveOther
  exact liveOther bit (List.mem_filter.mp absent).1

def derive (air : Bool) (roots : Array Root) (live : Root → Bool) : Except String Bits := do
  let axes := if air then [] else [Kanon.nayuki,Kanon.mai]
  let some start := roots.find? live | throw "No reachable entry"
  let entries := (roots.toList.filter (·.scene == start.scene)).map fun r =>
    ((axes.filter (fun a => a.value r.history == 1)).map (·.bit),live r)
  let need := (axes.map (·.bit)).filter fun bit =>
    entries.all fun (bits,ok) => !ok || bits.contains bit
  unless exact entries need && roots.all (fun r => !live r || r.scene == start.scene) do
    throw "Entry requirements are not an exact positive bit delta"
  return need

end KeyGuides.Preconditions
