import KeyGuides.StepPlan

namespace KeyGuides.Recovery
open Reduction Guidance

structure Turn where
  row : Nat
  pick : Nat
  deriving DecidableEq

/-- Replay checks the physical menu before recording the pre-answer row. -/
def trace (rows : Rows) (i : Nat) : List Required.Pick → Option (List Turn)
  | [] => some []
  | (site,j)::tail =>
    if b : i < rows.size then
      if v : j < rows[i].children.size then
        if rows[i].site = site then (trace rows rows[i].children[j] tail).map (⟨i,j⟩ :: ·)
        else none
      else none
    else none

/-- An event product can supply its own live picks. For exits use the same
child ranks as the suffix policy, including non-shortest answers. -/
abbrev Live := Turn → List Nat

def exits (rows : Rows) (rank : Nat → Nat) : Live :=
  fun t => StepPlan.survivors rows[t.row]!.children rank

def lost (live : Live) (t : Turn) :=
  !(live t).isEmpty && !(live t).contains t.pick

def alternate (live : Live) (t : Turn) := (live t).find? (· != t.pick)

def resume (live : Live) (declared : Turn → Bool) (xs : List Turn) :=
  xs.reverse.find? fun t => declared t && (alternate live t).isSome

theorem first_loss {live : Live} {xs : List Turn} {t}
    (found : xs.find? (lost live) = some t) :
    (live t) ≠ [] ∧ t.pick ∉ live t ∧
    ∃ before after, xs = before ++ t :: after ∧ ∀ u ∈ before, lost live u = false := by
  obtain ⟨loss,a,b,eq,earlier⟩ := List.find?_eq_some_iff_append.mp found
  simp [lost] at loss
  exact ⟨loss.1,loss.2,a,b,eq,fun u mem => by simpa using earlier u mem⟩

/-- No later eligible save has a different answer preserving the goal.
A declaration alone is insufficient, even on the very same menu. -/
theorem resumable_save {live declared xs t j}
    (found : resume live declared xs = some t) (pick : alternate live t = some j) :
    declared t = true ∧ j ≠ t.pick ∧ j ∈ live t ∧
    ∃ before after, xs = before ++ t :: after ∧
      ∀ u ∈ after, declared u = true → alternate live u = none := by
  obtain ⟨ok,a,b,eq,last⟩ := List.find?_eq_some_iff_append.mp found
  refine ⟨(Bool.and_eq_true_iff.mp ok).1,?_,List.mem_of_find?_eq_some pick,b.reverse,a.reverse,?_,?_⟩
  · simpa using (List.find?_some (p := fun k => k != t.pick) pick)
  · simpa using congrArg List.reverse eq
  intro u mem eligible
  simpa [eligible] using last u (List.mem_reverse.mp mem)

theorem last_chance {live xs t j}
    (found : resume live (fun _ => true) xs = some t) (pick : alternate live t = some j) :
    j ≠ t.pick ∧ j ∈ live t ∧ ∃ before after, xs = before ++ t :: after ∧
      ∀ u ∈ after, alternate live u = none := by
  simpa using resumable_save found pick

/-- From a lost row every subsequent confirmed answer has no saving
sibling. This turns the first loss into the last repairable question. -/
theorem no_later {rows goal rank i picks turns}
    (ok : certified rows (Commit.target rows goal) rank = true)
    (bounds : ∀ u (h : u < rows.size) j (v : j < rows[u].children.size),
      rows[u].children[j] < rows.size)
    (dead : rank i = 0) (run : trace rows i picks = some turns) :
    ∀ t ∈ turns, exits rows rank t = [] := by
  induction picks generalizing i turns with
  | nil => simp [trace] at run; subst turns; simp
  | cons a tail ih =>
    obtain ⟨site,j⟩ := a
    rw [trace] at run
    split at run <;> try contradiction
    split at run <;> try contradiction
    rename_i b v
    split at run <;> try contradiction
    cases path : trace rows rows[i].children[j] tail <;> simp [path] at run
    have excluded (k : Nat) (opt : k < (rows[i]'b).children.size) : rank ((rows[i]'b).children[k]'opt) = 0 := by
      apply Nat.eq_zero_of_not_pos
      intro h
      have live := Commit.prefix_closed ok b opt (bounds i b k opt) h
      omega
    subst turns
    intro t mem
    rcases List.mem_cons.mp mem with rfl | later
    · simp [exits,StepPlan.survivors,getElem!_pos,b,List.filter_eq_nil_iff]
      intro k valid
      simp [getElem!_pos,valid,excluded k valid]
    · exact ih (excluded j v) path t later

theorem reload_play {p rows post c ks s line k n goal rank declared xs j} {t : Turn}
    (m : Matches p rows post (c,ks,t.row) s)
    (fetch : p.program.fetch c = some ⟨line,.menu k n⟩)
    (ok : certified rows (Commit.target rows goal) rank = true)
    (b : t.row < rows.size) (v : j < rows[t.row].children.size)
    (child : rows[t.row].children[j] < rows.size)
    (found : resume (exits rows rank) declared xs = some t)
    (pick : alternate (exits rows rank) t = some j) :
    j ≠ t.pick ∧ ∃ path, Plays p goal (next c) ks (s.write k j) path := by
  have h := resumable_save found pick
  exact ⟨h.2.1,(StepPlan.survives m fetch ok b v child).mp
    (by simpa [exits,getElem!_pos,b] using h.2.2.1)⟩

end KeyGuides.Recovery
