import KeyGuides.Commit

namespace KeyGuides.StepPlan
open Reduction Guidance

/-- A surviving answer has a concrete continuation at this occurrence.
Neither the entry nor a different visit to this menu can supply it. -/
def survivors (kids : Array Nat) (rank : Nat → Nat) :=
  (List.range kids.size).filter fun j => 0 < rank kids[j]!

theorem survives {p rows post c ks i s goal rank line k n}
    (m : Matches p rows post (c,ks,i) s)
    (fetch : p.program.fetch c = some ⟨line,.menu k n⟩)
    (ok : certified rows (Commit.target rows goal) rank = true)
    (b : i < rows.size) {j} (v : j < rows[i].children.size)
    (child : rows[i].children[j] < rows.size) :
    j ∈ survivors rows[i].children rank ↔ ∃ path, Plays p goal (next c) ks (s.write k j) path := by
  obtain ⟨_,_,all⟩ := Commit.compare_siblings m fetch
  rw [← Commit.future_vm_iff (all j v) child ok]
  simp [survivors,v,getElem!_pos]

def forced (live : List Nat) (j : Nat) := live.contains j && live.all (· == j)
def sample (live : List Nat) (j : Nat) := live.contains j && live.any (· != j)

theorem must_pick_at_row (live : List Nat) (j : Nat) :
    forced live j = true ↔ j ∈ live ∧ ∀ k ∈ live, k = j := by
  simp [forced,List.all_eq_true]

theorem sample_pick (live : List Nat) (j : Nat) :
    sample live j = true ↔ j ∈ live ∧ ∃ k ∈ live, k ≠ j := by
  simp [sample,List.any_eq_true]

/-- Equivalence concerns the certified outcome dimensions only. It does
not imply identical future menus, event triggers or a shared input tape. -/
theorem interchangeable_at_row {p rows post c ks i s line slot n}
    (m : Matches p rows post (c,ks,i) s)
    (fetch : p.program.fetch c = some ⟨line,.menu slot n⟩)
    (b : i < rows.size) {j k} (a : j < rows[i].children.size) (d : k < rows[i].children.size)
    (left : rows[i].children[j] < rows.size) (right : rows[i].children[k] < rows.size)
    (goals : List String) (ranks : String → Nat → Nat)
    (ok : ∀ goal ∈ goals, certified rows (Commit.target rows goal) (ranks goal) = true) :
    (∀ goal ∈ goals, j ∈ survivors rows[i].children (ranks goal) ↔
      k ∈ survivors rows[i].children (ranks goal)) ↔
    ∀ goal ∈ goals, (∃ path, Plays p goal (next c) ks (s.write slot j) path) ↔
      ∃ path, Plays p goal (next c) ks (s.write slot k) path := by
  exact forall_congr' fun g => forall_congr' fun h =>
    iff_congr (survives m fetch (ok g h) b a left) (survives m fetch (ok g h) b d right)

def descending (rows : Rows) (rank : Nat → Nat) (i j : Nat) : Bool :=
  if b : i < rows.size then
    if v : j < rows[i].children.size then
      let child := rows[i].children[j]
      child < rows.size && 0 < rank child && rank child < rank i
    else false
  else false

def policy (rows : Rows) (rank : Nat → Nat) (i : Nat) :=
  (rows[i]!.children.findIdx? fun child => rank child + 1 == rank i).getD 0

def checked (rows : Rows) (rank nextPick : Nat → Nat) :=
  Required.allLt rows.size fun i b =>
    rank i == 0 || (rows[i]'b).children.isEmpty || descending rows rank i (nextPick i)

inductive Recommended (rows : Rows) (nextPick : Nat → Nat) : Nat → List Required.Pick → Prop where
  | stop {i} (b : i < rows.size) (leaf : rows[i].children.isEmpty) : Recommended rows nextPick i []
  | pick {i tail} (b : i < rows.size) (v : nextPick i < rows[i].children.size)
      (rest : Recommended rows nextPick rows[i].children[nextPick i] tail) :
      Recommended rows nextPick i ((rows[i].site,nextPick i)::tail)

/-- Every positive row, including a deviation from the root witness,
has a terminating VM play following exactly the exported policy. -/
theorem suffix_plan {p rows post c ks i s goal rank nextPick}
    (m : Matches p rows post (c,ks,i) s)
    (ok : certified rows (Commit.target rows goal) rank = true)
    (guide : checked rows rank nextPick = true)
    (b : i < rows.size) (pos : 0 < rank i) :
    ∃ path, Recommended rows nextPick i path ∧ Plays p goal c ks s path := by
  suffices ∃ path, Recommended rows nextPick i path ∧ follows rows goal i path = true by
    obtain ⟨path,steps,run⟩ := this
    exact ⟨path,steps,realizes m run⟩
  clear m
  generalize eq : rank i = n
  induction n using Nat.strongRecOn generalizing i with
  | ind n ih =>
    by_cases leaf : rows[i].children.isEmpty = true
    · have hit := Required.allLt_true ok i b (Nat.zero_le _)
      simp [leaf,pos,Commit.target,b] at hit
      exact ⟨[],.stop b leaf,by simp [follows,b,leaf,hit]⟩
    have h := Required.allLt_true guide i b (Nat.zero_le _)
    simp [leaf,Nat.ne_of_gt pos,descending,b] at h
    split at h <;> try contradiction
    rename_i valid
    simp only [Bool.and_eq_true,decide_eq_true_eq] at h
    obtain ⟨tail,steps,run⟩ := ih _ (eq ▸ h.2) h.1.1 h.1.2 rfl
    exact ⟨_,.pick b valid steps,by simp [follows,b,valid,run]⟩

end KeyGuides.StepPlan
