import Std.Data.HashSet.Lemmas
import KeyGuides.Reduction

namespace KeyGuides.Guard
open Reduction

def AtArm (p : Compiled) (id : String) (s : State) : Prop :=
  ∃ c line e pc, s.cursor = some c ∧ p.program.fetch c = some ⟨line,.test e pc⟩ ∧
    id = arm (site p c line) (e.eval s.regs != 0)

def Fires (p : Compiled) (id : String) (s : State) : Prop :=
  ∃ u, Reachable p.program s u ∧ AtArm p id u

variable {p : Compiled} {s t : State} {id : String}

variable {rows : Rows} {post : Post}

def Live (p : Compiled) (rows : Rows) (post : Post) (u : State) :=
  u.cursor = none ∨ ∃ c ks r i, u = state c ks r ∧ Matches p rows post (c,ks,i) r

private theorem automatic {c ks r d rest v a}
    (move : transition p.program (state c ks r) .advance = some (state d rest v))
    (run : transition p.program (state c ks r) a = some t) :
    t.cursor = none ∨ t = state d rest v := by
  cases a with
  | advance => exact .inr (Option.some.inj (run.symm.trans move))
  | choose => exact False.elim (transition_advance_choose_disjoint move run)

theorem closed {a : Action} (run : transition p.program s a = some t)
    (live : Live p rows post s) : Live p rows post t := by
  rcases live with idle | ⟨c,ks,r,i,rfl,m⟩
  · simp [transition,idle] at run
  cases m with
  | advance move _ next => exact (automatic move run).imp_right fun eq => ⟨_,_,_,_,eq,next⟩
  | exit fetch empty =>
    rw [state,transition_some fetch,empty] at run
    cases a <;> cases run
    exact .inl rfl
  | menu fetch b name arity pos ok all =>
    rw [state,transition_some fetch] at run
    cases a with
    | advance => contradiction
    | choose =>
      rw [execute_menu] at run
      split at run <;> cases run
      exact .inr ⟨_,_,_,_,rfl,all _ (by rwa [arity])⟩

def index (keys : List String) : Std.HashSet String :=
  keys.foldr (fun k acc => acc.insert k) ∅

private theorem indexed {keys : List String} (mem : id ∈ keys) : id ∈ index keys := by
  induction keys with
  | nil => contradiction
  | cons k ks ih => simpa only [index,List.foldr_cons,Std.HashSet.mem_insert,beq_iff_eq] using (List.mem_cons.mp mem).imp Eq.symm ih

/-- A missing label is forbidden at every observation, independently of
the witness inventory or the game's other score and completion checks. -/
def protect (forbidden : Std.HashSet String) (post : Post) : Post :=
  fun i key => if key ∈ forbidden then .lit false else post i key

theorem excluded {missing : Array String} {c ks r i}
    (m : Matches p rows (protect (index missing.toList) post) (c,ks,i) r)
    (absent : id ∈ missing) : ¬ Fires p id (state c ks r) := by
  rintro ⟨u,reach,d,line,e,pc,pos,fetch,rfl⟩
  have live : Live p rows (protect (index missing.toList) post) u := by
    clear pos fetch absent
    induction reach with
    | refl => exact .inr ⟨_,_,_,_,rfl,m⟩
    | step _ step ih => exact closed step ih
  rcases live with idle | ⟨x,stack,s,j,rfl,ok⟩
  · simp [idle] at pos
  cases Option.some.inj pos
  cases ok with
  | menu f | exit f => simp [fetch] at f
  | advance _ seen =>
    have bad : arm (site p d line) (e.eval s != 0) ∈ index missing.toList :=
      indexed (Array.mem_toList.mpr absent)
    simp only [observed,fetch,protect,if_pos bad,Formula.eval] at seen
    contradiction

def outcomes (rows : Array Row) : List String :=
  rows.toList.flatMap fun row => match row.op with
    | .test .. =>
      let name := s!"{row.loc.scene}+{row.loc.pc}"
      [arm name true, arm name false]
    | _ => []

/-- Check the exact partition, including multiplicity. Counts and disjointness
alone admit forged, duplicated or omitted unreachable outcomes. -/
def inventory (rows : Array Row) (found : List String) (missing : Array String) (count : Nat) :=
  found.length == count && decide (found ++ missing.toList).Nodup &&
    decide ((found ++ missing.toList).Perm (outcomes rows))

theorem inventory_sound {source found missing count}
    (ok : inventory source found missing count = true) :
    found.length = count ∧ (found ++ missing.toList).Nodup ∧
      ∀ key, key ∈ outcomes source ↔ key ∈ found ∨ key ∈ missing := by
  simp only [inventory,Bool.and_eq_true,beq_iff_eq,decide_eq_true_eq] at ok
  exact ⟨ok.1.1,ok.1.2,fun _ => by simp [← ok.2.mem_iff]⟩

end KeyGuides.Guard
