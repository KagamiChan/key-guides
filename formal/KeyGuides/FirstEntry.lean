import KeyGuides.Goals

namespace KeyGuides.SkipCauses
open Reduction

/-- A shared disjunction of (pick at this occurrence AND child predicate).
Nodes 0 and 1 reject and accept. An irrelevant menu consumes no test. -/
structure Entry where
  tests : Array (String × Array Nat)
  atRow : Array Nat

namespace Entry

def answer (e : Entry) (node : Nat) (a : Required.Pick) : Nat :=
  if node < 2 then node else
  match e.tests[node-2]? with
  | some (name,arms) => if name == a.1 then arms[a.2]?.getD 0 else node
  | none => 0

def accepts (e : Entry) (root : Nat) (path : List Required.Pick) :=
  path.foldl e.answer (e.atRow[root]?.getD 0) == 1

/-- Check the residual predicate on every legal answer, independently of
sharing, elimination of irrelevant menus, or the synthesis order. -/
def valid (e : Entry) (rows : Rows) (target : String) :=
  Required.allLt rows.size fun i h =>
    let r := rows[i]'h
    let node := e.atRow[i]?.getD 0
    if r.site == target then node == 1
    else if r.children.isEmpty then node == 0
    else Required.allLt r.children.size fun j b =>
      e.answer node (r.site,j) == e.atRow[r.children[j]'b]?.getD 0

theorem exact {e : Entry} {rows target goal i path}
    (ok : e.valid rows target = true) (run : follows rows goal i path = true) :
    e.accepts i path = true ↔ goal = target ∨ ∃ a ∈ path, a.1 = target := by
  unfold accepts
  induction path generalizing i with
  | nil =>
    cases f : rows[i]? <;> simp [follows,f] at run
    obtain ⟨b,rfl⟩ := Array.getElem?_eq_some_iff.mp f
    have row := Required.allLt_true ok i b (Nat.zero_le _)
    by_cases hit : goal = target <;> simp [run.1,run.2,hit] at row ⊢ <;> simp [row]
  | cons a xs ih =>
    obtain ⟨name,j⟩ := a
    rw [follows] at run
    split at run <;> try contradiction
    split at run <;> try contradiction
    rename_i b v
    obtain ⟨eq,tail⟩ := Bool.and_eq_true_iff.mp run
    have row := Required.allLt_true ok i b (Nat.zero_le _)
    rw [← eq_of_beq eq]
    by_cases hit : rows[i].site = target
    · simp [hit] at row
      have stay (ys : List Required.Pick) : ys.foldl e.answer 1 = 1 := by
        induction ys with
        | nil => rfl
        | cons _ _ ih => exact ih
      simp only [row,stay,beq_self_eq_true,true_iff]
      exact .inr ⟨_,List.mem_cons_self _ _,hit⟩
    have ne : rows[i].children.isEmpty = false := by
      apply Bool.eq_false_iff.mpr; intro h; have := Array.isEmpty_iff_size_eq_zero.mp h; omega
    simp only [beq_eq_false_iff_ne.mpr hit,ne,Bool.false_eq_true,↓reduceIte] at row
    rw [List.foldl_cons,eq_of_beq (Required.allLt_true row j v (Nat.zero_le _)),ih tail]
    simp [hit]

theorem vm_exact {e : Entry} {p rows post c ks i s target goal path}
    (ok : e.valid rows target = true) (m : Matches p rows post (c,ks,i) s)
    (run : Plays p goal c ks s path) :
    e.accepts i path = true ↔ goal = target ∨ ∃ a ∈ path, a.1 = target :=
  exact ok (projects m run)

/-- Intern equal suffixes once per target across all history roots.
Keep a redundant test if dropping it would consume a later occurrence. -/
private def build (rows : Rows) (back : Required.Parents) (target : String) : Entry := Id.run do
  let mut pending := rows.map (·.children.size)
  let mut todo := (List.range rows.size).filter fun i => pending[i]! == 0
  let mut ids := Array.mkArray rows.size 0
  let mut tests : Array (String × Array Nat) := #[]
  let mut index : Std.HashMap (String × Array Nat) Nat := {}
  while !todo.isEmpty do
    let i :: rest := todo | break
    todo := rest
    let r := rows[i]!
    if r.site == target then ids := ids.set! i 1
    else if !r.children.isEmpty then
      let arms := r.children.map fun j => ids[j]!
      let first := arms[0]!
      if arms.all (· == first) && (first < 2 || tests[first-2]!.1 != r.site) then
        ids := ids.set! i first
      else
        let key := (r.site,arms)
        let node := index.getD key (tests.size+2)
        if node == tests.size+2 then
          tests := tests.push key
          index := index.insert key node
        ids := ids.set! i node
    for (parent,_) in back[i]! do
      pending := pending.modify parent (· - 1)
      if pending[parent]! == 0 then todo := parent :: todo
  return ⟨tests,ids⟩

def derive (rows : Rows) (back : Required.Parents) (target : String) : Except String Entry := do
  let e := build rows back target
  unless e.valid rows target do throw s!"Invalid first-entry predicate for {target}"
  return e

end Entry
end KeyGuides.SkipCauses
