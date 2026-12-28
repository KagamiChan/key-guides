import KeyGuides.Joint

namespace KeyGuides.Joint.Report

/-- A shared ZDD. Digests accelerate lookup but never establish equality. -/
inductive Node where
  | zero
  | unit
  | fork (digest : UInt64) (bit : Nat) (yes no : Node)

namespace Node
instance : Hashable Node where
  hash
    | .zero => 0
    | .unit => 1
    | .fork d .. => d

private def same : DecidableEq Node
  | .zero, .zero | .unit, .unit => isTrue rfl
  | .fork d k l r, .fork e j a b =>
    if h : d ≠ e then isFalse (by simp [h]) else
    letI := withPtrEqDecEq l a fun _ => same l a
    letI := withPtrEqDecEq r b fun _ => same r b
    decidable_of_iff (d = e ∧ k = j ∧ l = a ∧ r = b) (by simp)
  | .zero, .unit | .unit, .zero | .fork .., .zero | .fork .., .unit
  | .zero, .fork .. | .unit, .fork .. => isFalse (by simp)

instance : DecidableEq Node := fun a b => withPtrEqDecEq a b fun _ => same a b

/-- Proof-only enumeration. No report operation materializes this list. -/
def sets : Node → List Nat
  | .zero => []
  | .unit => [0]
  | .fork _ k y n => y.sets.map (2^k ||| ·) ++ n.sets

def level : Node → Nat
  | .fork _ k .. => k+1
  | _ => 0

def splitAt (a : Node) (k : Nat) : Node × Node :=
  match a with
  | .fork _ j y n => if j = k then (y,n) else (.zero,a)
  | _ => (.zero,a)

theorem split_has (a : Node) (k m : Nat) :
    m ∈ a.sets ↔ (∃ x ∈ (a.splitAt k).1.sets, 2^k ||| x = m) ∨ m ∈ (a.splitAt k).2.sets := by
  cases a <;> simp [splitAt,sets]
  split <;> simp_all [sets]
end Node

def Sem (P : Nat → Prop) := {a : Node // ∀ m, m ∈ a.sets ↔ P m}

abbrev Joined (q : Node × Node) := Sem fun m => m ∈ q.1.sets ∨ m ∈ q.2.sets
abbrev Added (q : Nat × Node) := Sem fun m => ∃ x ∈ q.2.sets, m = q.1 ||| x

def Both (xs : List Nat) (i j : Nat) :=
  ∃ m ∈ xs, m.testBit i = true ∧ m.testBit j = true

structure Summary (a : Node) where
  count : Nat
  live : Nat
  pairs : Nat
  unique : a.sets.Nodup
  length : count = a.sets.length
  bounded : ∀ m ∈ a.sets, ∀ i ≥ a.level, m.testBit i = false
  hits : ∀ i, live.testBit i = true ↔ ∃ m ∈ a.sets, m.testBit i = true
  together : ∀ i j, j < i → i < 64 → (pairs.testBit (i*64+j) = true ↔ Both a.sets i j)

structure Cache where
  summaries : Std.DHashMap Node Summary := {}
  counts : Std.DHashMap (Node × Nat) (fun q =>
    {c : Nat // c = (q.1.sets.filter (·.testBit q.2)).length}) := {}

  index : Std.DHashMap Node (fun a => {b : Node // b = a}) := {}
  joins : Std.DHashMap (Node × Node) Joined := {}
  adds : Std.DHashMap (Nat × Node) Added := {}
  families : Std.DHashMap Family (fun f => Sem f.Has) := {}

abbrev M := StateT Cache (Except String)

def node (k : Nat) (y n : Node) :
    M (Sem fun m => (∃ x ∈ y.sets, 2^k ||| x = m) ∨ m ∈ n.sets) := do
  if h : y = .zero then return ⟨n,by simp [h,Node.sets]⟩
  unless y.level ≤ k && n.level ≤ k do throw "Unordered event diagram"
  let key := Node.fork (hash (k,y,n)) k y n
  if let some a := (← get).index.get? key then
    return ⟨a.val,by simp [a.property,key,Node.sets]⟩
  modify fun s => {s with index := s.index.insert key ⟨key,rfl⟩}
  return ⟨key,by simp [key,Node.sets]⟩

def join (a b : Node) : Nat → M (Joined (a,b))
  | 0 => throw "Invalid union depth"
  | fuel+1 => do
    if h : a = b then return ⟨a,by simp [h]⟩
    if h : b = .zero then return ⟨a,by simp [h,Node.sets]⟩
    if h : a = .zero then return ⟨b,by simp [h,Node.sets]⟩
    if let some r := (← get).joins.get? (a,b) then return r
    let k := max a.level b.level - 1
    let y ← join (a.splitAt k).1 (b.splitAt k).1 fuel
    let n ← join (a.splitAt k).2 (b.splitAt k).2 fuel
    let r ← node k y.val n.val
    let out : Joined (a,b) := ⟨r.val,by
      intro m
      simp only [r.property,n.property,a.split_has k m,b.split_has k m]
      simp only [y.property,or_and_right,exists_or,or_assoc,or_left_comm,or_comm]⟩
    modify fun s => {s with joins := s.joins.insert (a,b) out}
    return out

private theorem top {bits : Nat} (h : bits ≠ 0) :
    2^bits.log2 ||| (bits-2^bits.log2) = bits := by
  have lo := Nat.log2_self_le h
  have hi := Nat.lt_log2_self (n := bits)
  rw [Nat.pow_succ] at hi
  have e := Nat.mul_add_lt_is_or (i := bits.log2) (b := bits-2^bits.log2) (by omega) 1
  simp only [Nat.mul_one] at e
  omega

def add (bits : Nat) (a : Node) : Nat → M (Added (bits,a))
  | 0 => throw "Invalid event depth"
  | fuel+1 => do
    if h : bits = 0 then return ⟨a,by simp [h]⟩
    else
      if ha : a = .zero then return ⟨a,by simp [ha,Node.sets]⟩
      if let some r := (← get).adds.get? (bits,a) then return r
      let out ← build bits a h fuel
      modify fun s => {s with adds := s.adds.insert (bits,a) out}
      return out
where
  build (bits : Nat) (a : Node) (h : bits ≠ 0) (fuel : Nat) : M (Added (bits,a)) := do
    let k := bits.log2
    if k+1 < a.level then
      let j := a.level-1
      let y ← add bits (a.splitAt j).1 fuel
      let n ← add bits (a.splitAt j).2 fuel
      let r ← node j y.val n.val
      return ⟨r.val,by
        intro m
        simp only [r.property,n.property,y.property,a.split_has j,or_and_right,exists_or]
        apply or_congr_left
        constructor
        · rintro ⟨_,⟨x,hx,rfl⟩,rfl⟩
          exact ⟨_,⟨x,hx,rfl⟩,by rw [← Nat.or_assoc,Nat.or_comm (2^j),Nat.or_assoc]⟩
        · rintro ⟨_,⟨x,hx,rfl⟩,rfl⟩
          exact ⟨_,⟨x,hx,rfl⟩,by rw [← Nat.or_assoc,Nat.or_comm (2^j),Nat.or_assoc]⟩⟩
    let c ← join (a.splitAt k).1 (a.splitAt k).2 fuel
    let y ← add (bits-2^k) c.val fuel
    let r ← node k y.val .zero
    return ⟨r.val,by
      intro m
      have eq : 2^k ||| bits = bits := by
        conv => lhs; rhs; rw [← top h]
        rw [← Nat.or_assoc,Nat.or_self,top h]
      have hi : 2^k ||| (bits-2^k) = bits := top h
      simp only [r.property,y.property,c.property,Node.sets,List.not_mem_nil,or_false,
        a.split_has k]
      constructor
      · rintro ⟨_,⟨x,hx,rfl⟩,rfl⟩
        rw [← Nat.or_assoc,hi]
        rcases hx with hx | hx
        · exact ⟨_,.inl ⟨x,hx,rfl⟩,by rw [← Nat.or_assoc,Nat.or_comm bits (2^k),eq]⟩
        · exact ⟨x,.inr hx,rfl⟩
      · rintro ⟨x,hx,rfl⟩
        rcases hx with ⟨z,hz,rfl⟩ | hx
        · exact ⟨_,⟨z,.inl hz,rfl⟩,by rw [← Nat.or_assoc,hi,← Nat.or_assoc,Nat.or_comm bits (2^k),eq]⟩
        · exact ⟨_,⟨x,.inr hx,rfl⟩,by rw [← Nat.or_assoc,hi]⟩⟩

def diagram (f : Family) : M (Sem f.Has) := do
  if let some r := (← get).families.get? f then return r
  let r ← build f
  modify fun s => {s with families := s.families.insert f r}
  return r
where
  build (f : Family) : M (Sem f.Has) := do
    match f with
    | .unit => return ⟨.unit,by simp [Node.sets,Family.Has]⟩
    | .either _ a b =>
      let x ← diagram a
      let y ← diagram b
      let r ← join x.val y.val 65
      return ⟨r.val,by simp [r.property,x.property,y.property,Family.Has]⟩
    | .add _ bits a =>
      let x ← diagram a
      let r ← add bits x.val 65
      return ⟨r.val,by simp [r.property,x.property,Family.Has]⟩

private theorem branch_unique {k : Nat} {y n : Node} (a : Summary y) (b : Summary n)
    (hy : y.level ≤ k) (hn : n.level ≤ k) :
    (y.sets.map (2^k ||| ·) ++ n.sets).Nodup := by
  rw [List.Nodup,List.pairwise_append,List.pairwise_map]
  refine ⟨?_,b.unique,?_⟩
  · apply List.Pairwise.imp_of_mem _ a.unique
    intro x z hx hz ne eq
    apply ne
    apply Nat.eq_of_testBit_eq
    intro i
    by_cases h : k = i
    · subst i
      rw [a.bounded x hx k hy,a.bounded z hz k hy]
    · simpa [Nat.testBit_or,Nat.testBit_two_pow,h] using congrArg (·.testBit i) eq
  · intro x hx z hz eq
    obtain ⟨m,_,rfl⟩ := List.mem_map.mp hx
    have e := b.bounded z hz k hn
    rw [← eq,Nat.testBit_or,Nat.testBit_two_pow] at e
    simp at e

private theorem branch_pairs {k : Nat} {y n : Node} (a : Summary y) (b : Summary n)
    (hy : y.level ≤ k) (i j : Nat) (lt : j < i) (hi : i < 64) :
    (a.pairs ||| b.pairs ||| (a.live <<< (k*64))).testBit (i*64+j) = true ↔
      Both (y.sets.map (2^k ||| ·) ++ n.sets) i j := by
  have extra : (a.live <<< (k*64)).testBit (i*64+j) = true ↔
      k = i ∧ ∃ m ∈ y.sets, m.testBit j = true := by
    rw [Nat.testBit_shiftLeft,Bool.and_eq_true,decide_eq_true_eq,a.hits]
    constructor
    · rintro ⟨le,m,hm,h⟩
      have e : k = i := by
        apply Classical.byContradiction
        intro ne
        rw [a.bounded m hm _ (by omega)] at h
        contradiction
      subst k
      exact ⟨rfl,m,hm,by simpa [Nat.add_sub_cancel_left] using h⟩
    · rintro ⟨rfl,m,hm,h⟩
      exact ⟨by omega,m,hm,by simpa [Nat.add_sub_cancel_left] using h⟩
  simp only [Nat.testBit_or,Bool.or_eq_true,a.together i j lt hi,b.together i j lt hi,extra,
    Both,List.mem_append,List.mem_map]
  constructor
  · rintro ((⟨m,hm,x,z⟩ | ⟨m,hm,x,z⟩) | ⟨rfl,m,hm,z⟩)
    · exact ⟨_,.inl ⟨m,hm,rfl⟩,by simp [Nat.testBit_or,x,z]⟩
    · exact ⟨m,.inr hm,x,z⟩
    · exact ⟨_,.inl ⟨m,hm,rfl⟩,by simp [Nat.testBit_or,Nat.testBit_two_pow,z]⟩
  · rintro ⟨m,hm,x,z⟩
    rcases hm with ⟨u,hu,rfl⟩ | hm
    · simp only [Nat.testBit_or,Nat.testBit_two_pow,Bool.or_eq_true,decide_eq_true_eq] at x z
      rcases z with rfl | z
      · rw [a.bounded u hu i (by omega)] at x
        simp [Nat.ne_of_lt lt] at x
      rcases x with rfl | x
      · exact .inr ⟨rfl,u,hu,z⟩
      · exact .inl (.inl ⟨u,hu,x,z⟩)
    · exact .inl (.inr ⟨m,hm,x,z⟩)

def analyze (a : Node) : M (Summary a) := do
  if let some r := (← get).summaries.get? a then return r
  let r ← build a
  modify fun s => {s with summaries := s.summaries.insert a r}
  return r
where
  build (a : Node) : M (Summary a) := do
    match a with
    | .zero => return ⟨0,0,0,by simp [Node.sets],rfl,by simp [Node.sets],
        by simp [Node.sets],by simp [Both,Node.sets]⟩
    | .unit => return ⟨1,0,0,by simp [Node.sets],rfl,by simp [Node.sets],
        by simp [Node.sets],by simp [Both,Node.sets]⟩
    | .fork _ k y n =>
      let a ← analyze y
      let b ← analyze n
      if h : y.level ≤ k ∧ n.level ≤ k ∧ a.count ≠ 0 then
        return ⟨a.count+b.count,2^k ||| a.live ||| b.live,
          a.pairs ||| b.pairs ||| (a.live <<< (k*64)),branch_unique a b h.1 h.2.1,
          by simp [Node.sets,a.length,b.length],by
            simp only [Node.sets,Node.level,List.mem_append,List.mem_map]
            rintro m (⟨u,hu,rfl⟩ | hm) i hi
            · simp [Nat.testBit_or,Nat.testBit_two_pow,show k ≠ i by omega,
                a.bounded u hu i (by omega)]
            · exact b.bounded m hm i (by omega),by
            intro i
            have nonempty : ∃ m, m ∈ y.sets := by
              have pos := h.2.2
              rw [a.length] at pos
              cases e : y.sets <;> simp_all
            simp only [Nat.testBit_or,Nat.testBit_two_pow,Bool.or_eq_true,decide_eq_true_eq,
              a.hits,b.hits,Node.sets,List.mem_append,List.mem_map]
            constructor
            · rintro ((rfl | ⟨m,hm,x⟩) | ⟨m,hm,x⟩)
              · obtain ⟨m,hm⟩ := nonempty
                exact ⟨_,.inl ⟨m,hm,rfl⟩,by simp [Nat.testBit_or,Nat.testBit_two_pow]⟩
              · exact ⟨_,.inl ⟨m,hm,rfl⟩,by simp [Nat.testBit_or,x]⟩
              · exact ⟨m,.inr hm,x⟩
            · rintro ⟨m,(⟨u,hu,rfl⟩ | hm),x⟩
              · simp [Nat.testBit_or,Nat.testBit_two_pow] at x
                exact .inl (x.imp_right fun t => ⟨u,hu,t⟩)
              · exact .inr ⟨m,hm,x⟩,
          branch_pairs a b h.1⟩
      else throw "Invalid event diagram branch"

def containing (a : Node) (bit : Nat) :
    M {c : Nat // c = (a.sets.filter (·.testBit bit)).length} := do
  if let some r := (← get).counts.get? (a,bit) then return r
  let r ← build a bit
  modify fun s => {s with counts := s.counts.insert (a,bit) r}
  return r
where
  build (a : Node) (bit : Nat) : M {c : Nat // c = (a.sets.filter (·.testBit bit)).length} := do
    match a with
    | .zero => return ⟨0,rfl⟩
    | .unit => return ⟨0,by simp [Node.sets]⟩
    | .fork _ k y n =>
      let b ← containing n bit
      if h : k = bit then
        let a ← analyze y
        return ⟨a.count+b.val,by
          simp [Node.sets,List.filter_map,Function.comp_def,Nat.testBit_or,
            Nat.testBit_two_pow,h,a.length,b.property]
          rw [List.filter_eq_self.mpr (by simp)]⟩
      else
        let a ← containing y bit
        return ⟨a.val+b.val,by
          simp [Node.sets,List.filter_map,Function.comp_def,Nat.testBit_or,
            Nat.testBit_two_pow,h,a.property,b.property]⟩

variable {a : Node}

def co (n : Summary a) (i j : Nat) := n.pairs.testBit (max i j * 64 + min i j)

theorem diagram_exact {f : Family} {s : Cache}
    (ok : ((diagram f).run s).map (fun r => r.1.val) = .ok a) (m : Nat) :
    m ∈ a.sets ↔ f.Has m := by
  cases h : (diagram f).run s with
  | error => simp [h,Except.map] at ok
  | ok r =>
    simp [h,Except.map] at ok
    subst a
    exact r.1.property m

theorem count_exact (n : Summary a) : a.sets.Nodup ∧ n.count = a.sets.length :=
  ⟨n.unique,n.length⟩

theorem live_exact {f : Family} (r : Sem f.Has) (n : Summary r.val) (i : Nat) :
    n.live.testBit i = true ↔ ∃ m, f.Has m ∧ m.testBit i = true := by
  simp only [n.hits,r.property]

theorem co_exact {f : Family} (r : Sem f.Has) (n : Summary r.val) {i j : Nat}
    (lt : j < i) (hi : i < 64) :
    co n i j = true ↔ ∃ m, f.Has m ∧ m.testBit i = true ∧ m.testBit j = true := by
  simp only [co,Nat.max_eq_left (Nat.le_of_lt lt),Nat.min_eq_right (Nat.le_of_lt lt),
    n.together i j lt hi,Both,r.property]

theorem containing_exact {bit c : Nat} {s : Cache}
    (ok : ((containing a bit).run s).map (fun r => r.1.val) = .ok c) (n : Summary a) :
    (a.sets.filter (·.testBit bit)).Nodup ∧
    c = (a.sets.filter (·.testBit bit)).length := by
  cases h : (containing a bit).run s with
  | error => simp [h,Except.map] at ok
  | ok r =>
    simp [h,Except.map] at ok
    exact ⟨n.unique.filter _,ok.symm.trans r.1.property⟩

/-- The same ranked inventory supplies the width bound for the packed
pair and the ordering checked by the VM monitor. -/
def strictPair (n : Summary a) (inv : Inventory) (i j : Fin inv.events.size) (lt : i < j) :
    {hit : Bool // hit = true ↔ Both a.sets j.val i.val ∧ Strict (inv.watch i) (inv.watch j)} :=
  ⟨co n j.val i.val,by
    have bound := Nat.lt_of_lt_of_le j.isLt inv.width
    rw [co,Nat.max_eq_left (Nat.le_of_lt lt),Nat.min_eq_right (Nat.le_of_lt lt),
      n.together _ _ lt bound,and_iff_left (strict_order inv i j lt)]⟩

def stats (n : Summary a) (inv : Inventory) : String := Id.run do
  let mut together := 0
  let size := inv.events.size
  for i in List.finRange size do
    for j in List.finRange i.val do
      let earlier : Fin size := ⟨j.val,Nat.lt_trans j.isLt i.isLt⟩
      if (strictPair n inv earlier i j.isLt).val then
        together := together + 1
  return s!"{n.count} sets, {together} strict, {size*(size-1)/2-together} exclusive"

def summarize (inv : Inventory) (linked : List String) (roots : Array (Root × Data)) : M (Array String) := do
  let events := inv.events
  let mut lines := #[]
  let mut all := Node.zero
  let mut exits : Std.HashMap String Node := {}
  for (r,xs) in roots do
    for b in xs do
      let id := (← diagram b.sets).val
      let n ← analyze id
      lines := lines.push s!"{r.scene}/{r.history} → {b.dest}: {stats n inv}"
      exits := exits.insert b.dest (← join id (exits.getD b.dest .zero) 65).val
      all := (← join id all 65).val
  let n ← analyze all
  unless n.live == 2^events.size-1 do throw "Missing joint trigger"
  for (dest,id) in exits.toList.mergeSort (fun a b => a.1 ≤ b.1) do
    lines := lines.push s!"joint {dest}: {stats (← analyze id) inv}"
  for h : i in [:events.size] do
    let a := events[i]
    if a.before || a.site == "seen166+129488" then
      let prior := (List.range i).filter fun j => co n i j
      let later := (List.range events.size).filter fun j => i < j && co n i j
      let label := if let some visit := a.visit.filter (fun _ => a.before) then
          s!"{visit} → {a.site}" else s!"{a.site}/{a.polarity}"
      let count ← containing all i
      lines := lines.push s!"{label}: {count.val} sets, {prior.length} earlier, {later.length} later"
    if a.site == "seen190+183140" then
      for dest in linked do
        let some id := exits[dest]? | throw s!"Missing linked exit {dest}"
        let on := (← containing id i).val
        lines := lines.push s!"DREAM → seen163 → {dest}: off {(← analyze id).count-on}, on {on}"
  return lines.push s!"all joint histories: {stats n inv}"

def verify (p : Compiled) (g : Graph) (air : Bool) (input : Lean.Json) : IO Unit := do
  let (inv,linked,roots) ← IO.ofExcept (certify p g air input)
  let (lines,_) ← IO.ofExcept ((summarize inv linked roots).run {})
  for line in lines do IO.println line

end KeyGuides.Joint.Report
