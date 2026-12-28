import KeyGuides.Unlock

namespace KeyGuides.Kanon.Closure
open Reduction Persistence Unlock Unlock.MultiRun

abbrev Title := Bool × Bool
def index (h : Title) := h.1.toNat + 2 * h.2.toNat
def update (h : Title) (e : String) : Title :=
  (h.1 || e == nayuki.exit, h.2 || e == mai.exit)

def AtTitle (s : Store) (h : Title) :=
  s.read nayuki.register = (h.1.toNat : Int) ∧ s.read mai.register = (h.2.toNat : Int)

private theorem bits (h : Title) :
    nayuki.value (index h) = h.1.toNat ∧ mai.value (index h) = h.2.toNat := by
  rcases h with ⟨_|_,_|_⟩ <;> decide

private theorem projected {s h} (atH : AtTitle s h) : restart s = initial (index h) := by
  simp only [restart,initial,atH.1,atH.2,(bits h).1,(bits h).2]

def coordinates (rows : Array Row) :=
  let has := fun (loc : Loc) (op : Op Loc) =>
    rows.any fun r => r.loc == loc && r.op == op
  has ⟨"seen401",340340⟩ (.set nayuki.register (.lit 1)) &&
  has ⟨"seen166",86952⟩ (.test (.bin .ne (.read nayuki.register) (.lit 1)) ⟨"seen166",86984⟩) &&
  has ⟨"seen288",385812⟩ (.set mai.register (.lit 1)) &&
  has ⟨"seen248",105726⟩ (.test (.bin .ne (.read mai.register) (.lit 1)) ⟨"seen248",105758⟩)

def titles : List Title := [(false,false),(true,false),(false,true),(true,true)]

private theorem listed (h : Title) : h ∈ titles := by
  rcases h with ⟨_|_,_|_⟩ <;> decide

def root (g : Graph) (h : Title) := g.roots[index h]!
def start (g : Graph) := Cursor.mk g.roots[0]!.entry 0

def entries (p : Compiled) (g : Graph) :=
  g.roots.size == titles.length && (initialPoints g).all (·.pc == start g) && titles.all fun h =>
    let r := root g h
    let s := initial (index h)
    r.entry == (start g).scene && r.history == index h &&
      checkAdmission p g false (index h) ⟨none,[],s⟩ (state (start g) [] s)

def paths (g : Graph) (e : String) (d : Array Nat) :=
  Guidance.certified g.rows (Commit.target g.rows e) (Required.bits d) &&
    titles.all fun h =>
      let i := (root g h).row
      i < g.rows.size && (0 < Required.bits d i) == available h.2 e

def rules (e : String) :=
  (clearSlots false).all fun k => [0,1].all fun old => clearRule false ⟨e,false⟩ k old

def verify (p : Compiled) (g : Graph) (rows : Array Row) (exits : Array String) :
    Except String Unit := do
  unless coordinates rows && entries p g && Terminals.exact exits endings.toArray do
    throw "Invalid Kanon clear coordinates, titles or exits"
  let back := Required.parents g.rows
  for e in endings do
    let d ← Guidance.distances g.rows back (Commit.target g.rows e)
    unless paths g e d && rules e do throw s!"Invalid Kanon closure at {e}"

/-- Dispatch supplies validate for the same four roots. The distance labels
supply positive paths. The terminal postcondition excludes every other exit. -/
structure Certified (p : Compiled) (g : Graph) : Prop where
  starts : entries p g = true
  dispatch : ∀ h, ∃ metrics deny, validate p metrics g.scores g.rows
    (root g h).entry (root g h).row (root g h).history deny = true
  ranks : ∀ e ∈ endings, ∃ d, paths g e d = true
  clears : ∀ e ∈ endings, rules e = true

variable {p : Compiled} {g : Graph}

private theorem entry (ok : Certified p g) (h : Title) :
    (root g h).entry = (start g).scene ∧ (root g h).history = index h ∧
    checkAdmission p g false (index h) ⟨none,[],initial (index h)⟩
      (state (start g) [] (initial (index h))) = true := by
  have a := List.all_eq_true.mp (Bool.and_eq_true_iff.mp ok.starts).2 h (listed h)
  simpa [and_assoc] using a

private theorem matching (ok : Certified p g) (h : Title) :
    ∃ metrics deny, Matches p g.rows
      (Guard.protect deny (scorePost g.rows g.scores (atExit g.rows metrics (completion (index h)))))
      (start g,[],(root g h).row) (initial (index h)) := by
  obtain ⟨metrics,deny,v⟩ := ok.dispatch h
  rw [(entry ok h).1,(entry ok h).2.1] at v
  exact ⟨metrics,deny,check_sound (Bool.and_eq_true_iff.mp v).2⟩

private theorem result (ok : Certified p g) {h : Title} {c t line}
    (run : Reachable p.program (state (start g) [] (initial (index h))) (state c [] t))
    (exit : p.program.fetch c = some ⟨line,.returnmenu⟩) :
    available h.2 (site p c line) = true ∧ AtTitle t (update h (site p c line)) := by
  obtain ⟨metrics,deny,m⟩ := matching ok h
  let post := Guard.protect deny (scorePost g.rows g.scores (atExit g.rows metrics (completion (index h))))
  have live {u} (r : Reachable p.program (state (start g) [] (initial (index h))) u) :
      Guard.Live p g.rows post u := by
    induction r with
    | refl => exact .inr ⟨_,_,_,_,rfl,m⟩
    | step _ move ih => exact Guard.closed move ih
  rcases live run with idle | ⟨d,ks,s,i,eq,matchD⟩
  · contradiction
  simp [state] at eq
  obtain ⟨rfl,rfl,rfl⟩ := eq
  cases matchD with
  | advance step => simp [transition,state,exit,execute,guard] at step
  | menu f => simp [exit] at f
  | exit f _ b name leaf sat =>
    simp [exit] at f
    subst_vars
    simp only [post,Guard.protect] at sat
    split at sat
    · contradiction
    cases sc : g.scores[i]? with
    | none => simp [scorePost,b,sc,Formula.eval] at sat
    | some n =>
      have base := ((scorePost_spec b sc _ _).mp sat).1
      have fin := ((atExit_spec b leaf _ _ _).mp base).2
      simp only [name,completion,(bits h).1,(bits h).2] at fin
      have flag : (h.2.toNat == 1) = h.2 := by cases h.2 <;> rfl
      rw [flag] at fin
      split at fin
      · rename_i a
        refine ⟨a,?_⟩
        simp [Formula.eval,Formula.combine,Reduction.flag,Expr.eval,truth] at fin
        have bit (x y : Bool) : ((x || y).toNat : Int) = ↑(if y then 1 else x.toNat) := by
          cases y <;> simp
        simpa [AtTitle,update,bit] using fin
      · contradiction

private theorem finishPlay {e c ks s path} (play : Plays p e c ks s path) {u}
    (before : Reachable p.program u (state c ks s)) :
    ∃ d t line, Reachable p.program u (state d [] t) ∧
      p.program.fetch d = some ⟨line,.returnmenu⟩ ∧ site p d line = e := by
  induction play with
  | done f hit => exact ⟨_,_,_,before,f,hit⟩
  | advance move _ ih => exact ih (.step before move)
  | @choose _ _ _ _ _ _ j _ f valid _ ih =>
    exact ih (.step (a := .choose j) before (by simp [transition,state,f,execute,guard,valid,next]))

theorem episode_iff (ok : Certified p g) (h : Title) (e : String) :
    (∃ path, Plays p e (start g) [] (initial (index h)) path) ↔ available h.2 e = true := by
  constructor
  · rintro ⟨path,play⟩
    obtain ⟨_,_,_,r,f,rfl⟩ := finishPlay play .refl
    exact (result ok (h := h) r f).1
  · intro a
    obtain ⟨_,_,m⟩ := matching ok h
    obtain ⟨d,v⟩ := ok.ranks e (by simpa using (Bool.and_eq_true_iff.mp a).1)
    obtain ⟨cert,all⟩ := Bool.and_eq_true_iff.mp v
    have b := List.all_eq_true.mp all h (listed h)
    simp [a] at b
    exact (Commit.future_vm_iff m b.1 cert).mp b.2

def valid : Title → List String → Bool
  | _, [] => true
  | h, e::es => available h.2 e && valid (update h e) es

theorem valid_append (h : Title) (xs ys : List String) :
    valid h (xs ++ ys) = (valid h xs && valid (xs.foldl update h) ys) := by
  induction xs generalizing h with
  | nil => simp [valid]
  | cons e es ih => simp [valid,ih,Bool.and_assoc]

def freshTitle : Title := (false,false)
def history (es : List MultiRun.Episode) := es.reverse.map (·.exit)

def Consistent (s : Store) (es : List MultiRun.Episode) :=
  valid freshTitle (history es) = true ∧ AtTitle s ((history es).foldl update freshTitle)

theorem sound (ok : Certified p g) {xs s} (trace : Admitted p g false xs s) :
    let j := ({} : Journal MultiRun.Episode).run xs
    Consistent s.live j.live ∧ Consistent s.disk j.disk := by
  induction trace with
  | fresh => exact ⟨⟨rfl,rfl,rfl⟩,⟨rfl,rfl,rfl⟩⟩
  | @finish xs s pc c line t heard _ _ rootMem run exit _ _ ih =>
    have points := (Bool.and_eq_true_iff.mp (Bool.and_eq_true_iff.mp ok.starts).1).2
    have pcEq := List.all_eq_true.mp points _ rootMem
    change (pc == start g) = true at pcEq
    rw [eq_of_beq pcEq,reset,if_neg (by decide : ¬ false = true),projected ih.1.2] at run
    obtain ⟨a,b⟩ := result ok run exit
    simp only [Journal.run,List.foldl_append,List.foldl_cons,List.foldl_nil,Journal.step]
    refine ⟨⟨?_,?_⟩,ih.2⟩
    · rw [history,List.reverse_cons,List.map_append,valid_append]
      exact Bool.and_eq_true_iff.mpr ⟨ih.1.1,Bool.and_eq_true_iff.mpr ⟨a,rfl⟩⟩
    · simpa only [history,List.reverse_cons,List.map_append,List.map_cons,List.map_nil,
        List.foldl_append,List.foldl_cons,List.foldl_nil] using b
  | flush _ ih => simp only [Journal.run,List.foldl_append]; exact ⟨ih.1,ih.1⟩
  | crash _ ih => simp only [Journal.run,List.foldl_append]; exact ⟨ih.2,ih.2⟩
  | reload _ _ ih | query _ ih => simp only [Journal.run,List.foldl_append]; exact ih

private theorem enter (ok : Certified p g) {s h} (a : AtTitle s h) :
    admission p g false ⟨none,[],s⟩ (state (start g) [] (reset false s)) ∧
    Point.mk (start g) [] [] ∈ initialPoints g := by
  have v := (entry ok h).2.2
  have same : restart (initial (index h)) = initial (index h) := by
    simp [restart,initial,Store.read_write,nayuki,mai]
  cases f : g.roots[index h]? with
  | none => simp [checkAdmission,f] at v
  | some r =>
    have eq : root g h = r := by simp [root,getElem!_def,f]
    have id := (entry ok h).1
    rw [eq] at id
    constructor
    · refine ⟨index h,?_⟩
      simpa [checkAdmission,kanonStart,reset,projected a,same] using v
    · exact List.mem_map.mpr ⟨r,Array.mem_toList.mpr (Array.mem_of_getElem? f),
        by rw [id]; rfl⟩

def actions (es : List String) : List (Persistence.Action MultiRun.Episode) :=
  es.map fun e => .finish ⟨e,false⟩

private theorem complete (ok : Certified p g) {xs s h} (trace : Admitted p g false xs s)
    (a : AtTitle s.live h) {es} (v : valid h es = true) :
    ∃ t, Admitted p g false (xs ++ actions es) t ∧ AtTitle t.live (es.foldl update h) := by
  induction es generalizing xs s h with
  | nil => exact ⟨s,by simpa [actions],a⟩
  | cons e es ih =>
    obtain ⟨allow,rest⟩ := Bool.and_eq_true_iff.mp v
    obtain ⟨_,play⟩ := (episode_iff ok h e).mpr allow
    obtain ⟨c,t,line,r,f,rfl⟩ := finishPlay play .refl
    have after := (result ok (h := h) r f).2
    obtain ⟨adm,mem⟩ := enter ok a
    rw [← projected a] at r
    have rule := ok.clears _ (by simpa using (Bool.and_eq_true_iff.mp allow).1)
    have step := Admitted.finish (heard := false) trace adm mem r f (by rfl)
      (fun k hk => List.all_eq_true.mp (List.all_eq_true.mp rule k hk))
    simpa [actions] using ih step after rest

private theorem unique {s h k} (a : AtTitle s h) (b : AtTitle s k) : h = k := by
  have x := a.1.symm.trans b.1
  have y := a.2.symm.trans b.2
  rcases h with ⟨_|_,_|_⟩ <;> rcases k with ⟨_|_,_|_⟩ <;> simp_all

private theorem extend (j : Journal MultiRun.Episode) (es : List String) :
    history (j.run (actions es)).live = history j.live ++ es := by
  induction es generalizing j with
  | nil => simp [Journal.run,actions]
  | cons e es ih =>
    change history ((j.step (.finish ⟨e,false⟩)).run (actions es)).live = _
    rw [ih]
    simp [history,Journal.step]

/-- Any admitted prefix, even after a restart. The additional episodes
use ideal persistence (no rollback between finishes). -/
theorem sequence_iff (ok : Certified p g) {xs s h} (trace : Admitted p g false xs s)
    (a : AtTitle s.live h) (es : List String) :
    (∃ t, Admitted p g false (xs ++ actions es) t) ↔ valid h es = true := by
  constructor
  · rintro ⟨t,run⟩
    have v := (sound ok run).1.1
    simp only [Journal.run,List.foldl_append] at v
    change valid freshTitle (history ((({} : Journal MultiRun.Episode).run xs).run (actions es)).live) = true at v
    rw [extend,valid_append] at v
    rw [unique a (sound ok trace).1.2]
    exact (Bool.and_eq_true_iff.mp v).2
  · intro v
    obtain ⟨t,r,_⟩ := complete ok trace a v
    exact ⟨t,r⟩

theorem titles_iff (ok : Certified p g) (x y : Int) :
    (∃ xs s, Admitted p g false xs s ∧ s.live.read nayuki.register = x ∧
      s.live.read mai.register = y) ↔ ∃ h ∈ titles, x = (h.1.toNat : Int) ∧ y = (h.2.toNat : Int) := by
  constructor
  · rintro ⟨xs,s,r,rfl,rfl⟩
    exact ⟨_,listed _,(sound ok r).1.2⟩
  · rintro ⟨h,_,rfl,rfl⟩
    let es := (if h.1 then [nayuki.exit] else []) ++ (if h.2 then [mai.exit] else [])
    have facts : valid freshTitle es = true ∧ es.foldl update freshTitle = h := by
      rcases h with ⟨_|_,_|_⟩ <;> decide
    obtain ⟨t,r,b⟩ := complete ok .fresh (h := freshTitle) ⟨rfl,rfl⟩ facts.1
    rw [facts.2] at b
    exact ⟨_,t,r,b⟩

/-- Targets are a set represented by a duplicate-free list. Move Mai to
the front when needed, inserting a new episode only if absent. -/
def plan (h : Title) (goals : List String) :=
  if !h.2 && goals.contains sayuri then mai.exit :: goals.erase mai.exit else goals

def minimum (h : Title) (goals : List String) :=
  goals.length + ((!h.2 && goals.contains sayuri && !goals.contains mai.exit).toNat)

private theorem free {h : Title} {es : List String} (known : es ⊆ endings)
    (ready : h.2 = true ∨ sayuri ∉ es) : valid h es = true := by
  induction es generalizing h with
  | nil => rfl
  | cons e es ih =>
    have mem := known (List.mem_cons_self ..)
    refine Bool.and_eq_true_iff.mpr ⟨?_,ih (fun _ m => known (List.mem_cons_of_mem _ m)) ?_⟩
    · rcases ready with a | b
      · simp [available,mem,a]
      · have ne : e ≠ sayuri := fun eq => b (eq ▸ List.mem_cons_self ..)
        simp [available,mem,ne]
    · exact ready.imp (fun a => by simp [update,a]) (fun b m => b (List.mem_cons_of_mem _ m))

private theorem requiresMai {h : Title} {es : List String}
    (v : valid h es = true) (locked : h.2 = false) (want : sayuri ∈ es) : mai.exit ∈ es := by
  induction es generalizing h with
  | nil => contradiction
  | cons e es ih =>
    obtain ⟨a,b⟩ := Bool.and_eq_true_iff.mp v
    rcases List.mem_cons.mp want with rfl | later
    · simp [available,locked] at a
    by_cases eq : e = mai.exit
    · simp [eq]
    exact List.mem_cons_of_mem _ (ih b (by simp [update,locked,eq]) later)

private theorem count {goals es : List String} (nd : goals.Nodup) (sub : goals ⊆ es) :
    goals.length ≤ es.length := by
  induction goals generalizing es with
  | nil => simp
  | cons e goals ih =>
    obtain ⟨absent,tail⟩ := List.nodup_cons.mp nd
    have hit : e ∈ es := sub (List.mem_cons_self ..)
    have bound := ih (es := es.erase e) tail (by
      intro x m
      have ne : x ≠ e := fun eq => absent (eq ▸ m)
      exact (List.mem_erase_of_ne ne).mpr (sub (List.mem_cons_of_mem _ m)))
    have pos := List.length_pos_of_mem hit
    rw [List.length_erase_of_mem hit] at bound
    simp only [List.length_cons]
    omega

def Optimal (p : Compiled) (g : Graph) (xs : List (Persistence.Action MultiRun.Episode))
    (goals witness : List String) (n : Nat) :=
  goals ⊆ witness ∧ witness.length = n ∧ (∃ t, Admitted p g false (xs ++ actions witness) t) ∧
    ∀ es, goals ⊆ es → (∃ t, Admitted p g false (xs ++ actions es) t) → n ≤ es.length

theorem minimum_exact (ok : Certified p g) {xs s h} (trace : Admitted p g false xs s)
    (a : AtTitle s.live h) {goals : List String} (nd : goals.Nodup) (known : goals ⊆ endings) :
    Optimal p g xs goals (plan h goals) (minimum h goals) := by
  unfold Optimal plan minimum
  split
  · rename_i need
    simp only [need,Bool.true_and]
    simp at need
    refine ⟨?_,?_,(sequence_iff ok trace a _).mpr ?_,?_⟩
    · intro x m
      by_cases eq : x = mai.exit
      · simp [eq]
      exact List.mem_cons_of_mem _ ((List.mem_erase_of_ne eq).mpr m)
    · by_cases hit : mai.exit ∈ goals
      · have pos := List.length_pos_of_mem hit
        simp [hit,List.length_erase_of_mem hit]
        omega
      · simp [hit,List.erase_of_not_mem hit]
    · refine Bool.and_eq_true_iff.mpr ⟨?_,free (fun _ m => known (List.mem_of_mem_erase m))
        (.inl (by simp [update]))⟩
      cases h.2 <;> decide
    · intro es sub run
      by_cases hit : mai.exit ∈ goals
      · simpa [hit] using count nd sub
      have clear := requiresMai ((sequence_iff ok trace a es).mp run) need.1 (sub need.2)
      have bound := count (List.nodup_cons.mpr ⟨hit,nd⟩) (es := es)
        (fun _ m => (List.mem_cons.mp m).elim (fun eq => eq.symm ▸ clear) (fun x => sub x))
      simpa [hit] using bound
  · rename_i no
    simp only [Bool.not_eq_true] at no
    rw [no,Bool.false_and]
    refine ⟨fun _ m => m,rfl,(sequence_iff ok trace a _).mpr (free known ?_),
      fun _ sub _ => count nd sub⟩
    by_cases b : h.2 = true
    · exact .inl b
    · exact .inr (by simpa [b] using no)

theorem all_exact (ok : Certified p g) {xs s h} (trace : Admitted p g false xs s)
    (a : AtTitle s.live h) : Optimal p g xs endings (plan h endings) 11 := by
  have eq : minimum h endings = 11 := by cases h with | mk x y => cases y <;> rfl
  rw [← eq]
  exact minimum_exact ok trace a (by decide) (fun _ m => m)

theorem single_exact (ok : Certified p g) {xs s h} (trace : Admitted p g false xs s)
    (a : AtTitle s.live h) {e : String} (mem : e ∈ endings) :
    Optimal p g xs [e] (plan h [e]) (if available h.2 e then 1 else 2) := by
  have eq : minimum h [e] = (if available h.2 e then 1 else 2) := by
    by_cases hit : e = sayuri
    · subst e
      unfold minimum
      cases h.2 <;> rfl
    · simp [minimum,available,mem,hit,Ne.symm hit]
  rw [← eq]
  exact minimum_exact ok trace a (by simp) (by simpa)

end KeyGuides.Kanon.Closure
