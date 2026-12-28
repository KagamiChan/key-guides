import KeyGuides.Goals

namespace KeyGuides.Episode
open Reduction

structure Summary where
  lo : Nat := 0
  hi : Nat := 0
  sites : Nat := 0
  deriving Inhabited

structure Table where
  get : Nat → Summary
  bit : String → Nat

/-- Process each child before its parents. Rows split by history or score
share one physical site bit. A collision could only reject a valid path. -/
def derive (rows : Rows) : Table := Id.run do
  let mut index : Std.HashMap String Nat := {}
  let mut todo := #[]
  let mut pending := rows.map (·.children.size)
  for h : i in [:rows.size] do
    let r := rows[i]
    if r.children.isEmpty then todo := todo.push i
    else if !index.contains r.site then index := index.insert r.site index.size
  let bit := fun id => index.getD id 0
  let back := Required.parents rows
  let mut data := Array.mkArray rows.size ({} : Summary)
  let mut head := 0
  while head < todo.size do
    let i := todo[head]!
    head := head + 1
    let r := rows[i]!
    if !r.children.isEmpty then
      let mut a : Summary := ⟨rows.size,0,2 ^ bit r.site⟩
      for j in r.children do
        let b := data[j]?.getD {}
        a := ⟨min a.lo (b.lo+1),max a.hi (b.hi+1),a.sites ||| b.sites⟩
      data := data.set! i a
    for (parent,_) in back[i]?.getD #[] do
      pending := pending.modify parent (· - 1)
      if pending[parent]! == 0 then todo := todo.push parent
  return ⟨fun i => data[i]?.getD {},bit⟩

/-- Every edge respects the bounds and excludes the current site from
its entire suffix. Each endpoint needs its own attaining edge. -/
def checked (rows : Rows) (t : Table) : Bool :=
  Required.allLt rows.size fun i h =>
    let r := rows[i]'h
    let a := t.get i
    if r.children.isEmpty then a.lo == 0 && a.hi == 0
    else
      let k := t.bit r.site
      a.sites.testBit k &&
      (r.children.all fun j =>
        let b := t.get j
        a.lo ≤ b.lo + 1 && b.hi + 1 ≤ a.hi &&
          !b.sites.testBit k && (a.sites ||| b.sites) == a.sites) &&
      (r.children.any fun j => a.lo == (t.get j).lo + 1) &&
      (r.children.any fun j => a.hi == (t.get j).hi + 1)

def exactRange (t : Table) (i lo hi : Nat) :=
  (t.get i).lo == lo && (t.get i).hi == hi

variable {p : Compiled} {rows : Rows} {post : Post} {t : Table}

private theorem bounds {goal i path} (ok : checked rows t = true)
    (run : follows rows goal i path = true) :
    (t.get i).lo ≤ path.length ∧ path.length ≤ (t.get i).hi ∧
    (path.map Prod.fst).Nodup ∧
    ∀ x ∈ path.map Prod.fst, (t.get i).sites.testBit (t.bit x) = true := by
  induction path generalizing i with
  | nil =>
    by_cases h : i < rows.size
    · simp [follows,h] at run
      have row := Required.allLt_true ok i h (Nat.zero_le _)
      simp [run.2] at row
      simp [row.1]
    · simp [follows,Array.getElem?_eq_none (Nat.le_of_not_lt h)] at run
  | cons pick tail ih =>
    obtain ⟨id,j⟩ := pick
    rw [follows] at run
    split at run <;> try contradiction
    split at run <;> try contradiction
    rename_i h b
    obtain ⟨eq,rest⟩ := Bool.and_eq_true_iff.mp run
    obtain ⟨lo,hi,nd,mem⟩ := ih rest
    have row := Required.allLt_true ok i h (Nat.zero_le _)
    have ne : rows[i].children.isEmpty = false := by
      simp [Array.isEmpty,Nat.ne_of_gt (Nat.zero_lt_of_lt b)]
    simp [ne,Array.all_eq_true] at row
    obtain ⟨⟨⟨lower,upper⟩,fresh⟩,incl⟩ := row.1.1.2 j b
    simp only [List.length_cons,List.map_cons,List.nodup_cons,← eq_of_beq eq]
    refine ⟨by omega,by omega,⟨fun seen => ?_,nd⟩,?_⟩
    · rw [mem _ seen] at fresh
      contradiction
    · intro x hx
      rcases List.mem_cons.mp hx with rfl | later
      · exact row.1.1.1
      · rw [← incl,Nat.testBit_or,mem _ later,Bool.or_true]

private theorem attains {q s} (ok : checked rows t = true)
    (m : Matches p rows post q s) (f : Summary → Nat) (which : f = Summary.lo ∨ f = Summary.hi) :
    ∃ goal path, Plays p goal q.1 q.2.1 s path ∧ path.length = f (t.get q.2.2) := by
  induction m with
  | advance step _ _ ih =>
    obtain ⟨g,xs,run,len⟩ := ih
    exact ⟨g,xs,.advance step run,len⟩
  | exit fetch empty h name leaf =>
    subst_vars
    have row := Required.allLt_true ok _ h (Nat.zero_le _)
    simp [Array.isEmpty,leaf] at row
    refine ⟨_,[],.done fetch rfl,?_⟩
    rcases which with rfl | rfl
    · exact row.1.symm
    · exact row.2.symm
  | @menu c ks i s line k n fetch h name arity pos _ _ ih =>
    have row := Required.allLt_true ok _ h (Nat.zero_le _)
    have ne : rows[i].children.isEmpty = false := by
      simp [Array.isEmpty,arity,Nat.ne_of_gt pos]
    simp [ne,Array.any_eq_true] at row
    have hit : ∃ j, ∃ b : j < rows[i].children.size,
        f (t.get i) = f (t.get rows[i].children[j]) + 1 := by
      rcases which with rfl | rfl
      · exact row.1.2
      · exact row.2
    obtain ⟨j,b,eq⟩ := hit
    obtain ⟨g,xs,run,len⟩ := ih j b
    exact ⟨g,_,.choose fetch (arity ▸ b) run,by simpa using (congrArg Nat.succ len).trans eq.symm⟩

theorem vm_exact {c ks i s lo hi} (ok : checked rows t = true)
    (range : exactRange t i lo hi = true) (m : Matches p rows post (c,ks,i) s) :
    (∀ goal path, Plays p goal c ks s path →
      lo ≤ path.length ∧ path.length ≤ hi ∧ (path.map Prod.fst).Nodup) ∧
    (∃ goal path, Plays p goal c ks s path ∧ path.length = lo) ∧
    (∃ goal path, Plays p goal c ks s path ∧ path.length = hi) := by
  simp only [exactRange,Bool.and_eq_true,beq_iff_eq] at range
  rw [← range.1,← range.2]
  refine ⟨?_,attains ok m _ (.inl rfl),attains ok m _ (.inr rfl)⟩
  intro goal path run
  obtain ⟨lower,upper,nd,_⟩ := bounds ok (projects m run)
  exact ⟨lower,upper,nd⟩

theorem vm_prefix {c ks i s goal front tail} (ok : checked rows t = true)
    (m : Matches p rows post (c,ks,i) s) (run : Plays p goal c ks s (front ++ tail)) :
    (front.map Prod.fst).Nodup := by
  have nd := (bounds ok (projects m run)).2.2.1
  rw [List.map_append] at nd
  exact nd.sublist (List.sublist_append_left _ _)

end KeyGuides.Episode
