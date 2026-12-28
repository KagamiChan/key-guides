import KeyGuides.AirRoutes

namespace KeyGuides.AirCompletion
open Reduction Persistence Unlock Unlock.MultiRun AirFrame

variable {p : Compiled} {g : Graph} {s t u z : Store} {v : Mask} {id : String}

/-- An ordinary episode, including its actual return instruction. Walk lists exits
in chronological order and introduces no reload, override or extra admission. -/
def Leg (p : Compiled) (g : Graph) (s : Store) (id : String) (t : Store) :=
  ∃ start c line, admission p g true ⟨none,[],s⟩ (state start [] (reset true s)) ∧
    Reachable p.program (state start [] (reset true s)) (state c [] t) ∧
    p.program.fetch c = some ⟨line,.returnmenu⟩ ∧ site p c line = id

inductive Walk (p : Compiled) (g : Graph) : Store → List String → Store → Prop where
  | nil (s) : Walk p g s [] s
  | cons {s t u id ids} : Leg p g s id t → Walk p g t ids u → Walk p g s (id::ids) u

def Origin (p : Compiled) (g : Graph) (v : Mask) (s : Store) :=
  if misuzu ∈ v then Produced p g s else Same s {}

private theorem decompose (ok : layout p g = true) (leg : Leg p g s id t) :
    ∃ i < 5, page i < airChapterCount s 0 ∧ Ended p (root g i) (reset true s) t id := by
  obtain ⟨start,c,line,⟨i,entry⟩,run,f,hit⟩ := leg
  have bound : i < 5 := by
    have n := eq_of_beq (Bool.and_eq_true_iff.mp ok).1
    apply Classical.byContradiction
    intro bad
    simp [checkAdmission,Array.getElem?_eq_none (show g.roots.size ≤ i by omega)] at entry
  simp only [checkAdmission,(located ok i bound).1,Option.any_some,Bool.and_eq_true,
    beq_iff_eq,if_true,List.any_eq_true] at entry
  obtain ⟨valid,j,hj,pick⟩ := entry
  have eq := congrArg Machine.cursor valid.2
  simp [state] at eq
  subst start
  refine ⟨i,bound,?_,c,line,run,f,hit⟩
  simp [List.mem_cons] at hj
  rcases hj with rfl | rfl | rfl | rfl <;> simp [airChoice] at pick
  · rw [pick.2.1.1]; exact pick.1.1
  · rw [pick.2.1.1]; exact pick.1.1
  · have ge : 3 ≤ i := by rw [pick.2.1.1.1]; omega
    simpa [page,ge,show i ≠ 2 by omega] using pick.1.1
  · rw [pick.2.1.1]; exact pick.1.1

theorem effect (ok : layout p g = true) (mem : v ∈ masks) (fit : Fits v s)
    (leg : Leg p g s id t) :
    update v id ∈ masks ∧ Fits (update v id) t ∧
    (remaining v).length ≤ (remaining (update v id)).length + 1 ∧
    (id = sky → v = goals) ∧
    (misuzu ∈ update v id ↔ id = misuzu ∨ misuzu ∈ v) ∧
    (if id = misuzu then Produced p g t ∧ Saved (reset true s) t 69 else Same t s) := by
  obtain ⟨j,hj,access,play⟩ := decompose ok leg
  rw [counts fit] at access
  obtain ⟨pass,save,_,writes⟩ := frame (Bool.and_eq_true_iff.mp (located ok j hj).2.1).2 play
  have law := List.all_eq_true.mp (Bool.and_eq_true_iff.mp pass).1 v mem
  simp [legal,Nat.not_le_of_lt access] at law
  obtain ⟨⟨⟨⟨⟨member,dist⟩,last⟩,first⟩,changed⟩,bits⟩ := law
  refine ⟨member,?_,dist,?_,by simpa using congrArg (· = true) changed,?_⟩
  · intro k hk
    rw [writes k hk,(reset_clear true s k hk).1,fit k hk,bits k hk]
  · intro eq
    simpa [eq] using last
  · split
    · rename_i eq
      subst id
      have : j = 0 := by simpa using first
      subst j
      obtain ⟨u,h,matchRecord⟩ := transfer (z := t) ok play {} (fun _ _ => rfl)
      exact ⟨⟨u,h,fun k hk => (matchRecord k hk).symm⟩,by simpa using save⟩
    · rename_i ne
      exact preserved (by simpa [ne] using save)

theorem attainable (ok : layout p g = true) {xs snapshots}
    (trace : Admitted p g true xs snapshots) :
    let title := fun s => ∃ v ∈ masks, Fits v s ∧ Origin p g v s
    title snapshots.live ∧ title snapshots.disk := by
  have fresh : ∃ v ∈ masks, Fits v {} ∧ Origin p g v {} :=
    ⟨[],by simp [masks],fun _ _ => rfl,fun _ _ => rfl⟩
  induction trace with
  | fresh => exact ⟨fresh,fresh⟩
  | flush _ ih => exact ⟨ih.1,ih.1⟩
  | crash _ ih => exact ⟨ih.2,ih.2⟩
  | reload _ _ ih | query _ ih => exact ih
  | @finish _ snap start c line t _ _ entry _ run f _ _ ih =>
    obtain ⟨v,mem,fit,orig⟩ := ih.1
    obtain ⟨nextMem,nextFit,_,_,change,recEq⟩ := effect ok mem fit
      (id := site p c line) ⟨start,c,line,entry,run,f,rfl⟩
    refine ⟨⟨_,nextMem,nextFit,?_⟩,ih.2⟩
    unfold Origin at orig ⊢
    split at recEq
    · rename_i eq
      rw [if_pos (change.mpr (.inl eq))]
      exact recEq.1
    · rename_i ne
      simp only [change,ne,false_or]
      split at orig
      · rename_i h
        rw [if_pos h]
        obtain ⟨u,play,same⟩ := orig
        exact ⟨u,play,fun k hk => (recEq k hk).trans (same k hk)⟩
      · rename_i h
        rw [if_neg h]
        exact fun k hk => (recEq k hk).trans (orig k hk)

def plan (v : Mask) : List String → Mask → Bool
  | [], w => v == w
  | id::ids, w =>
    (goals ++ [sky]).contains id && index id < count v &&
    (id != bird || misuzu ∈ v) && (id != misuzu || misuzu ∉ v) &&
    plan (update v id) ids w

def strategy (v : Mask) (ids : List String) :=
  plan v ids goals && ids.contains sky && ids.length == 6 - v.length

def policy (v : Mask) :=
  plan [] v v && strategy v (remaining v) &&
    decide (misuzu ∈ v → update v misuzu = v) &&
    Air.clears.all (fun x => bit v x.1 == 0 || bit v x.1 == 1)

def certificate (p : Compiled) (g : Graph) :=
  layout p g && dreamOK p g && masks.all policy &&
    (goals ++ [sky]).all fun id => [false,true].all fun b => witness p g id b

private theorem layout_ok (ok : certificate p g = true) : layout p g = true := by
  simp only [certificate,Bool.and_eq_true] at ok
  exact ok.1.1.1

private theorem policy_ok (ok : certificate p g = true) (mem : v ∈ masks) :
    plan [] v v = true ∧ plan v (remaining v) goals = true ∧
    (remaining v).length = 6 - v.length ∧ (misuzu ∈ v → update v misuzu = v) ∧
    ∀ k id, (k,id) ∈ Air.clears → bit v k = 0 ∨ bit v k = 1 := by
  simp only [certificate,Bool.and_eq_true] at ok
  have h := List.all_eq_true.mp ok.1.2 v mem
  have hit : sky ∈ remaining v := by simp [remaining]
  simp [policy,strategy,hit,and_assoc] at h
  exact ⟨h.1,h.2.1,h.2.2.1,fun m => h.2.2.2.1.resolve_left (fun ne => ne m),h.2.2.2.2⟩

private theorem route_ok (ok : certificate p g = true) (goal : id ∈ goals ++ [sky]) (b : Bool) :
    witness p g id b = true := by
  simp only [certificate,Bool.and_eq_true] at ok
  exact List.all_eq_true.mp (List.all_eq_true.mp ok.2 id goal) b (by cases b <;> simp)

private theorem enter {b : Bool} (ok : certificate p g = true)
    (mem : v ∈ masks) (fit : Fits v s) (access : index id < count v)
    (valid : id = bird → (Air.handoff b misuzu).eval s = true)
    (run : Ended p (root g (number id b)) (reset true s) t id) : Leg p g s id t := by
  have bound : number id b < 5 := by
    unfold number index
    cases b <;> (repeat' split) <;> decide
  obtain ⟨loc,good,shape⟩ := located (layout_ok ok) _ bound
  obtain ⟨c,line,path,f,hit⟩ := run
  refine ⟨_,c,line,⟨number id b,?_⟩,path,f,hit⟩
  clear hit
  have bits : Air.clears.all (fun x => s.read x.1 == 0 || s.read x.1 == 1) = true := by
    apply List.all_eq_true.mpr
    rintro ⟨k,x⟩ hx
    have hk : k ∈ clearSlots true := by
      simp [Air.clears] at hx
      rcases hx with ⟨rfl,_⟩ | ⟨rfl,_⟩ | ⟨rfl,_⟩ | ⟨rfl,_⟩ | ⟨rfl,_⟩ <;> decide
    simpa [fit k hk] using (policy_ok ok mem).2.2.2.2 k x hx
  simp only [rootOK,Bool.and_eq_true] at good
  simp only [checkAdmission,loc,Option.any_some,good.1.1,good.1.2,if_true,reset,
    Option.isNone_none,List.isEmpty_nil,beq_self_eq_true,Bool.true_and,List.any_eq_true]
  refine ⟨index id,?_,?_⟩
  · unfold index
    (repeat' split) <;> simp
  simp only [airChoice,counts fit,decide_eq_true access,bits,Bool.true_and]
  rw [Prod.mk.injEq] at shape
  rw [shape.1,shape.2]
  by_cases h : id = bird
  · subst id
    specialize valid rfl
    cases b <;> exact valid
  · unfold number index
    simp only [h,beq_iff_eq,if_false]
    by_cases skyEq : id = sky
    · subst id; rfl
    simp only [skyEq,if_false]
    by_cases d : id = summer <;> simp only [d,if_true,if_false] <;> rfl

theorem replacement (ok : certificate p g = true) (mem : v ∈ masks)
    (fit : Fits v s) (record : Produced p g z) :
    ∃ t, Leg p g s misuzu t ∧ Same t z ∧ Saved (reset true s) t 69 ∧
      Fits (update v misuzu) t ∧ (misuzu ∈ v → ∀ k ∈ clearSlots true, t.read k = s.read k) := by
  obtain ⟨u,run,eq⟩ := record
  obtain ⟨t,play,same⟩ := transfer (layout_ok ok) run s eq
  have access : index misuzu < count v := by
    change 0 < count v
    unfold count
    (repeat' split) <;> decide
  have leg := enter (b := false) ok mem fit access (fun h => False.elim ((by decide : misuzu ≠ bird) h)) play
  obtain ⟨_,bits,_,_,_,save⟩ := effect (layout_ok ok) mem fit leg
  rw [if_pos rfl] at save
  refine ⟨t,leg,same,save.2,bits,?_⟩
  intro h k hk
  rw [bits k hk,(policy_ok ok mem).2.2.2.1 h,fit k hk]

theorem alternatives (ok : certificate p g = true) (b : Bool) :
    ∃ z, Produced p g z ∧ (Air.handoff b misuzu).eval z = true ∧ z.read 12019 = b.toNat := by
  obtain ⟨z,run,h⟩ := witness_sound (route_ok (id := misuzu) ok (by decide) b) {}
    (fun h => False.elim ((by decide : misuzu ≠ bird) h))
  refine ⟨z,⟨z,run,fun _ _ => rfl⟩,h,?_⟩
  rw [((Air.handoff_spec _ _).mp h).2.2]
  cases b <;> rfl

private theorem other {b : Bool} (ok : certificate p g = true) (mem : v ∈ masks)
    (fit : Fits v s) (goal : id ∈ goals ++ [sky]) (access : index id < count v)
    (ne : id ≠ misuzu) (valid : id = bird → (Air.handoff b misuzu).eval s = true) :
    ∃ t, Leg p g s id t ∧ Same t s := by
  obtain ⟨t,run,_⟩ := witness_sound (route_ok ok goal b) s valid
  suffices ∃ u, Ended p (root g (number id b)) (reset true s) u id by
    obtain ⟨u,play⟩ := this
    have leg := enter ok mem fit access valid play
    exact ⟨u,leg,by simpa [ne] using (effect (layout_ok ok) mem fit leg).2.2.2.2.2⟩
  split at run
  · exact ⟨_,run⟩
  · rename_i h
    have lt : number id b < 3 := by
      unfold number index
      rw [if_neg h]
      simp only [h,if_false,beq_iff_eq]
      (repeat' split) <;> decide
    have law := (Bool.and_eq_true_iff.mp (located (layout_ok ok) (number id b) (by omega)).2.1).2
    obtain ⟨u,play,_⟩ := (frame law run).2.2.1 (by simp [lt]) _ (reset_local _ s)
    exact ⟨u,play⟩

def Ready (p : Compiled) (g : Graph) (v : Mask) (s z : Store) :=
  if misuzu ∈ v then Same s z else Same s {} ∧ Produced p g z

theorem execute_plan {ids w b} (ok : certificate p g = true) (mem : v ∈ masks)
    (fit : Fits v s) (ready : Ready p g v s z) (valid : (Air.handoff b misuzu).eval z = true)
    (path : plan v ids w = true) :
    ∃ t, Walk p g s ids t ∧ Fits w t ∧ Ready p g w t z := by
  induction ids generalizing v s with
  | nil =>
    simp [plan] at path
    subst w
    exact ⟨s,.nil s,fit,ready⟩
  | cons id ids ih =>
    simp only [plan,Bool.and_eq_true,List.contains_iff,decide_eq_true_eq,Bool.or_eq_true,
      bne_iff_ne] at path
    obtain ⟨⟨⟨⟨goal,access⟩,birdReq⟩,new⟩,rest⟩ := path
    have step : ∃ t, Leg p g s id t ∧ Ready p g (update v id) t z := by
      unfold Ready at ready ⊢
      by_cases h : id = misuzu
      · subst id
        rw [if_neg (new.resolve_left (by simp))] at ready
        obtain ⟨t,leg,same,_⟩ := replacement ok mem fit ready.2
        have added := (effect (layout_ok ok) mem fit leg).2.2.2.2.1.mpr (.inl rfl)
        exact ⟨t,leg,by rw [if_pos added]; exact same⟩
      · have heard : id = bird → (Air.handoff b misuzu).eval s = true := by
          intro eq
          rw [if_pos (birdReq.resolve_left (fun ne => ne eq))] at ready
          rw [handoff_same ready,valid]
        obtain ⟨t,leg,same⟩ := other ok mem fit goal access h heard
        have change := (effect (layout_ok ok) mem fit leg).2.2.2.2.1
        refine ⟨t,leg,?_⟩
        simp only [change,h,false_or]
        split at ready
        · rename_i m
          rw [if_pos m]
          exact fun k hk => (same k hk).trans (ready k hk)
        · rename_i m
          rw [if_neg m]
          exact ⟨fun k hk => (same k hk).trans (ready.1 k hk),ready.2⟩
    obtain ⟨t,leg,nextReady⟩ := step
    obtain ⟨nextMem,nextFit,_⟩ := effect (layout_ok ok) mem fit leg
    obtain ⟨u,walk,dest,recEq⟩ := ih nextMem nextFit nextReady rest
    exact ⟨u,.cons leg walk,dest,recEq⟩

theorem lower_bound {ids} (ok : layout p g = true) (mem : v ∈ masks) (fit : Fits v s)
    (walk : Walk p g s ids t) (hit : sky ∈ ids) : (remaining v).length ≤ ids.length := by
  induction walk generalizing v with
  | nil => contradiction
  | @cons s t u id ids leg _ ih =>
    obtain ⟨m,h,dist,last,_⟩ := effect ok mem fit leg
    rcases List.mem_cons.mp hit with eq | later
    · rw [last eq.symm]
      change 1 ≤ ids.length+1
      omega
    · have bound := ih m h later
      simp only [List.length_cons]
      omega

def Full (t : Store) :=
  airChapterCount t 0 = 4 ∧ airGalleryPages t 0 = 4 ∧ ∀ k ∈ clearSlots true, t.read k = 1

theorem optimal (ok : certificate p g = true) (mem : v ∈ masks)
    (fit : Fits v s) (valid : misuzu ∈ v → ∃ b, (Air.handoff b misuzu).eval s = true)
    (empty : misuzu ∉ v → Same s {}) :
    (∃ t, Walk p g s (remaining v) t ∧ Full t) ∧ sky ∈ remaining v ∧
    (remaining v).length = 6 - v.length ∧
    ∀ ids t, Walk p g s ids t → sky ∈ ids → 6 - v.length ≤ ids.length := by
  obtain ⟨_,policyPath,len,_⟩ := policy_ok ok mem
  refine ⟨?_,by simp [remaining],len,fun _ _ walk hit => len ▸ lower_bound (layout_ok ok) mem fit walk hit⟩
  have initial : ∃ z b, Ready p g v s z ∧ (Air.handoff b misuzu).eval z = true := by
    unfold Ready
    by_cases m : misuzu ∈ v
    · obtain ⟨b,pass⟩ := valid m
      exact ⟨s,b,by rw [if_pos m]; exact fun _ _ => rfl,pass⟩
    · obtain ⟨z,prod,pass,_⟩ := alternatives ok false
      exact ⟨z,false,by rw [if_neg m]; exact ⟨empty m,prod⟩,pass⟩
  obtain ⟨z,b,r,h⟩ := initial
  obtain ⟨t,walk,bits,_⟩ := execute_plan ok mem fit r h policyPath
  have full : ∀ k ∈ clearSlots true, t.read k = 1 := by
    intro k hk
    rw [bits k hk]
    simp [clearSlots] at hk
    rcases hk with rfl | rfl | rfl | rfl | rfl | rfl <;> decide
  exact ⟨t,walk,by rw [counts bits]; decide,by rw [air_gallery_four_iff,full 12079 (by decide)]; decide,full⟩

private theorem valid_record (ok : certificate p g = true) (h : Produced p g s) :
    ∃ b, (Air.handoff b misuzu).eval s = true := by
  simp only [certificate,Bool.and_eq_true] at ok
  exact produced_valid ok.1.1.2 h

theorem complete (ok : certificate p g = true) {xs snapshots}
    (trace : Admitted p g true xs snapshots) :
    ∃ v ∈ masks, Fits v snapshots.live ∧ Origin p g v snapshots.live ∧
      (∃ t, Walk p g snapshots.live (remaining v) t ∧ Full t) ∧ sky ∈ remaining v ∧
      (remaining v).length = 6 - v.length ∧
      ∀ ids t, Walk p g snapshots.live ids t → sky ∈ ids → 6 - v.length ≤ ids.length := by
  obtain ⟨v,mem,fit,orig⟩ := (attainable (layout_ok ok) trace).1
  refine ⟨v,mem,fit,orig,optimal ok mem fit ?_ ?_⟩
  · intro h
    exact valid_record ok (by simpa [Origin,h] using orig)
  · intro h
    simpa [Origin,h] using orig

/-- Preserve the exact sequence of completed episodes, including the final First Sky visit. -/
theorem admitted_walk (ok : certificate p g = true) {ids xs snap}
    (trace : Admitted p g true xs snap) (walk : Walk p g snap.live ids t) :
    ∃ es : List Episode, es.map Episode.exit = ids ∧ ∃ final : Snapshots,
      final.live = t ∧ Admitted p g true (xs ++ es.map Persistence.Action.finish) final := by
  generalize h : snap.live = s at walk
  induction walk generalizing xs snap with
  | nil => exact ⟨[],rfl,snap,h,by simpa⟩
  | @cons s t u id ids leg _ ih =>
    subst s
    obtain ⟨v,mem,fit,_⟩ := (attainable (layout_ok ok) trace).1
    have recEq := (effect (layout_ok ok) mem fit leg).2.2.2.2.2
    obtain ⟨i,bound,_,play⟩ := decompose (layout_ok ok) leg
    have allow := (frame (Bool.and_eq_true_iff.mp (located (layout_ok ok) i bound).2.1).2 play).1
    have recOK : ∃ b, records true snap.live t ⟨id,b⟩ = true := by
      split at recEq
      · rename_i eq
        obtain ⟨b,valid⟩ := valid_record ok recEq.1
        have heard := ((Air.handoff_spec _ _).mp valid).2.2
        subst id
        cases b <;> simp [records,dream,Air.validLink,misuzu,heard]
      · rename_i ne
        exact ⟨false,by simp [records,dream,Air.validLink,ne,← show misuzu = "seen241+415282" from rfl,
          recEq 12019 (by decide)]⟩
    obtain ⟨b,recOK⟩ := recOK
    obtain ⟨start,c,line,entry,run,f,rfl⟩ := leg
    have rootMem : Point.mk start [] [] ∈ initialPoints g := by
      obtain ⟨j,pass⟩ := entry
      cases found : g.roots[j]? with
      | none => simp [checkAdmission,found] at pass
      | some r =>
        simp only [checkAdmission,found,Option.any_some,Bool.and_eq_true,beq_iff_eq] at pass
        have eq := congrArg Machine.cursor pass.1.2
        simp [state] at eq
        subst start
        exact List.mem_map.mpr ⟨r,Array.mem_toList.mpr (Array.mem_of_getElem? found),rfl⟩
    have nextTrace := Admitted.finish trace entry rootMem run f recOK (by
      intro k hk old ho
      exact List.all_eq_true.mp (List.all_eq_true.mp (Bool.and_eq_true_iff.mp allow).2 k hk) old ho)
    obtain ⟨es,e,final,eq,done⟩ := ih nextTrace rfl
    exact ⟨⟨site p c line,b⟩::es,by simp [e],final,eq,by simpa using done⟩

/-- Every combination in the product with a fresh DREAM output is attainable.
The handoff predicate alone is only a sufficient interface for continuation. -/
theorem realize_title (ok : certificate p g = true) (mem : v ∈ masks) (orig : Origin p g v s) :
    ∃ xs snap, Admitted p g true xs snap ∧ Fits v snap.live ∧ Same snap.live s := by
  have init : ∃ z b, Produced p g z ∧ (Air.handoff b misuzu).eval z = true ∧
      (misuzu ∈ v → z = s) := by
    unfold Origin at orig
    split at orig
    · obtain ⟨b,h⟩ := valid_record ok orig
      exact ⟨s,b,orig,h,fun _ => rfl⟩
    · rename_i ne
      obtain ⟨z,prod,h,_⟩ := alternatives ok false
      exact ⟨z,false,prod,h,fun m => False.elim (ne m)⟩
  obtain ⟨z,b,prod,h,eq⟩ := init
  obtain ⟨t,walk,fit,ready⟩ := execute_plan (v := []) (s := {}) (z := z) ok
    (by simp [masks]) (fun _ _ => rfl) ⟨fun _ _ => rfl,prod⟩ h (policy_ok ok mem).1
  obtain ⟨_,_,snap,live,trace⟩ := admitted_walk ok .fresh walk
  refine ⟨_,snap,trace,live ▸ fit,?_⟩
  rw [live]
  unfold Ready at ready
  split at ready
  · rename_i m
    rwa [← eq m]
  · rename_i ne
    rw [Origin,if_neg ne] at orig
    exact fun k hk => (ready.1 k hk).trans (orig k hk).symm

theorem exact_title (ok : certificate p g = true) (s : Store) :
    (∃ xs snap, Admitted p g true xs snap ∧ Same s snap.live ∧
      ∀ k ∈ clearSlots true, s.read k = snap.live.read k) ↔
    ∃ v ∈ masks, Fits v s ∧ Origin p g v s := by
  constructor
  · rintro ⟨xs,snap,trace,same,bits⟩
    obtain ⟨v,mem,fit,orig⟩ := (attainable (layout_ok ok) trace).1
    refine ⟨v,mem,fun k hk => (bits k hk).trans (fit k hk),?_⟩
    unfold Origin at orig ⊢
    split at orig
    · rename_i m
      obtain ⟨t,run,eq⟩ := orig
      rw [if_pos m]
      exact ⟨t,run,fun k hk => (same k hk).trans (eq k hk)⟩
    · rename_i m
      rw [if_neg m]
      exact fun k hk => (same k hk).trans (orig k hk)
  · rintro ⟨v,mem,fit,orig⟩
    obtain ⟨xs,snap,trace,h,eq⟩ := realize_title ok mem orig
    exact ⟨xs,snap,trace,fun k hk => (eq k hk).symm,fun k hk => (fit k hk).trans (h k hk).symm⟩

/-- Replaying DREAM can select either history even after AIR. No earlier
chapter clear or SUMMER gallery unlock is consumed by the replacement. -/
theorem late (ok : certificate p g = true) (mem : v ∈ masks)
    (fit : Fits v s) (prior : misuzu ∈ v) (b : Bool) :
    ∃ t, Leg p g s misuzu t ∧ Saved (reset true s) t 69 ∧
      (∀ k ∈ clearSlots true, t.read k = s.read k) ∧ t.read 12019 = b.toNat ∧
      (Air.handoff b misuzu).eval t = true ∧
      (2 < airChapterCount s 0 → ∃ u, Leg p g t bird u ∧ Same u t) := by
  obtain ⟨z,prod,h,heard⟩ := alternatives ok b
  obtain ⟨t,leg,same,save,bits,keep⟩ := replacement ok mem fit prod
  have valid := (handoff_same same b).trans h
  refine ⟨t,leg,save,keep prior,(same 12019 (by decide)).trans heard,valid,?_⟩
  intro access
  rw [(policy_ok ok mem).2.2.2.1 prior] at bits
  rw [counts fit] at access
  exact other (b := b) ok mem bits (by decide) access (by decide) (fun _ => valid)

end KeyGuides.AirCompletion
