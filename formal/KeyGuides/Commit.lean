import KeyGuides.Dispatch
import KeyGuides.Goals

/-! Classify a loss relative to each occurrence of a menu before combining
histories. Chapter exits are leaves even when a later chapter can be started. -/
namespace KeyGuides.Guidance
open Lean Reduction

inductive Reaches (rows : Rows) (goal : Nat → Bool) : Nat → Prop where
  | done {i} (bound : i < rows.size) (leaf : rows[i].children.isEmpty = true)
      (hit : goal i = true) : Reaches rows goal i
  | step {i j} (bound : i < rows.size) (valid : j < rows[i].children.size)
      (next : Reaches rows goal rows[i].children[j]) : Reaches rows goal i

/-- Zero labels are closed under all answers. A positive label must lead
to a target or admit a strictly decreasing positive continuation. -/
def certified (rows : Rows) (goal : Nat → Bool) (rank : Nat → Nat) : Bool :=
  Required.allLt rows.size fun i b =>
    let row := rows[i]'b
    if row.children.isEmpty then (rank i > 0) == goal i
    else if rank i = 0 then row.children.all fun j => rank j == 0
    else row.children.any fun j => j < rows.size && 0 < rank j && rank j < rank i

theorem certified_iff {rows : Rows} {goal : Nat → Bool} {rank : Nat → Nat}
    (ok : certified rows goal rank = true) {i : Nat} (b : i < rows.size) :
    0 < rank i ↔ Reaches rows goal i := by
  have atRow (u : Nat) (h : u < rows.size) := Required.allLt_true ok u h (Nat.zero_le _)
  constructor
  · intro positive
    generalize eq : rank i = n
    induction n using Nat.strongRecOn generalizing i with
    | ind n ih =>
      have row := atRow i b
      by_cases leaf : rows[i].children.isEmpty = true
      · apply Reaches.done b leaf
        simpa [leaf,positive] using row
      simp [leaf, Nat.ne_of_gt positive, Array.any_eq_true] at row
      obtain ⟨j,valid,⟨bound,pos⟩,lt⟩ := row
      exact .step b valid (ih _ (eq ▸ lt) bound pos rfl)
  · intro reached
    clear b
    induction reached with
    | done bound leaf hit =>
      simpa [leaf,hit] using atRow _ bound
    | @step u j bound valid next ih =>
      have row := atRow _ bound
      by_cases zero : rank u = 0
      · have nonempty : rows[u].children.isEmpty = false := by
          simp [Array.isEmpty, Nat.ne_of_gt (Nat.zero_lt_of_lt valid)]
        simp [nonempty,zero,Array.all_eq_true] at row
        exact False.elim ((Nat.ne_of_gt ih) (row j valid))
      · exact Nat.pos_of_ne_zero zero

end KeyGuides.Guidance

namespace KeyGuides.Commit
open Lean Reduction Guidance

def target (rows : Rows) (goal : String) (i : Nat) :=
  rows[i]?.any (·.site == goal)

private theorem paths {rows goal i} :
    Reaches rows (target rows goal) i ↔ ∃ path, follows rows goal i path = true := by
  constructor
  · intro h
    induction h with
    | done b leaf hit =>
      simp [target,b] at hit
      exact ⟨[],by simp [follows,b,leaf,hit]⟩
    | @step i j b valid _ ih =>
      obtain ⟨path,ok⟩ := ih
      exact ⟨(rows[i].site,j)::path,by simp [follows,b,valid,ok]⟩
  · rintro ⟨path,ok⟩
    induction path generalizing i with
    | nil =>
      by_cases b : i < rows.size
      · simp [follows,b] at ok
        exact .done b (by simp [ok.2]) (by simp [target,b,ok.1])
      · simp [follows,Array.getElem?_eq_none (Nat.le_of_not_lt b)] at ok
    | cons a tail ih =>
      obtain ⟨x,j⟩ := a
      rw [follows] at ok
      split at ok <;> try contradiction
      split at ok <;> try contradiction
      rename_i b valid
      exact .step b valid (ih (Bool.and_eq_true_iff.mp ok).2)

theorem future_vm_iff {p rows post c ks i s goal rank}
    (m : Matches p rows post (c,ks,i) s) (b : i < rows.size)
    (ok : certified rows (target rows goal) rank = true) :
    0 < rank i ↔ ∃ path, Plays p goal c ks s path := by
  rw [certified_iff ok b,paths]
  exact exists_congr fun _ => ⟨realizes m,projects m⟩

/-- An excluded exit stays excluded along every suffix. -/
theorem prefix_closed {rows : Rows} {goal rank i j}
    (ok : certified rows (target rows goal) rank = true)
    (parent : i < rows.size) (pick : j < rows[i].children.size)
    (child : rows[i].children[j] < rows.size)
    (possible : 0 < rank rows[i].children[j]) : 0 < rank i :=
  (certified_iff ok parent).mpr (.step parent pick ((certified_iff ok child).mp possible))

/-- Every answer starts at the same concrete parent, including merged children. -/
theorem compare_siblings {p rows post c ks i s line k n}
    (m : Matches p rows post (c,ks,i) s)
    (fetch : p.program.fetch c = some ⟨line,.menu k n⟩) :
    ∃ b : i < rows.size, rows[i].children.size = n ∧
      ∀ j (v : j < rows[i].children.size),
        Matches p rows post (next c,ks,rows[i].children[j]) (s.write k j) := by
  cases m with
  | exit f => simp [fetch] at f
  | advance move => simp [transition,state,fetch,execute] at move
  | menu f b _ arity _ _ all =>
    simp [fetch] at f
    obtain ⟨rfl,rfl,rfl⟩ := f
    exact ⟨b,arity,all⟩

theorem auto_target_first {p rows post c ks i s}
    (m : Matches p rows post (c,ks,i) s) (b : i < rows.size)
    (leaf : rows[i].children.isEmpty = true) :
    Dispatch.Boundary p rows i (state c ks s) ∧ Plays p rows[i].site c ks s [] :=
  ⟨Dispatch.first m,realizes m (by simp [follows,b,leaf])⟩

def locks (before after group : Array String) :=
  before.any (!group.contains ·) && !after.isEmpty && after.all group.contains

theorem first_commit_iff (before after group : Array String) :
    locks before after group = true ↔
    (∃ x ∈ before, x ∉ group) ∧ after ≠ #[] ∧ ∀ x ∈ after, x ∈ group := by
  simp [locks,Array.any_eq_true,Array.all_eq_true,Array.isEmpty_iff_size_eq_zero,
    and_assoc]
  constructor
  · rintro ⟨⟨i,h,out⟩,ne,all⟩
    refine ⟨⟨_,Array.getElem_mem h,out⟩,ne,?_⟩
    intro x mem
    obtain ⟨j,v,rfl⟩ := Array.mem_iff_getElem.mp mem
    exact all j v
  · rintro ⟨⟨x,mem,out⟩,ne,all⟩
    obtain ⟨i,h,rfl⟩ := Array.mem_iff_getElem.mp mem
    exact ⟨⟨i,h,out⟩,ne,fun _ v => all _ (Array.getElem_mem v)⟩

def loss (before after : Array String) := before.filter (!after.contains ·)

theorem exclusion_sound (before after : Array String) (goal : String) :
    goal ∈ loss before after ↔ goal ∈ before ∧ goal ∉ after := by
  simp [loss]

structure Group where
  id : String
  exits : Array String
  deriving ToJson

/-- Include ancestors without using section ownership as evidence. -/
def groups (guide : Json) (exits : Array String) : Except String (Array Group) := do
  let routes ← (← guide.getObjVal? "routes").getObj?
  let endings ← (← guide.getObjVal? "endings").getObj?
  unless endings.size == exits.size do throw "Wrong ending inventory"
  let mut result := routes.fold (fun acc id _ => acc.push (Group.mk id #[])) #[]
  for goal in exits do
    let ending ← (Json.obj endings).getObjVal? goal
    let mut key := (ending.getObjVal? "route").toOption
    for _ in [:routes.size] do
      let some name := key | break
      let id ← name.getStr?
      let item ← (Json.obj routes).getObjVal? id
      result := result.map fun g => if g.id == id then {g with exits := g.exits.push goal} else g
      key := (item.getObjVal? "parent").toOption
    if key.isSome then throw "Cyclic route membership"
  if result.any (·.exits.isEmpty) then throw "Empty route"
  return result

end KeyGuides.Commit
