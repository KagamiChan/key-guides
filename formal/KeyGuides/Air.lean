import KeyGuides.Guard
import KeyGuides.Goals

namespace KeyGuides.Air
open Reduction

def clears : List (Slot × String) :=
  [(12073,"seen241+415282"), (12074,"seen501+483426"), (12075,"seen610+295948"),
   (12076,"seen703+119682"), (12077,"seen420+355798")]

/-- Chapter-local results from zeroed completion slots. -/
def completion (id : String) : Formula :=
  clears.foldr
    (fun (k,exit) rest => .fork (hash k) none (flag k (id == exit).toNat) rest) (.lit true)

def validLink (source entry : String) :=
  source == "seen241+415282" && entry == "seen163"

def heardPick : Required.Pick := ("seen190+183028",0)

-- Each triple is restored before testing the alternatives in sequence.
def savedPicks : List (String × Nat) :=
  [("seen190+102110",12015),("seen200+21408",12021),("seen230+11592",12041)]

def groups := savedPicks.map fun (_,k) => [k,k+1,k+2]

def saved (slot : Slot) (picked : Bool) := flag slot picked.toNat

theorem saved_pick_iff {s : Store} {slot picked} (ok : (saved slot picked).eval s = true) :
    s.read slot = 1 ↔ picked = true := by
  cases picked <;> simp [saved,flag,Formula.eval,Formula.combine,Expr.eval,truth] at ok ⊢ <;> simp [ok]

def oneHot (ks : List Nat) : Formula :=
  ks.foldr (fun k rest =>
    let exactGroup := ks.foldr (fun j acc =>
      Formula.fork (hash (k,j)) none (flag j (if j = k then 1 else 0)) acc) (.lit true)
    .fork (hash k) (some (.bin .eq (.read k) (.lit 1))) exactGroup rest) (.lit false)

private theorem group_spec (ks : List Nat) (k : Nat) (s : Store) :
    ((ks.foldr (fun j acc =>
      Formula.fork (hash (k,j)) none (flag j (if j = k then 1 else 0)) acc) (.lit true)).eval s = true) ↔
      ∀ j ∈ ks, s.read j = (if j = k then 1 else 0) := by
  induction ks with
  | nil => simp [Formula.eval]
  | cons j js ih =>
    simp only [List.foldr_cons,Formula.eval,Formula.combine,Bool.and_eq_true,ih]
    by_cases h : j = k <;> simp [h,flag,Formula.eval,Formula.combine,Expr.eval,truth]

theorem group_one_hot {ks : List Nat} {s : Store} (ok : (oneHot ks).eval s = true) :
    ∃ k ∈ ks, ∀ j ∈ ks, s.read j = (if j = k then 1 else 0) := by
  unfold oneHot at ok
  suffices ∀ candidates : List Nat, (candidates.foldr (fun k rest =>
      Formula.fork (hash k) (some (.bin .eq (.read k) (.lit 1)))
        (ks.foldr (fun j acc => Formula.fork (hash (k,j)) none (flag j (if j = k then 1 else 0)) acc)
          (.lit true)) rest) (.lit false)).eval s = true →
      ∃ k ∈ candidates, ∀ j ∈ ks, s.read j = (if j = k then 1 else 0) from this ks ok
  intro candidates
  induction candidates with
  | nil => simp [Formula.eval]
  | cons k tail ih =>
    simp only [List.foldr_cons,Formula.eval,Formula.combine]
    split
    · exact fun pass => ⟨k,by simp,(group_spec ks k s).mp pass⟩
    · intro pass
      obtain ⟨x,hx,all⟩ := ih pass
      exact ⟨x,by simp [hx],all⟩

/-- Every DREAM completion supplying the bird chapter must satisfy this
interface. Nothing here assumes that the title admits the player. -/
def handoff (heard : Bool) : String → Formula := fun id =>
  if id == "seen241+415282" then
    groups.foldr (fun ks rest => .fork (hash ks) none (oneHot ks) rest)
      (.fork 0 none (flag 12061 0) (flag 12019 (if heard then 1 else 0)))
  else .lit true

theorem handoff_spec (heard : Bool) (s : Store) :
    (handoff heard "seen241+415282").eval s = true ↔
    (∀ ks ∈ groups, (oneHot ks).eval s = true) ∧
    s.read 12061 = 0 ∧ s.read 12019 = (if heard then 1 else 0) := by
  cases heard <;> simp [handoff,groups,savedPicks,flag,Formula.eval,Formula.combine,Expr.eval,truth,and_assoc]

/-- Discharge both inputs symbolically, leaving every other slot arbitrary. -/
private def specialize (f : Formula) (history : Nat) :
    Formula.Certified fun s => f.eval ((s.write 12019 history).write 12061 0) :=
  let a := (Formula.rewrite 12061 (.lit 0) f).run' {}
  let b := (Formula.rewrite 12019 (.lit history) a.val).run' {}
  ⟨b.val, fun s => (b.property s).trans (a.property _)⟩

private def acceptsHistory (f : Formula) (history : Nat) : Bool :=
  (specialize f history).val == Formula.lit true

private theorem history_sound {f history} (ok : acceptsHistory f history = true)
    (s : Store) (zero : s.read 12061 = 0) (listened : s.read 12019 = history) :
    f.eval s = true := by
  have h := (specialize f history).property s
  rw [eq_of_beq ok] at h
  refine (Formula.eval_congr ?_ f).trans h.symm
  intro r
  simp only [Store.read_write]
  split
  · subst r; exact zero
  · split
    · subst r; exact listened
    · rfl

def retained (r : Slot) : Bool :=
  12001 ≤ r && r ≤ 12069

private def protectedHistory (history : Nat) : List (List Nat) → Formula → Bool
  | [], f => acceptsHistory f history
  | ks :: rest, f => ks.all fun k =>
      protectedHistory history rest ((Formula.rewrite k (.lit 1) f).run' {}).val

private theorem protected_sound {history : Nat} {choices f} (s : Store)
    (zero : s.read 12061 = 0) (listened : s.read 12019 = history)
    (ok : protectedHistory history choices f = true)
    (valid : ∀ ks ∈ choices, ∃ k ∈ ks, s.read k = 1) : f.eval s = true := by
  induction choices generalizing f with
  | nil => exact history_sound ok s zero listened
  | cons ks rest ih =>
    obtain ⟨k,mem,one⟩ := valid ks (by simp)
    let g := (Formula.rewrite k (.lit 1) f).run' {}
    have h : g.val.eval s = true := ih (List.all_eq_true.mp ok k mem) (fun xs m => valid xs (by simp [m]))
    refine (Formula.eval_congr ?_ f).trans ((g.property s).symm.trans h)
    intro r
    simp only [Store.read_write,Expr.eval]
    split
    · subst r; exact one
    · rfl

/-- Retain the two unconditional checks. Missing arms must additionally
be impossible for every DREAM alternative, with unrelated slots arbitrary. -/
def bird (p : Compiled) (missing : Std.HashSet String) (rows : Rows) (entry root history : Nat) : Bool :=
  acceptsHistory (precondition p rows unrestricted entry root).val history &&
  acceptsHistory (Formula.project retained (precondition p rows (atExit rows unrestricted completion) entry root).val) history &&
  protectedHistory history groups (precondition p rows (Guard.protect missing unrestricted) entry root).val

theorem bird_sound {p missing rows entry root history} (ok : bird p missing rows entry root history = true)
    (s : Store) (zero : s.read 12061 = 0) (listened : s.read 12019 = history) :
    Matches p rows unrestricted (⟨entry,0⟩,[],root) s :=
  (precondition p rows unrestricted entry root).property s
    (history_sound (Bool.and_eq_true_iff.mp (Bool.and_eq_true_iff.mp ok).1).1 s zero listened)

theorem bird_completion {p missing rows entry root history} (ok : bird p missing rows entry root history = true)
    (s t : Store) (zero : s.read 12061 = 0) (listened : s.read 12019 = history)
    (agree : ∀ r, t.read r = if retained r then s.read r else 0) :
    Matches p rows (atExit rows unrestricted completion) (⟨entry,0⟩,[],root) t := by
  apply (precondition p rows (atExit rows unrestricted completion) entry root).property
  rw [← Formula.project_eval retained s t agree]
  exact history_sound (Bool.and_eq_true_iff.mp (Bool.and_eq_true_iff.mp ok).1).2 s zero listened

/-- Missing arms are excluded at direct roots for every admitted history,
even before zeroing unrelated registers for chapter completion. -/
theorem bird_guard {p missing rows entry root history} (ok : bird p missing rows entry root history = true)
    (s : Store) (zero : s.read 12061 = 0) (listened : s.read 12019 = history)
    (choice : ∀ ks ∈ groups, ∃ k ∈ ks, s.read k = 1) :
    Matches p rows (Guard.protect missing unrestricted) (⟨entry,0⟩,[],root) s := by
  apply (precondition p rows (Guard.protect missing unrestricted) entry root).property
  exact protected_sound s zero listened (Bool.and_eq_true_iff.mp ok).2 choice

/-- At the DREAM save exit, discharge the full bird guard obligations for the
actual projected save. The two choice roots are distinguished by slot 12019. -/
def chain (p : Compiled) (rows : Rows) (allowed : Post) (entry off on : Nat) (heard : Array Nat) : Post :=
  let continuation := Thunk.mk fun _ =>
    let bird0 := Formula.project retained (precondition p rows allowed entry off).val
    let bird1 := Formula.project retained (precondition p rows allowed entry on).val
    Formula.fork 2 (some (.read 12019)) bird1 bird0
  fun i id => if id == "seen241+415282" then
    .fork 3 none (.fork 4 none (allowed i id) (handoff (heard.contains i) id)) continuation.get
  else allowed i id

theorem chain_sound {p rows allowed entry off on heard i} (s t : Store)
    (agree : ∀ r, t.read r = if retained r then s.read r else 0)
    (ok : (chain p rows allowed entry off on heard i "seen241+415282").eval s = true) :
    Matches p rows allowed (⟨entry,0⟩,[],if s.read 12019 != 0 then on else off) t := by
  simp only [chain, Thunk.get, beq_self_eq_true, if_true, Formula.eval, Formula.combine,
    Bool.and_eq_true, Expr.eval, Formula.project_eval retained s t agree] at ok
  split <;> rename_i h
  · exact (precondition p rows allowed entry on).property t (by simpa only [if_pos h] using ok.2)
  · exact (precondition p rows allowed entry off).property t (by simpa only [if_neg h] using ok.2)

/-- Only a continuation from a concrete DREAM exit can use this projection. -/
theorem linked_plays_iff {p rows allowed entry off on heard i s t goal path}
    (bird : p.scenes.findIdx? (· == "seen163") = some entry)
    (agree : ∀ r, t.read r = if retained r then s.read r else 0)
    (ok : (chain p rows allowed entry off on heard i "seen241+415282").eval s = true) :
    follows rows goal (if s.read 12019 != 0 then on else off) path = true ↔
      ∃ j, p.scenes.findIdx? (· == "seen163") = some j ∧ Plays p goal ⟨j,0⟩ [] t path := by
  have m := chain_sound s t agree ok
  constructor
  · exact fun h => ⟨entry,bird,realizes m h⟩
  · rintro ⟨j,found,run⟩
    rw [bird] at found
    cases found
    exact projects m run

end KeyGuides.Air
