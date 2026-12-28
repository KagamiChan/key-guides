import KeyGuides.AirFrame

namespace KeyGuides.AirCompletion
open Reduction Persistence Unlock Unlock.MultiRun AirFrame

abbrev kano := "seen501+483426"
abbrev minagi := "seen610+295948"
abbrev summer := "seen703+119682"

abbrev Mask := List String
def goals := Air.clears.map Prod.snd
def masks : List Mask :=
  [[],[misuzu],[kano],[minagi],[misuzu,kano],[misuzu,minagi],[kano,minagi],
   [misuzu,kano,minagi],[misuzu,kano,minagi,summer],goals]

def bit (v : Mask) (k : Slot) : Int :=
  (v.any fun id => sets true k ⟨id,false⟩).toNat

def count (v : Mask) :=
  if bit v 12077 = 1 then 4 else if bit v 12076 = 1 then 3
  else if bit v 12073 = 1 ∧ bit v 12074 = 1 ∧ bit v 12075 = 1 then 2 else 1

def update (v : Mask) (id : String) := goals.filter fun x => x == id || v.contains x
def remaining (v : Mask) := (goals.filter (!v.contains ·)) ++ [sky]

def index (id : String) := if id == summer then 1 else if id == bird then 2 else if id == sky then 3 else 0
def page (i : Nat) := if i == 2 then 3 else if i ≥ 3 then 2 else i
def number (id : String) (b : Bool) := if id == bird then 3+b.toNat else if id == sky then 2 else index id

def Fits (v : Mask) (s : Store) := ∀ k ∈ clearSlots true, s.read k = bit v k

theorem counts {v s} (h : Fits v s) : airChapterCount s 0 = count v := by
  simp only [airChapterCount,airStage,count,h 12073 (by decide),h 12074 (by decide),
    h 12075 (by decide),h 12076 (by decide),h 12077 (by decide)]
  rw [if_neg (by decide : (0 : UInt32) ≠ 1)]
  repeat' first | rfl | split

theorem handoff_same {s t : Store} (eq : Same s t) (b : Bool) :
    (Air.handoff b misuzu).eval s = (Air.handoff b misuzu).eval t := by
  simp only [Air.handoff,misuzu,Air.groups,Air.savedPicks,List.map_cons,List.map_nil,
    Air.oneHot,List.foldr_cons,List.foldr_nil,flag,Formula.eval,Formula.combine,Expr.eval,
    beq_self_eq_true,if_true]
  simp only [eq 12015 (by decide),eq 12016 (by decide),eq 12017 (by decide),
    eq 12019 (by decide),eq 12021 (by decide),eq 12022 (by decide),eq 12023 (by decide),
    eq 12041 (by decide),eq 12042 (by decide),eq 12043 (by decide),eq 12061 (by decide)]

def legal (v : Mask) (i : Nat) (id : String) (w : Mask) :=
  masks.contains w && (remaining v).length ≤ (remaining w).length + 1 &&
  (id != sky || v == goals) &&
  (id != misuzu || i == 0) &&
  ((misuzu ∈ w) == (id == misuzu || misuzu ∈ v)) &&
  (clearSlots true).all fun k =>
    applyWrites k (bit v k) (expectedWrites true id) == bit w k

def allowed (i : Nat) (id : String) :=
  (masks.all fun v => page i ≥ count v || legal v i id (update v id)) &&
  (clearSlots true).all fun k => [0,1].all fun old => clearRule true ⟨id,false⟩ k old

def rootOK (p : Compiled) (g : Graph) (i : Nat) (r : Root) :=
  p.scenes[r.entry]? == some r.scene && (p.program.fetch ⟨r.entry,0⟩).isSome &&
    checked p g r (decide (3 ≤ i)) (allowed i)

def layout (p : Compiled) (g : Graph) :=
  g.roots.size == 5 && (List.range 5).all fun i =>
    g.roots[i]?.any fun r => rootOK p g i r &&
      (r.scene,r.history) == [("seen170",0),("seen700",0),("seen800",0),("seen163",0),("seen163",1)][i]!

def root (g : Graph) (i : Nat) := g.roots[i]!

theorem located {p g} (ok : layout p g = true) (i : Nat) (hi : i < 5) :
    g.roots[i]? = some (root g i) ∧ rootOK p g i (root g i) = true ∧
    ((root g i).scene,(root g i).history) =
      [("seen170",0),("seen700",0),("seen800",0),("seen163",0),("seen163",1)][i]! := by
  simp only [layout,Bool.and_eq_true,beq_iff_eq] at ok
  have h := List.all_eq_true.mp ok.2 i (List.mem_range.mpr hi)
  have bound : i < g.roots.size := by omega
  simpa [root,bound,getElem!_pos] using h

def Produced (p : Compiled) (g : Graph) (s : Store) :=
  ∃ t, Ended p (root g 0) (reset true {}) t misuzu ∧ Same s t

def post (g : Graph) : Post := fun i id => Air.handoff (g.heard.contains i) id

def dreamOK (p : Compiled) (g : Graph) :=
  check p g.rows (root g 0).entry (root g 0).row (reset true {}) (post g)

theorem produced_valid {p g s} (ok : dreamOK p g = true) (h : Produced p g s) :
    ∃ b, (Air.handoff b misuzu).eval s = true := by
  obtain ⟨t,⟨c,line,run,f,hit⟩,eq⟩ := h
  have live : Guard.Live p g.rows (post g) (state c [] t) := by
    clear f hit eq
    generalize state c [] t = u at run ⊢
    induction run with
    | refl => exact .inr ⟨_,_,_,_,rfl,check_sound ok⟩
    | step _ move ih => exact Guard.closed move ih
  rcases live with idle | ⟨d,ks,u,j,e,m⟩
  · contradiction
  simp [state] at e
  obtain ⟨rfl,rfl,rfl⟩ := e
  cases m with
  | menu fetch => simp [f] at fetch
  | advance step => simp [transition,state,f,execute,guard] at step
  | exit fetch _ _ name _ good =>
    simp [f] at fetch
    subst_vars
    refine ⟨g.heard.contains j,?_⟩
    rw [handoff_same eq]
    simpa [post,name,hit] using good

theorem preserved {s t : Store} (h : Saved (reset true s) t 0) : Same t s := by
  intro k hk
  simp only [Air.retained,Bool.and_eq_true,decide_eq_true_eq] at hk
  let i : Nat := k - 12001
  have eq : k = 12001+i := Nat.add_sub_of_le hk.1 |>.symm
  have hi : i < 69 := by unfold i; exact Nat.sub_lt_left_of_lt_add hk.1 (Nat.lt_succ_of_le hk.2)
  rw [eq,h i hi,if_neg (Nat.not_lt_zero _),reset_same s _ (by rw [← eq]; simp [Air.retained,hk])]

theorem transfer {p g s t z} (ok : layout p g = true)
    (run : Ended p (root g 0) (reset true s) t misuzu) (other : Store)
    (eq : Same z t) : ∃ u, Ended p (root g 0) (reset true other) u misuzu ∧ Same u z := by
  have law := (Bool.and_eq_true_iff.mp (located ok 0 (by decide)).2.1).2
  obtain ⟨_,save,sim,_⟩ := frame law run
  obtain ⟨u,play,loc⟩ := sim rfl _ (reset_local _ other)
  have copy := (frame law play).2.1
  refine ⟨u,play,?_⟩
  intro k hk
  rw [eq k hk]
  simp only [Air.retained,Bool.and_eq_true,decide_eq_true_eq] at hk
  let i : Nat := k - 12001
  have e : k = 12001+i := (Nat.add_sub_of_le hk.1).symm
  have hi : i < 69 := by unfold i; exact Nat.sub_lt_left_of_lt_add hk.1 (Nat.lt_succ_of_le hk.2)
  have free : keep (1+i) = false := by
    revert hi
    generalize i = j
    intro hj
    have ne (x : Nat) (hx : 12001 ≤ x) : 1+j ≠ x := by omega
    have lt : ¬ 12001 ≤ 1+j := by omega
    simp [keep,clearSlots,Air.retained,lt,ne 12073 (by decide),ne 12074 (by decide),
      ne 12075 (by decide),ne 12076 (by decide),ne 12077 (by decide),ne 12079 (by decide)]
  rw [e,copy i hi,save i hi,if_pos (show i < (if misuzu == misuzu then 69 else 0) by simpa using hi),
    loc _ free]
  simp [hi]

def target (p : Compiled) (id : String) (b : Bool) (u : State) :=
  match u.cursor,u.stack with
  | some c,[] =>
    match p.program.fetch c with
    | some ⟨line,.returnmenu⟩ => site p c line == id && (Air.handoff b id).eval u.regs
    | _ => false
  | _,_ => false

def path (g : Graph) (i : Nat) (id : String) (b : Bool) : Except String (List Required.Pick) := do
  let d ← Guidance.distances g.rows (Required.parents g.rows) fun j =>
    Commit.target g.rows id j && (id != misuzu || g.heard.contains j == b)
  return (← Guidance.witness g.rows d (root g i).row).toList

def loads (p : Compiled) (entry : Nat) :=
  (List.range 69).all fun i =>
    p.program.fetch ⟨entry,i⟩ == some ⟨32+i*18,.set (1+i) (.read (12001+i))⟩

def witness (p : Compiled) (g : Graph) (id : String) (b : Bool) : Bool :=
  let i := number id b
  let r := root g i
  match path g i id b with
  | .error _ => false
  | .ok picks =>
    if id == bird then
      loads p r.entry && Air.bird p {} g.rows r.entry r.row b.toNat && follows g.rows bird r.row picks
    else
      let start := state ⟨r.entry,0⟩ [] (reset true {})
      (Replay.search (p := p) (start := start) (target p id b) ⟨start,.refl⟩ picks 10000).isSome

private theorem finish {p goal c ks s picks} (play : Plays p goal c ks s picks) :
    ∀ start, Reachable p.program start (state c ks s) →
      ∃ d t line, Reachable p.program start (state d [] t) ∧
        p.program.fetch d = some ⟨line,.returnmenu⟩ ∧ site p d line = goal := by
  induction play with
  | done f hit => exact fun _ h => ⟨_,_,_,h,f,hit⟩
  | advance move _ ih => exact fun _ h => ih _ (.step h move)
  | @choose _ _ _ _ _ _ j _ f valid _ ih =>
    exact fun _ h => ih _ (.step h (a := .choose j) (by simp [transition,state,f,execute,guard,valid]))

/-- The same answer tape continues after the forced restore prefix. -/
theorem restored {p entry s picks} (ok : loads p entry = true)
    (play : Plays p bird ⟨entry,0⟩ [] (reset true s) picks) :
    ∃ t, Reachable p.program (state ⟨entry,0⟩ [] (reset true s)) (state ⟨entry,69⟩ [] t) ∧
      Plays p bird ⟨entry,69⟩ [] t picks ∧
      ∀ i : Nat, i < 69 → t.read (1+i) = s.read (12001+i) := by
  suffices ∀ n : Nat, n ≤ 69 → ∃ t,
      Reachable p.program (state ⟨entry,0⟩ [] (reset true s)) (state ⟨entry,n⟩ [] t) ∧
      Plays p bird ⟨entry,n⟩ [] t picks ∧
      (∀ i : Nat, i < n → t.read (1+i) = s.read (12001+i)) ∧ Same t s by
    obtain ⟨t,run,tail,h,_⟩ := this 69 (by decide)
    exact ⟨t,run,tail,h⟩
  intro n
  induction n with
  | zero => exact fun _ => ⟨_,.refl,play,by simp,reset_same s⟩
  | succ n ih =>
    intro bound
    obtain ⟨t,run,tail,h,eq⟩ := ih (by omega)
    have f := eq_of_beq (List.all_eq_true.mp ok n (List.mem_range.mpr bound))
    let u := t.write (1+n) (t.read (12001+n))
    have move : transition p.program (state ⟨entry,n⟩ [] t) .advance =
        some (state ⟨entry,n+1⟩ [] u) := by simp [transition,state,f,execute,next,u,Expr.eval]
    refine ⟨u,.step run move,?_,?_,?_⟩
    · cases tail with
      | done fetch | choose fetch => simp [f] at fetch
      | advance step rest =>
        rw [move] at step
        simp [state] at step
        obtain ⟨rfl,rfl,rfl⟩ := step
        exact rest
    · intro i hi
      simp only [u,Store.read_write,Nat.add_left_cancel_iff]
      split
      · subst i
        apply eq
        have ub : 12001+n ≤ 12069 := by omega
        simp [Air.retained,ub]
      · exact h i (by omega)
    · intro k hk
      have ne : k ≠ 1+n := by
        rintro rfl
        have lt : ¬12001 ≤ 1+n := by omega
        simp [Air.retained,lt] at hk
      simp [u,Store.read_write,ne,eq k hk]

/-- Both AIR roots replay a certified answer tape for every compatible vector. -/
theorem bird_strategy {p g b s} (ok : witness p g bird b = true)
    (valid : (Air.handoff b misuzu).eval s = true) :
    let entry := (root g (number bird b)).entry
    ∃ t picks, Reachable p.program (state ⟨entry,0⟩ [] (reset true s)) (state ⟨entry,69⟩ [] t) ∧
      Plays p bird ⟨entry,69⟩ [] t picks ∧ ∀ i : Nat, i < 69 → t.read (1+i) = s.read (12001+i) := by
  unfold witness at ok
  dsimp only at ok
  split at ok
  · contradiction
  rename_i picks _
  rw [if_pos (by rfl)] at ok
  rw [← handoff_same (reset_same s),Air.handoff_spec] at valid
  obtain ⟨cert,walk⟩ := Bool.and_eq_true_iff.mp ok
  obtain ⟨load,rootOK⟩ := Bool.and_eq_true_iff.mp cert
  have m := Air.bird_sound rootOK _ valid.2.1 (by rw [valid.2.2]; cases b <;> rfl)
  obtain ⟨t,run,tail,h⟩ := restored load (s := s) (realizes m walk)
  exact ⟨t,picks,run,tail,h⟩

theorem witness_sound {p g id b} (ok : witness p g id b = true) (s : Store)
    (valid : id = bird → (Air.handoff b misuzu).eval s = true) :
    ∃ t, Ended p (root g (number id b)) (if id == bird then reset true s else reset true {}) t id ∧
      (Air.handoff b id).eval t = true := by
  by_cases hit : id = bird
  · subst id
    obtain ⟨u,picks,load,play,_⟩ := bird_strategy ok (valid rfl)
    obtain ⟨c,t,line,run,f,eq⟩ := finish play _ load
    rw [if_pos (by rfl)]
    exact ⟨t,⟨c,line,run,f,eq⟩,rfl⟩
  · have no := mt eq_of_beq hit
    unfold witness at ok
    dsimp only at ok
    split at ok
    · contradiction
    rw [if_neg no] at ok
    obtain ⟨⟨⟨⟨_|c,ks,t⟩,run⟩,good⟩,_⟩ := Option.isSome_iff_exists.mp ok
    · contradiction
    cases ks with
    | cons => contradiction
    | nil =>
      cases f : p.program.fetch c with
      | none => simp [target,f] at good
      | some ins =>
        obtain ⟨line,op⟩ := ins
        cases op <;> simp [target,f] at good
        rw [if_neg no]
        exact ⟨t,⟨c,line,run,f,good.1⟩,good.2⟩

end KeyGuides.AirCompletion
