import KeyGuides.StepPlan
import KeyGuides.Event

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

def change (live : Live) (declared : Turn → Bool) (xs : List Turn) :=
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
theorem last_alternate {live declared xs t j}
    (found : change live declared xs = some t) (pick : alternate live t = some j) :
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
    (found : change live (fun _ => true) xs = some t) (pick : alternate live t = some j) :
    j ≠ t.pick ∧ j ∈ live t ∧ ∃ before after, xs = before ++ t :: after ∧
      ∀ u ∈ after, alternate live u = none := by
  simpa using last_alternate found pick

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
    (found : change (exits rows rank) declared xs = some t)
    (pick : alternate (exits rows rank) t = some j) :
    j ≠ t.pick ∧ ∃ path, Plays p goal (next c) ks (s.write k j) path := by
  have h := last_alternate found pick
  exact ⟨h.2.1,(StepPlan.survives m fetch ok b v child).mp
    (by simpa [exits,getElem!_pos,b] using h.2.2.1)⟩

def reload (live : Live) (declared : Turn → Bool) (xs : List Turn) :=
  xs.reverse.find? fun t => declared t && !(live t).isEmpty

theorem resumable_save {live declared xs t} (found : reload live declared xs = some t) :
    declared t = true ∧ live t ≠ [] ∧ ∃ before after, xs = before ++ t :: after ∧
      ∀ u ∈ after, declared u = true → live u = [] := by
  obtain ⟨ok,a,b,eq,last⟩ := List.find?_eq_some_iff_append.mp found
  simp at ok
  refine ⟨ok.1,ok.2,b.reverse,a.reverse,by simpa using congrArg List.reverse eq,?_⟩
  intro u mem eligible
  simpa [eligible] using last u (List.mem_reverse.mp mem)

def replay (rows : Rows) (i : Nat) : List Required.Pick → Option Nat
  | [] => some i
  | (id,j)::xs => do
    let r ← rows[i]?
    guard (r.site == id)
    let nextRow ← r.children[j]?
    replay rows nextRow xs

/-- Candidate prefixes between the last confirmed prior and the join can
have different lengths. Observation filters the row after the suffix. -/
def resumeRows (rows : Rows) (root : Nat) (prior : List Required.Pick)
    (join : String) (gaps : List (List Required.Pick)) (picks : List Required.Pick)
    (observed : Option String) :=
  gaps.filterMap fun gap => do
    let j ← replay rows root (prior ++ gap)
    guard (rows[j]!.site == join)
    let i ← replay rows j picks
    guard (observed.all (· == rows[i]!.site))
    return i

private theorem filter_iff {rows root prior join gaps picks observed i} :
    i ∈ resumeRows rows root prior join gaps picks observed ↔
    ∃ gap ∈ gaps, ∃ j, replay rows root (prior ++ gap) = some j ∧
      rows[j]!.site = join ∧ replay rows j picks = some i ∧
      ∀ site ∈ observed, site = rows[i]!.site := by
  rw [resumeRows,List.mem_filterMap]
  apply exists_congr
  intro gap
  apply and_congr_right
  intro _
  cases a : replay rows root (prior ++ gap) with
  | none => simp
  | some j =>
    by_cases e : rows[j]!.site = join
    · cases b : replay rows j picks with
      | none => simp [guard,e,b]
      | some k =>
        by_cases eq : k = i
        · subst k; cases observed <;> simp [guard,e,b,failure] <;> split <;> simp_all [failure]
        · simp [guard,e,b,failure,eq] <;> split <;> simp_all [failure]
    · simp [guard,e,failure]

theorem replay_append (rows : Rows) (i : Nat) (a b : List Required.Pick) :
    replay rows i (a ++ b) = (replay rows i a).bind (fun j => replay rows j b) := by
  induction a generalizing i with
  | nil => rfl
  | cons pair tail ih =>
    obtain ⟨site,k⟩ := pair
    simp [replay,ih,Option.bind_assoc]

/-- A forward index needs a witness for each retained origin and closure
under every legal extension. One witness per row suffices for the exit
projection. Event joins use the full derivative as their index. -/
theorem resume_rows_iff {rows root prior join gaps picks observed i}
    (seed : [] ∈ gaps)
    (closed : ∀ gap ∈ gaps, ∀ a j, replay rows root (prior ++ gap ++ [a]) = some j →
      ∃ other ∈ gaps, replay rows root (prior ++ other) = some j) :
    i ∈ resumeRows rows root prior join gaps picks observed ↔
    ∃ gap j, replay rows root (prior ++ gap) = some j ∧
      rows[j]!.site = join ∧ replay rows j picks = some i ∧
      ∀ site ∈ observed, site = rows[i]!.site := by
  rw [filter_iff]
  constructor
  · rintro ⟨gap,_,h⟩
    exact ⟨gap,h⟩
  rintro ⟨gap,j,h,rest⟩
  suffices ∃ other ∈ gaps, replay rows root (prior ++ other) = some j by
    obtain ⟨other,inSet,ok⟩ := this
    exact ⟨other,inSet,j,ok,rest⟩
  clear rest
  rw [← List.reverse_reverse gap] at h
  generalize gap.reverse = xs at h
  induction xs generalizing j with
  | nil => exact ⟨[],seed,h⟩
  | cons a xs ih =>
    rw [List.reverse_cons,← List.append_assoc,replay_append] at h
    cases e : replay rows root (prior ++ xs.reverse) with
    | none => simp [e] at h
    | some k =>
      obtain ⟨other,mem,ok⟩ := ih k e
      apply closed other mem a
      rw [replay_append,ok,← e]
      exact h

theorem reload_suffix_sound {p rows post c ks s i goal j repeated tail}
    (m : Matches p rows post (c,ks,i) s)
    (keep : replay rows i repeated = some j)
    (repair : follows rows goal j tail = true) :
    Plays p goal c ks s (repeated ++ tail) := by
  apply realizes m
  clear m
  induction repeated generalizing i with
  | nil => simp [replay] at keep; subst j; exact repair
  | cons a rest ih =>
    obtain ⟨id,k⟩ := a
    rw [List.cons_append,follows]
    split
    · split
      · rename_i b v
        simp [replay,b,v,guard] at keep
        split at keep <;> simp_all [failure]
      · rename_i b v
        simp [replay,b,Array.getElem?_eq_none (Nat.le_of_not_lt v)] at keep
    · rename_i b
      simp [replay,Array.getElem?_eq_none (Nat.le_of_not_lt b)] at keep

/-- Replay the actual returned answers, without extending the repair to
an arbitrary exit. An exhausted answer list can still take automatic steps. -/
def toHit (p : Compiled) (g : Event.Goal) (dest : String) (s : State) (m : Event.Memory)
    (xs : List Required.Pick) : Nat → Option {link // Event.ToHit p g dest s m xs link}
  | 0 => none
  | fuel+1 => do
    match h : Event.boundary p s with
    | none =>
      match step : Observation.step p s .advance with
      | none => none
      | some (t,es) =>
        let tail ← toHit p g dest t (es.foldl (Event.update g) m) xs fuel
        return ⟨tail.val,.auto h step tail.property⟩
    | some id =>
      if hit : m.hit = true then
        match xs with
        | [] =>
          if stop : id = dest then
            if shown : Event.predict g m dest = true then
              return ⟨none,.done (stop ▸ h) hit shown⟩
            else none
          else none
        | _ => none
      else
        have fresh : m.hit = false := by simpa using hit
        if id == "seen241+415282" then
          match step : Observation.step p s .advance, entry : p.scenes.findIdx? (· == "seen163") with
          | some (t,es), some bird =>
            if exit : es = [.exit "seen241+415282"] then
              let tail ← toHit p g dest (state ⟨bird,0⟩ [] (Replay.project s.regs))
                (Monitor.linked (Event.spec g {}) m bird) xs fuel
              if once : tail.val = none then
                return ⟨_,.link fresh (exit ▸ step) entry (once ▸ tail.property)⟩
              else none
            else none
          | _,_ => none
        else
          match xs with
          | [] => none
          | (menu,j)::rest =>
            if same : id = menu then
              match step : Observation.step p s (.choose j) with
              | none => none
              | some (t,es) =>
                let tail ← toHit p g dest t (es.foldl (Event.update g) m) rest fuel
                return ⟨tail.val,.pick (same ▸ h) fresh step tail.property⟩
            else none

theorem event_reload_sound {p g dest entry initial kept suffix fuel link}
    (ok : (toHit p g dest (state ⟨entry,0⟩ [] initial) (Event.update g {} (.enter entry))
      (kept ++ suffix) fuel).map Subtype.val = some link) :
    Event.ToHit p g dest (state ⟨entry,0⟩ [] initial) (Event.update g {} (.enter entry))
      (kept ++ suffix) link := by
  cases e : toHit p g dest (state ⟨entry,0⟩ [] initial) (Event.update g {} (.enter entry))
      (kept ++ suffix) fuel with
  | none => simp [e] at ok
  | some cert => simp [e] at ok; exact ok ▸ cert.property

inductive Feasibility where
  | invalid | impossible | possible | guaranteed
  deriving DecidableEq, Repr

/-- A continuation may differ per compatible history. -/
def quantify {α : Type} (xs : List α) (ok : α → Bool) : Feasibility :=
  if xs.isEmpty then .invalid else if xs.all ok then .guaranteed
  else if xs.any ok then .possible else .impossible

theorem invalid_iff {α : Type} (xs : List α) (ok : α → Bool) :
    quantify xs ok = .invalid ↔ xs = [] := by
  cases xs <;> simp [quantify] <;> split <;> simp_all <;> split <;> simp_all

theorem quantify_iff {α : Type} (xs : List α) (ok : α → Bool) :
    (quantify xs ok = .guaranteed ↔ xs ≠ [] ∧ ∀ x ∈ xs, ok x = true) ∧
    (quantify xs ok = .possible ↔ (∃ x ∈ xs, ok x = true) ∧ ∃ x ∈ xs, ok x = false) ∧
    (quantify xs ok = .impossible ↔ xs ≠ [] ∧ ∀ x ∈ xs, ok x = false) := by
  by_cases h : xs = []
  · simp [h,quantify]
  have no : (∃ x ∈ xs, ok x = false) ↔ xs.all ok = false := by simp
  have none : (∀ x ∈ xs, ok x = false) ↔ xs.any ok = false := by simp
  have both : xs.all ok = true → xs.any ok = true := by
    obtain ⟨x,hx⟩ := List.exists_mem_of_ne_nil xs h
    exact fun a => List.any_eq_true.mpr ⟨x,hx,List.all_eq_true.mp a x hx⟩
  simp only [quantify,List.isEmpty_iff,h,if_false,no,none,← List.all_eq_true,← List.any_eq_true]
  cases a : xs.all ok <;> cases b : xs.any ok <;> simp_all

end KeyGuides.Recovery
