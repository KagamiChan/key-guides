import KeyGuides.Reduction

namespace KeyGuides
open Reduction

/-- One step spends exactly one answer. Forced transitions spend none. -/
def follows (rows : Reduction.Rows) (goal : String) (i : Nat) : List Required.Pick → Bool
  | [] => rows[i]?.any fun r => r.site == goal && r.children.isEmpty
  | (site,j) :: rest =>
    if h : i < rows.size then
      if b : j < rows[i].children.size then
        rows[i].site == site && follows rows goal rows[i].children[j] rest
      else false
    else false

/-- Each edge increases the label by at most one. Check every occurrence
of the target, even when histories or scores split it into multiple rows. -/
private def lowerBound (rows : Reduction.Rows) (goal : String) (n : Nat) (d : Nat → Nat) : Bool :=
  Required.allLt rows.size fun i h =>
    let r := rows[i]'h
    (r.site != goal || !r.children.isEmpty || n ≤ d i) &&
      r.children.all fun child => d child ≤ d i + 1

private theorem lowerBound_sound {rows goal n d i path}
    (bound : lowerBound rows goal n d = true) (ok : follows rows goal i path = true) :
    n ≤ d i + path.length := by
  have atRow (u : Nat) (h : u < rows.size) :=
    Required.allLt_true bound u h (Nat.zero_le u)
  induction path generalizing i with
  | nil =>
    by_cases h : i < rows.size
    · simp [follows,h] at ok
      have row := atRow i h
      simp [ok.1,ok.2] at row
      simpa using row.1
    · simp [follows, Array.getElem?_eq_none (Nat.le_of_not_lt h)] at ok
  | cons pick tail ih =>
    obtain ⟨site,j⟩ := pick
    rw [follows] at ok
    split at ok <;> try contradiction
    split at ok <;> try contradiction
    rename_i h b
    have rest := ih (Bool.and_eq_true_iff.mp ok).2
    have edges := (Bool.and_eq_true_iff.mp (atRow i h)).2
    have step := Array.all_eq_true.mp edges j b
    simp at step
    simp only [List.length_cons]
    omega

private def shortest (rows : Reduction.Rows) (root : Nat) (goal : String) (n : Nat) :=
  -- Unseen rows may use the candidate length. Only shorter paths matter.
  let levels := Required.levels rows.size (fun i => rows[i]!.children) #[root] n
  let d := fun i : Nat => match levels[i]?.getD 0 with | 0 => n | k+1 => k
  d root == 0 && lowerBound rows goal n d

/-- The required list must be exactly the ordered mandatory subsequence.
Each omitted pick needs a checked path to the same terminal without it. -/
def checkPlanWith (rows : Reduction.Rows) (back : Required.Parents) (root : Nat) (goal : String)
    (witness picks : Array Required.Pick) : Bool :=
  follows rows goal root witness.toList && shortest rows root goal witness.size &&
    witness.filter picks.contains == picks &&
    Required.batch rows back root goal witness picks

theorem checkPlanWith_requirements {rows back root goal witness picks}
    (ok : checkPlanWith rows back root goal witness picks = true) :
    Required.Path rows goal none root ∧ ∀ p ∈ witness,
      (picks.contains p = false ↔ Required.Avoids rows goal p root) :=
  Required.batch_sound ((Bool.and_eq_true _ _).mp ok).2

theorem checkPlan_shortest {rows back root goal witness picks}
    (ok : checkPlanWith rows back root goal witness picks = true) :
    follows rows goal root witness.toList = true ∧
    ∀ other, follows rows goal root other = true → witness.size ≤ other.length := by
  simp only [checkPlanWith, shortest, Bool.and_eq_true, beq_iff_eq] at ok
  refine ⟨ok.1.1.1, fun other pass => ?_⟩
  have result := lowerBound_sound ok.1.1.2.2 pass
  simpa [ok.1.1.2.1] using result

/-- Certify the witness and derive its mandatory subsequence in one schedule. -/
def certifyPlanWith (rows : Reduction.Rows) (back : Required.Parents) (root : Nat)
    (goal : String) (witness : Array Required.Pick) : Option (Array Required.Pick) :=
  if follows rows goal root witness.toList && shortest rows root goal witness.size then
    Required.certify rows back root goal witness
  else none

theorem certifyPlanWith_checked {rows back root goal witness picks}
    (ok : certifyPlanWith rows back root goal witness = some picks) :
    checkPlanWith rows back root goal witness picks = true := by
  unfold certifyPlanWith at ok
  split at ok <;> try contradiction
  rename_i valid
  obtain ⟨ordered, batch⟩ := Required.certify_batch ok
  simp [checkPlanWith, valid, ordered, batch]
  exact Array.isEqv_self_beq picks

theorem certifyPlanWith_requirements {rows back root goal witness picks}
    (ok : certifyPlanWith rows back root goal witness = some picks) :
    Required.Path rows goal none root ∧ ∀ p ∈ witness,
      (picks.contains p = false ↔ Required.Avoids rows goal p root) :=
  checkPlanWith_requirements (certifyPlanWith_checked ok)

theorem certifyPlanWith_shortest {rows back root goal witness picks}
    (ok : certifyPlanWith rows back root goal witness = some picks) :
    follows rows goal root witness.toList = true ∧
    ∀ other, follows rows goal root other = true → witness.size ≤ other.length :=
  checkPlan_shortest (certifyPlanWith_checked ok)

end KeyGuides

namespace KeyGuides
open Reduction

/-- The full ordered answer trace, including the physical menu at each pick. -/
inductive Plays (p : Compiled) (goal : String) :
    Cursor → List Cursor → Store → List Required.Pick → Prop where
  | done {c s line} (fetch : p.program.fetch c = some ⟨line,.returnmenu⟩)
      (hit : site p c line = goal) : Plays p goal c [] s []
  | advance {c ks s d rest t path}
      (move : transition p.program (state c ks s) .advance = some (state d rest t))
      (tail : Plays p goal d rest t path) : Plays p goal c ks s path
  | choose {c ks s line k n j path}
      (fetch : p.program.fetch c = some ⟨line,.menu k n⟩) (valid : j < n)
      (tail : Plays p goal (next c) ks (s.write k j) path) :
      Plays p goal c ks s ((site p c line,j)::path)

theorem realizes {p rows post q s goal path} (m : Matches p rows post q s)
    (ok : follows rows goal q.2.2 path = true) : Plays p goal q.1 q.2.1 s path := by
  induction m generalizing path with
  | advance move _ _ ih => exact .advance move (ih ok)
  | exit f empty b name leaf =>
    subst_vars
    cases path with
    | nil =>
      simp [follows,b,name] at ok
      exact .done f ok.1
    | cons a _ =>
      obtain ⟨x,j⟩ := a
      simp [follows,b,leaf] at ok
  | menu f b name arity pos _ _ ih =>
    cases path with
    | nil =>
      simp [follows,b,Array.isEmpty] at ok
      rw [ok.2] at arity
      simp [← arity] at pos
    | cons a _ =>
      obtain ⟨x,j⟩ := a
      simp only [follows,dif_pos b] at ok
      split at ok <;> try contradiction
      rename_i opt
      obtain ⟨eq,tail⟩ := Bool.and_eq_true_iff.mp ok
      rw [← eq_of_beq eq,name]
      exact .choose f (arity ▸ opt) (ih _ opt tail)

theorem projects {p rows post c ks i s goal path} (m : Matches p rows post (c,ks,i) s)
    (ok : Plays p goal c ks s path) : follows rows goal i path = true := by
  induction ok generalizing i with
  | done fetch hit =>
    cases m with
    | exit f _ b name leaf =>
      simp [fetch] at f
      simp [follows,b,name,← f,hit,Array.isEmpty_iff_size_eq_zero.mpr leaf]
    | menu f => simp [fetch] at f
    | advance step => simp [transition,state,fetch,execute,guard] at step
  | advance step _ ih =>
    cases m with
    | exit f | menu f => simp [transition,state,f,execute,guard] at step <;> split at step <;> simp at step
    | advance move _ later =>
      rw [step] at move
      simp [state] at move
      obtain ⟨rfl,rfl,rfl⟩ := move
      exact ih later
  | choose fetch valid _ ih =>
    cases m with
    | exit f => simp [fetch] at f
    | advance step => simp [transition,state,fetch,execute] at step
    | menu f b name arity _ _ all =>
      simp [fetch] at f
      obtain ⟨rfl,rfl,rfl⟩ := f
      have opt := arity.symm ▸ valid
      simp only [follows,dif_pos b,dif_pos opt,name,beq_self_eq_true,Bool.true_and]
      exact ih (all _ opt)

theorem vm_shortest {p rows post c ks root s goal back witness picks}
    (m : Matches p rows post (c,ks,root) s)
    (ok : checkPlanWith rows back root goal witness picks = true) :
    Plays p goal c ks s witness.toList ∧
      ∀ other, Plays p goal c ks s other → witness.size ≤ other.length :=
  ⟨realizes m (checkPlan_shortest ok).1,
    fun _ plays => (checkPlan_shortest ok).2 _ (projects m plays)⟩

private theorem avoids_iff {rows goal pick i} :
    Required.Avoids rows goal pick i ↔
      ∃ path, follows rows goal i path = true ∧ pick ∉ path := by
  constructor
  · intro path
    induction path with
    | done b hit leaf =>
      exact ⟨[],by simp [follows,b,hit,Array.isEmpty_iff_size_eq_zero.mpr leaf],by simp⟩
    | @step i j b valid other _ ih =>
      obtain ⟨tail,ok,absent⟩ := ih
      exact ⟨(rows[i].site,j)::tail,by simp [follows,b,valid,ok],
        fun h => (List.mem_cons.mp h).elim (Ne.symm other) absent⟩
  · rintro ⟨path,ok,absent⟩
    induction path generalizing i with
    | nil =>
      by_cases h : i < rows.size
      · simp [follows,h] at ok
        exact .done h ok.1 (by rw [ok.2]; rfl)
      · simp [follows,Array.getElem?_eq_none (Nat.le_of_not_lt h)] at ok
    | cons a tail ih =>
      obtain ⟨x,j⟩ := a
      rw [follows] at ok
      split at ok <;> try contradiction
      split at ok <;> try contradiction
      rename_i b valid
      obtain ⟨name,run⟩ := Bool.and_eq_true_iff.mp ok
      have other := fun h => absent (List.mem_cons.mpr (.inl h))
      have rest := fun h => absent (List.mem_cons.mpr (.inr h))
      exact .step b valid (by rw [eq_of_beq name]; exact Ne.symm other) (ih run rest)

theorem vm_requirements {p rows post c ks root s goal back witness picks}
    (m : Matches p rows post (c,ks,root) s)
    (ok : checkPlanWith rows back root goal witness picks = true) :
    ∀ pick ∈ witness, picks.contains pick = false ↔
      ∃ path, Plays p goal c ks s path ∧ pick ∉ path := by
  intro pick mem
  rw [(checkPlanWith_requirements ok).2 pick mem,avoids_iff]
  exact exists_congr fun _ => and_congr ⟨realizes m, projects m⟩ Iff.rfl

theorem certifyPlanWith_vm_shortest {p rows post c ks root s goal back witness picks}
    (m : Matches p rows post (c,ks,root) s)
    (ok : certifyPlanWith rows back root goal witness = some picks) :
    Plays p goal c ks s witness.toList ∧
      ∀ other, Plays p goal c ks s other → witness.size ≤ other.length :=
  vm_shortest m (certifyPlanWith_checked ok)

theorem certifyPlanWith_vm_requirements {p rows post c ks root s goal back witness picks}
    (m : Matches p rows post (c,ks,root) s)
    (ok : certifyPlanWith rows back root goal witness = some picks) :
    ∀ pick ∈ witness, picks.contains pick = false ↔
      ∃ path, Plays p goal c ks s path ∧ pick ∉ path :=
  vm_requirements m (certifyPlanWith_checked ok)

end KeyGuides
