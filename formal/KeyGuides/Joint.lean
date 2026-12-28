import KeyGuides.Event
import KeyGuides.Episode

namespace KeyGuides.Joint
open Reduction
abbrev Obs := Observation.Event

/-- One Boolean residual per trigger. Reading answers backwards either
discharges an obligation, drops it or passes it to the preceding menu. -/
structure Rule where
  keep : Nat
  start : Nat
  finish : Nat
  grant : Nat
  deriving Inhabited

abbrev Rules := Required.Pick → Rule

def Rule.pending (r : Rule) (m : Nat) := (m &&& r.keep) ||| r.start
def Rule.emit (r : Rule) (m : Nat) := (m &&& r.finish) ||| r.grant

def prepend (rules : Rules) (e : Obs) (x : Nat × Nat) : Nat × Nat :=
  match e with
  | .answered id j =>
    let r := rules (id,j)
    (r.pending x.1,r.emit x.1 ||| x.2)
  | _ => x

/-- A symbolic union of exact sets. A branch selects one whole history,
so independent existential hits cannot be mixed. -/
inductive Family where
  | unit
  | add (digest : UInt64) (bits : Nat) (child : Family)
  | either (digest : UInt64) (left right : Family)
  deriving Inhabited

namespace Family
instance : Hashable Family where
  hash
    | .unit => 0
    | .add d .. | .either d .. => d

private def same : DecidableEq Family
  | .unit, .unit => isTrue rfl
  | .add d k x, .add e l y =>
    if h : d ≠ e then isFalse (by simp [h]) else
    letI := withPtrEqDecEq x y fun _ => same x y
    decidable_of_iff (d = e ∧ k = l ∧ x = y) (by simp)
  | .either d l r, .either e a b =>
    if h : d ≠ e then isFalse (by simp [h]) else
    letI := withPtrEqDecEq l a fun _ => same l a
    letI := withPtrEqDecEq r b fun _ => same r b
    decidable_of_iff (d = e ∧ l = a ∧ r = b) (by simp)
  | .unit, .add .. | .unit, .either .. | .add .., .unit | .add .., .either ..
  | .either .., .unit | .either .., .add .. => isFalse (by simp)

instance : DecidableEq Family := fun a b => withPtrEqDecEq a b fun _ => same a b

def Has : Family → Nat → Prop
  | .unit, k => k = 0
  | .add _ m f, k => ∃ x, f.Has x ∧ k = m ||| x
  | .either _ a b, k => a.Has k ∨ b.Has k

def union (a b : Family) := if a = b then a else either (hash (a,b)) a b
def put (m : Nat) (f : Family) := if m = 0 then f else add (hash (m,f)) m f

@[simp] theorem union_has (a b : Family) (k) : (union a b).Has k ↔ a.Has k ∨ b.Has k := by
  unfold union
  split <;> simp_all [Has]

@[simp] theorem put_has (m : Nat) (f : Family) (k) :
    (put m f).Has k ↔ ∃ x, f.Has x ∧ k = m ||| x := by
  unfold put
  split <;> simp_all [Has]
end Family

structure Bucket where
  dest : String
  pending : Nat
  sets : Family
  deriving DecidableEq

abbrev Data := List Bucket

def Has (xs : Data) (d : String) (x : Nat × Nat) :=
  ∃ b ∈ xs, (b.dest = d ∧ b.pending = x.1) ∧ b.sets.Has x.2

private def insert (b : Bucket) : Data → Data
  | [] => [b]
  | a::xs => if b.dest = a.dest ∧ b.pending = a.pending then
      {a with sets := a.sets.union b.sets}::xs else a::insert b xs

private theorem inserted (b : Bucket) (xs : Data) (d x) :
    Has (insert b xs) d x ↔ Has [b] d x ∨ Has xs d x := by
  induction xs with
  | nil => simp [insert,Has]
  | cons a xs ih =>
    rw [insert]
    split
    · rename_i h
      simp [Has,h.1,h.2]
      simp only [and_or_left,or_assoc,or_left_comm,or_comm]
    · simp [Has] at ih ⊢
      rw [ih]
      rw [or_left_comm]

def pack (xs : Data) := xs.foldr insert []

theorem packed (xs : Data) (d x) : Has (pack xs) d x ↔ Has xs d x := by
  induction xs with
  | nil => rfl
  | cons a xs ih =>
    change Has (insert a (pack xs)) d x ↔ _
    rw [inserted,ih]
    simp [Has]

-- Include the child row in the digest so comparing distinct score
-- rows never requires unfolding their entire common suffix.
def extend (child : Nat) (r : Rule) (b : Bucket) : Bucket :=
  let bits := r.emit b.pending
  ⟨b.dest,r.pending b.pending,.add (hash (child,b.pending,bits,b.sets)) bits b.sets⟩

def save := "seen241+415282"
def birdRow (g : Graph) (i : Nat) := g.roots[if g.heard.contains i then 4 else 3]!.row

def row (g : Graph) (rules : Rules) (get : Nat → Data) (i : Nat) (r : Required.Row) : Data :=
  if r.children.isEmpty then
    ⟨r.site,0,.unit⟩ :: (if r.site = save then get (birdRow g i) else [])
  else
    pack ((List.finRange r.children.size).flatMap fun j =>
      (get r.children[j]).map (extend r.children[j] (rules (r.site,j.val))))

def checked (g : Graph) (rules : Rules) (get : Nat → Data) :=
  Required.allLt g.rows.size fun i h => decide (get i = row g rules get i (g.rows[i]'h))

def derive (g : Graph) (rules : Rules) : Std.HashMap Nat Data :=
  let rec visit (fuel i : Nat) : StateM (Std.HashMap Nat Data) Unit := do
    if (← get).contains i then return
    let n+1 := fuel | return
    let some r := g.rows[i]? | return
    for c in r.children do visit n c
    if r.site == save then visit n (birdRow g i)
    let table ← get
    let xs := row g rules (fun j => table.getD j []) i r
    modify (·.insert i xs)
  (g.roots.forM fun r => visit g.rows.size r.row).run {} |>.2

variable {g : Graph} {rules : Rules} {table : Nat → Data} {p : Compiled}

private theorem menu_row {i d x} (ok : checked g rules table = true)
    (b : i < g.rows.size) (pos : 0 < g.rows[i].children.size) :
    Has (table i) d x ↔ ∃ j : Fin g.rows[i].children.size, ∃ y,
      Has (table g.rows[i].children[j]) d y ∧
      x = prepend rules (.answered g.rows[i].site j) y := by
  rw [of_decide_eq_true (Required.allLt_true ok i b (Nat.zero_le _)),row,
    if_neg (by simp [Array.isEmpty,Nat.ne_of_gt pos]),packed]
  have mem {n} (j : Fin n) : j ∈ List.finRange n := by
    exact List.mem_iff_getElem.mpr ⟨j.val,by simp,by simp [List.finRange]⟩
  simp only [Has,List.mem_flatMap,List.mem_map,mem,true_and]
  constructor
  · rintro ⟨_,⟨j,a,ha,rfl⟩,⟨eq,h⟩,hit⟩
    obtain ⟨k,hk,hx⟩ := hit
    exact ⟨j,(a.pending,k),⟨a,ha,⟨eq,rfl⟩,hk⟩,Prod.ext h.symm hx⟩
  · rintro ⟨j,⟨m,k⟩,⟨a,ha,⟨eq,rfl⟩,hk⟩,rfl⟩
    exact ⟨_,⟨j,a,ha,rfl⟩,⟨eq,rfl⟩,⟨k,hk,rfl⟩⟩

/-- An uninterrupted VM play. The optional continuation consumes the
actual DREAM save. Histories end just before the last returnmenu. -/
inductive Run (p : Compiled) (dest : String) : State → List Obs → Prop where
  | done {c s line} (fetch : p.program.fetch c = some ⟨line,.returnmenu⟩)
      (name : site p c line = dest) : Run p dest (state c [] s) []
  | auto {c ks s d rest t xs}
      (move : transition p.program (state c ks s) .advance = some (state d rest t))
      (tail : Run p dest (state d rest t) xs) :
      Run p dest (state c ks s) (Observation.events p (state c ks s) .advance ++ xs)
  | pick {c ks s line k n j xs} (fetch : p.program.fetch c = some ⟨line,.menu k n⟩)
      (legal : j < n) (tail : Run p dest (state (next c) ks (s.write k j)) xs) :
      Run p dest (state c ks s) (.beforeMenu (site p c line) :: .answered (site p c line) j :: xs)
  | link {c s line bird xs} (fetch : p.program.fetch c = some ⟨line,.returnmenu⟩)
      (name : site p c line = save) (entry : p.scenes.findIdx? (· == "seen163") = some bird)
      (tail : Run p dest (state ⟨bird,0⟩ [] (Replay.project s)) xs) :
      Run p dest (state c [] s) (.exit save :: .chapterLink save bird :: .enter bird :: xs)

def Real (p : Compiled) (rules : Rules) (s : State) (d : String) (x : Nat × Nat) :=
  ∃ es, Run p d s es ∧ x = es.foldr (prepend rules) (0,0)

private theorem row_exact {post q s}
    (ok : checked g rules table = true)
    (link : ∀ i r, (post i save).eval r = true →
      ∃ bird, p.scenes.findIdx? (· == "seen163") = some bird ∧
        ∀ d x, Has (table (birdRow g i)) d x ↔
          Real p rules (state ⟨bird,0⟩ [] (Replay.project r)) d x)
    (m : Matches p g.rows post q s) (d x) :
    Has (table q.2.2) d x ↔ Real p rules (state q.1 q.2.1 s) d x := by
  induction m generalizing x with
  | @advance c ks i s u rest t step _ _ ih =>
    have silent (xs : List Obs) :
        (Observation.events p (state c ks s) .advance ++ xs).foldr (prepend rules) (0,0) =
          xs.foldr (prepend rules) (0,0) := by
      cases f : p.program.fetch c with
      | none => simp [Observation.events,state,f]
      | some ins =>
        obtain ⟨line,op⟩ := ins
        cases op <;> simp [Observation.events,state,f,prepend]
    rw [ih]
    constructor
    · rintro ⟨xs,run,rfl⟩
      exact ⟨_,.auto step run,(silent xs).symm⟩
    · rintro ⟨_,run,eq⟩
      cases run with
      | done f | link f | pick f => simp [transition,state,f,execute,guard] at step
      | auto move tail =>
        rw [step] at move
        simp [state] at move
        obtain ⟨rfl,rfl,rfl⟩ := move
        exact ⟨_,tail,eq.trans (silent _)⟩
  | @menu c ks i s line k n f b name arity pos _ _ ih =>
    rw [menu_row ok b (by omega)]
    constructor
    · rintro ⟨j,y,h,rfl⟩
      obtain ⟨xs,run,rfl⟩ := (ih j j.isLt y).mp h
      rw [name]
      exact ⟨_,.pick f (arity ▸ j.isLt) run,rfl⟩
    · rintro ⟨_,run,rfl⟩
      cases run with
      | done fetch | link fetch => simp [f] at fetch
      | auto move => simp [transition,state,f,execute] at move
      | @pick _ _ _ _ _ _ j xs fetch legal tail =>
        simp [f] at fetch
        obtain ⟨rfl,rfl,rfl⟩ := fetch
        have hj := arity.symm ▸ legal
        exact ⟨⟨j,hj⟩,_,(ih j hj _).mpr ⟨xs,tail,rfl⟩,by rw [name]; rfl⟩
  | @exit c ks i s line f empty b name leaf pass =>
    subst ks
    have e := Array.isEmpty_iff_size_eq_zero.mpr leaf
    change Has (table i) d x ↔ _
    rw [of_decide_eq_true (Required.allLt_true ok i b (Nat.zero_le _)),row,if_pos e]
    constructor
    · rintro ⟨a,ha,h,hx⟩
      rcases List.mem_cons.mp ha with rfl | member
      · exact ⟨[],.done f (name.symm.trans h.1),Prod.ext h.2.symm hx⟩
      · split at member <;> try contradiction
        rename_i eq
        rw [eq] at pass
        obtain ⟨bird,entry,valid⟩ := link i s pass
        obtain ⟨xs,run,rfl⟩ := (valid d x).mp ⟨a,member,h,hx⟩
        exact ⟨_,.link f (name.symm.trans eq) entry run,rfl⟩
    · rintro ⟨_,run,rfl⟩
      cases run with
      | auto move => simp [transition,state,f,execute,guard] at move
      | pick fetch => simp [f] at fetch
      | done fetch hit =>
        simp [f] at fetch
        cases fetch
        exact ⟨_,List.mem_cons_self _ _,⟨name.trans hit,rfl⟩,rfl⟩
      | link fetch hit entry tail =>
        simp [f] at fetch
        subst_vars
        have eq := name.trans hit
        rw [eq] at pass
        obtain ⟨bird,found,valid⟩ := link i s pass
        rw [entry] at found
        cases found
        rw [if_pos eq]
        obtain ⟨a,ha,h,hx⟩ := (valid d _).mpr ⟨_,tail,rfl⟩
        exact ⟨a,List.mem_cons_of_mem _ ha,h,hx⟩

def closedPost : Post := fun _ id => .lit (id != save)

def chain (p : Compiled) (g : Graph) :=
  let bird := fun j => Thunk.mk fun _ => Formula.project Air.retained
    (precondition p g.rows closedPost g.roots[3]!.entry j).val
  let on := bird g.roots[4]!.row
  let off := bird g.roots[3]!.row
  fun i id => if id == save then
    Formula.fork 3 none (Air.handoff (g.heard.contains i) id)
      (if g.heard.contains i then on.get else off.get)
    else .lit true

theorem linked_exact {q s}
    (ok : checked g rules table = true)
    (entry : p.scenes.findIdx? (· == "seen163") = some g.roots[3]!.entry)
    (m : Matches p g.rows (chain p g) q s) (d x) :
    Has (table q.2.2) d x ↔ Real p rules (state q.1 q.2.1 s) d x := by
  apply row_exact ok _ m
  intro i r pass
  refine ⟨_,entry,?_⟩
  have bird : Matches p g.rows closedPost (⟨g.roots[3]!.entry,0⟩,[],birdRow g i) (Replay.project r) := by
    apply (precondition p g.rows closedPost _ _).property
    simp only [chain,Thunk.get,beq_self_eq_true,if_true,Formula.eval,Formula.combine,
      Bool.and_eq_true] at pass
    unfold birdRow
    rw [← Formula.project_eval Air.retained r _ (Replay.projected r)]
    cases h : g.heard.contains i <;> simpa only [h,↓reduceIte,Bool.false_eq_true] using pass.2
  exact row_exact ok (by simp [closedPost,Formula.eval]) bird

structure Watch where
  bit : Nat
  defaults : Nat
  site : String
  pass : Bool
  later : Obs → Bool
  visit : Option String

def Watch.trigger (w : Watch) := Observation.Event.tested w.site w.pass

structure Memory where
  zero : Bool := false
  one : Bool := false
  hit : Bool := false
  later : Bool := false
  visited : Bool := false
  bad : Bool := false
  -- Split the two paths through the backward jump in seen230.
  kitchen : Bool := false
  doll : Bool := false
  again : Bool := false
  second : Bool := false
  deriving DecidableEq, Hashable

def Watch.start (w : Watch) : Memory := {one := w.defaults.testBit w.bit}

def accept (m : Memory) (k : Nat) (x : Nat × Nat) :=
  x.2.testBit k || if x.1.testBit k then m.one else m.zero

def update (rules : Rules) (w : Watch) (m : Memory) (e : Obs) : Memory :=
  let hit := e == w.trigger
  let a := {m with
    hit := m.hit || hit, later := m.later || w.later e,
    bad := m.bad || (hit && (m.later || (w.visit.isSome && !m.visited)))}
  match e with
  | .beforeMenu id => {a with visited := m.visited || w.visit == some id}
  | .answered id j =>
    let r := rules (id,j)
    let eval := fun b => (b && r.finish.testBit w.bit) || r.grant.testBit w.bit ||
      if (b && r.keep.testBit w.bit) || r.start.testBit w.bit then m.one else m.zero
    {a with
      zero := eval false, one := eval true,
      kitchen := m.kitchen || id == "seen230+93886", doll := m.doll || id == "seen230+196096",
      again := m.again || Monitor.again id j, second := m.second || Monitor.second id}
  | _ => a

def spec (rules : Rules) (w : Watch) (initial : Store) : Monitor.Spec Memory where
  initial := initial
  start := w.start
  update := update rules w
  again := Memory.again
  second := Memory.second
  provenance m := if w.site == "seen190+183140" then Air.saved 12019 m.hit else .lit true
  boundary m id terminal := if terminal then m.zero == m.hit && !m.bad
    else !(m.kitchen && id == "seen230+93886" || m.doll && id == "seen230+196096")

variable {w : Watch} {initial : Store} {entry : Nat}

private theorem dual (es : List Obs) (m : Memory) :
    (es.foldl (update rules w) m).zero =
      accept m w.bit (es.foldr (prepend rules) (0,0)) := by
  induction es generalizing m with
  | nil => simp [accept]
  | cons e es ih =>
    rw [List.foldl_cons,ih,List.foldr_cons]
    cases e <;> try rfl
    simp [accept,prepend,Rule.emit,Rule.pending,Nat.testBit_or,Nat.testBit_and,update,
      Bool.or_assoc]
    split <;> simp_all only [Bool.false_eq_true,↓reduceIte,Bool.true_and,Bool.false_and,
      Bool.false_or,true_and,false_and,false_or,Bool.or_left_comm,Bool.or_assoc,Bool.or_comm]

private theorem flags (es : List Obs) (m : Memory) :
    let a := es.foldl (update rules w) m
    (a.hit = true ↔ m.hit = true ∨ w.trigger ∈ es) ∧
    (a.later = true ↔ m.later = true ∨ ∃ e ∈ es, w.later e = true) ∧
    (a.visited = true ↔ m.visited = true ∨ ∃ id, w.visit = some id ∧ .beforeMenu id ∈ es) ∧
    (m.bad = true → a.bad = true) := by
  induction es generalizing m with
  | nil => simp
  | cons e es ih =>
    simp only [List.foldl_cons]
    obtain ⟨h,l,v,b⟩ := ih (update rules w m e)
    refine ⟨h.trans ?_,l.trans ?_,v.trans ?_,fun bad => b ?_⟩
    · cases e <;> simp [update,or_assoc,eq_comm (a := w.trigger)]
    · cases e <;> simp [update,or_assoc]
    · cases e <;> simp [update,and_or_left,exists_or,or_assoc]
    · cases e <;> simp [update,bad]

theorem bird_history {xs c r line}
    (safe : Monitor.check p (spec rules w initial) entry = true)
    (anchor : w.site = "seen190+183140")
    (path : Observation.History p (state ⟨entry,0⟩ [] initial) (state c [] r) xs)
    (fetch : p.program.fetch c = some ⟨line,.returnmenu⟩)
    (exit : site p c line = save) :
    r.read 12019 = 1 ↔ w.trigger ∈ xs := by
  have saved := ((Monitor.prefix_safe safe (path.project (update rules w) w.start)).at_exit fetch).2 exit
  simp only [spec,anchor,beq_self_eq_true,if_true] at saved
  rw [Air.saved_pick_iff saved,(flags (rules := rules) (w := w) xs w.start).1]
  simp [Watch.start]

private theorem finish {d s es} (run : Run p d s es)
    (q : Monitor.Spec Memory) {m}
    (path : Observation.Prefix p q.update q.start (state ⟨entry,0⟩ [] q.initial) s m)
    (ok : Monitor.check p q entry = true) :
    q.boundary (es.foldl q.update m) d true = true := by
  induction run generalizing m with
  | done f name =>
    rw [List.foldl_nil,← name]
    exact ((Monitor.prefix_safe ok path).at_exit f).1
  | auto move _ ih =>
    rw [List.foldl_append]
    exact ih (.move (a := .advance) path (by simp [Observation.step,move]))
  | @pick c ks s line k n j xs f legal _ ih =>
    exact ih (.move (a := .choose j)
      (es := [.beforeMenu (site p c line),.answered (site p c line) j]) path
      (by simp [Observation.step,Observation.events,transition,state,f,execute,guard,legal]))
  | @link c s line birdIdx xs f name bird _ ih =>
    have h := Observation.Prefix.link (entry := birdIdx) (t := {cursor := none, regs := s}) path (by
      simp [Observation.step,Observation.events,transition,state,f,execute,guard,name,save]) bird
    exact ih h

def mask (defaults : Nat) (x : Nat × Nat) := x.2 ||| (x.1 &&& defaults)

def Ordered (w : Watch) (es : List Obs) :=
  ∀ a b, es = a ++ w.trigger :: b →
    (∀ e ∈ a, w.later e = false) ∧
    (∀ id, w.visit = some id → .beforeMenu id ∈ a)

theorem physical {d es} (safe : Monitor.check p (spec rules w initial) entry = true)
    (start : w.later (.enter entry) = false)
    (run : Run p d (state ⟨entry,0⟩ [] initial) es) :
    ((mask w.defaults (es.foldr (prepend rules) (0,0))).testBit w.bit = true ↔
      w.trigger ∈ es) ∧ Ordered w es := by
  have ok := finish run _ (.enter rfl) safe
  have init : update rules w w.start (.enter entry) = w.start := by
    simp [update,Watch.start,Watch.trigger,start]
  simp only [spec,init,if_true,Bool.not_true,Bool.false_or,Bool.and_eq_true,beq_iff_eq,
    Bool.not_eq_true'] at ok
  constructor
  · rw [dual] at ok
    have eq := (flags (rules := rules) (w := w) es w.start).1
    rw [← ok.1] at eq
    simpa [mask,Nat.testBit_or,Nat.testBit_and,accept,Watch.start] using eq
  · intro a b eq
    subst es
    rw [List.foldl_append,List.foldl_cons] at ok
    have f := flags (rules := rules) (w := w) a w.start
    have clean := (flags (rules := rules) (w := w) b
      (update rules w (a.foldl (update rules w) w.start) w.trigger)).2.2.2
    rw [ok.2] at clean
    simp [update,Watch.trigger] at clean
    constructor
    · intro e mem
      exact Bool.eq_false_iff.mpr fun h => Bool.false_ne_true
        (clean.2.1.symm.trans (f.2.1.mpr (.inr ⟨e,mem,h⟩)))
    · intro id visit
      have seen := clean.2.2 (by simp [visit])
      simpa [Watch.start,visit] using f.2.2.1.mp seen

def family (xs : Data) (defaults : Nat) :=
  pack (xs.map fun b => {b with pending := 0, sets := b.sets.put (b.pending &&& defaults)})

def Attains (xs : Data) (defaults : Nat) (d : String) (bits : Nat) :=
  Has (family xs defaults) d (0,bits)

theorem vm_exact {i d bits defaults}
    (base : ∀ d x, Has (table i) d x ↔ Real p rules (state ⟨entry,0⟩ [] initial) d x) :
    Attains (table i) defaults d bits ↔
      ∃ es, Run p d (state ⟨entry,0⟩ [] initial) es ∧
        bits = mask defaults (es.foldr (prepend rules) (0,0)) := by
  rw [Attains,family,packed]
  constructor
  · rintro ⟨_,mem,h,hit⟩
    obtain ⟨a,ha,rfl⟩ := List.mem_map.mp mem
    obtain ⟨k,hk,eq⟩ := (Family.put_has _ _ _).mp hit
    obtain ⟨es,run,he⟩ := (base d (a.pending,k)).mp ⟨a,ha,⟨h.1,rfl⟩,hk⟩
    exact ⟨es,run,by rw [← he,mask,Nat.or_comm]; exact eq⟩
  · rintro ⟨es,run,rfl⟩
    obtain ⟨a,ha,⟨h,eq⟩,hit⟩ := (base d _).mpr ⟨es,run,rfl⟩
    exact ⟨_,List.mem_map.mpr ⟨a,ha,rfl⟩,⟨h,rfl⟩,(Family.put_has _ _ _).mpr
      ⟨_,hit,by simp [mask,eq,Nat.or_comm]⟩⟩

def rootCheck (p : Compiled) (g : Graph) (air : Bool) (r : Root) (initial : Store) :=
  (!air || p.scenes.findIdx? (· == "seen163") == some g.roots[3]!.entry) &&
    Reduction.check p g.rows r.entry r.row initial (if air then chain p g else closedPost)

/-- One quantifier over the play, outside the entire inventory. Any
predicate on the declared hits (including an exact set with negative
bits) can be queried without mixing witnesses. -/
theorem joint_iff {air r d defaults} (inventory : List Watch)
    (query : (Watch → Prop) → Prop)
    (ok : checked g rules table = true)
    (root : rootCheck p g air r initial = true)
    (valid : ∀ w ∈ inventory, w.defaults = defaults ∧ w.later (.enter r.entry) = false ∧
      Monitor.check p (spec rules w initial) r.entry = true) :
    (∃ k, Attains (table r.row) defaults d k ∧
      query (fun w => w ∈ inventory ∧ k.testBit w.bit = true)) ↔
    ∃ es, Run p d (state ⟨r.entry,0⟩ [] initial) es ∧
      query (fun w => w ∈ inventory ∧ w.trigger ∈ es) := by
  have base : ∀ d x, Has (table r.row) d x ↔ Real p rules (state ⟨r.entry,0⟩ [] initial) d x := by
    obtain ⟨bird,pass⟩ := Bool.and_eq_true_iff.mp root
    have m := check_sound pass
    cases air
    · exact row_exact ok (post := closedPost) (by simp [closedPost,Formula.eval]) m
    · simp at bird
      exact linked_exact ok bird m
  have eq {es} (run : Run p d (state ⟨r.entry,0⟩ [] initial) es) :
      (fun w => w ∈ inventory ∧ (mask defaults (es.foldr (prepend rules) (0,0))).testBit w.bit = true) =
      (fun w => w ∈ inventory ∧ w.trigger ∈ es) := by
    funext w
    apply propext
    by_cases h : w ∈ inventory
    · obtain ⟨same,start,safe⟩ := valid w h
      rw [← same,(physical safe start run).1]
    · simp [h]
  constructor
  · rintro ⟨k,h,q⟩
    obtain ⟨es,run,rfl⟩ := (vm_exact base).mp h
    exact ⟨es,run,eq run ▸ q⟩
  · rintro ⟨es,run,q⟩
    exact ⟨_,(vm_exact base).mpr ⟨es,run,rfl⟩,(eq run).symm ▸ q⟩

theorem pair_iff {i d} (a b : Watch) (same : b.defaults = a.defaults)
    (base : ∀ d x, Has (table i) d x ↔ Real p rules (state ⟨entry,0⟩ [] initial) d x)
    (sa : Monitor.check p (spec rules a initial) entry = true)
    (sb : Monitor.check p (spec rules b initial) entry = true)
    (ea : a.later (.enter entry) = false) (eb : b.later (.enter entry) = false) :
    (∃ k, Attains (table i) a.defaults d k ∧ k.testBit a.bit = true ∧ k.testBit b.bit = true) ↔
    ∃ es, Run p d (state ⟨entry,0⟩ [] initial) es ∧ a.trigger ∈ es ∧ b.trigger ∈ es := by
  constructor
  · rintro ⟨k,h,x,y⟩
    obtain ⟨es,run,rfl⟩ := (vm_exact base).mp h
    rw [← same] at y
    exact ⟨es,run,(physical sa ea run).1.mp x,(physical sb eb run).1.mp y⟩
  · rintro ⟨es,run,x,y⟩
    refine ⟨_,(vm_exact base).mpr ⟨es,run,rfl⟩,(physical sa ea run).1.mpr x,?_⟩
    rw [← same]
    exact (physical sb eb run).1.mpr y

/-- The exclusions preceding a stand-alone pick leave a positive
residual until explicitly cancelled. All guesses are checked on the VM. -/
def defaultOn (a : Event.Candidate) := a.exclude.isSome && a.visit.isNone

/-- A skipped intermediate pick also cancels the residual. Infer bypasses
from the menu DAG, then let the VM reject any unsound proposal. -/
def bypasses (g : Graph) (events : Array Event.Candidate) :
    Std.HashSet (Required.Pick × Nat) := Id.run do
  let t := Episode.derive g.rows
  let mut out : Std.HashSet (Required.Pick × Nat) := {}
  for h : k in [:events.size] do
    let a := events[k]
    let required := a.prior.tail ++ (if a.visit.isSome && !a.prior.isEmpty then [a.pick] else [])
    for (id,_) in required do
      let bit := t.bit id
      for h : i in [:g.rows.size] do
        let row := g.rows[i]
        if row.site == id || !(t.get i).sites.testBit bit then continue
        for h : j in [:row.children.size] do
          if !(t.get row.children[j]).sites.testBit bit then
            out := out.insert ((row.site,j),k)
  return out

def compileRule (skip : Std.HashSet (Required.Pick × Nat)) (events : Array Event.Candidate) (pick : Required.Pick) : Rule := Id.run do
  let mut r : Rule := default
  for h : k in [:events.size] do
    let a := events[k]
    let bit := 2 ^ k
    if a.exclude == some pick then continue
    if skip.contains (pick,k) then continue
    let first := a.prior.head?.getD a.pick
    if a.visit == some pick.1 then r := {r with start := r.start ||| bit}
    else if a.pick.1 == pick.1 then
      if pick == a.pick then
        if a.visit.isNone then
          if a.prior.isEmpty && !defaultOn a then r := {r with grant := r.grant ||| bit}
          else r := {r with start := r.start ||| bit}
        else if a.prior.isEmpty then r := {r with finish := r.finish ||| bit}
        else r := {r with keep := r.keep ||| bit}
    else if first.1 == pick.1 then
      if first == pick then r := {r with finish := r.finish ||| bit}
    else if !(a.prior.any fun p => p.1 == pick.1 && p != pick) then
      r := {r with keep := r.keep ||| bit}
  return r

def compileRules (g : Graph) (events : Array Event.Candidate) : Std.HashMap Required.Pick Rule := Id.run do
  let skip := bypasses g events
  let mut m : Std.HashMap Required.Pick Rule := {}
  for r in g.rows do
    for j in [:r.children.size] do
      let pick := (r.site,j)
      if !m.contains pick then m := m.insert pick (compileRule skip events pick)
  return m

private def rank (a : Event.Candidate) : Nat :=
  -- The second pass through seen230 reaches the lower offset last.
  if a.site == "seen230+144368" then 230999999 else
  let parts := a.site.splitOn "+"
  let scene := parts.headD ""
  (if ["seen163","seen203","seen233"].contains scene then 1000 else 0) * 1000000 +
    ((scene.drop 4).toNat?).getD 0 * 1000000 + ((parts[1]?.getD "").toNat?).getD 0

def trigger (a : Event.Candidate) : Obs := .tested a.site a.polarity

structure Inventory where
  events : Array Event.Candidate
  index : Std.HashMap Obs Nat
  defaults : Nat
  width : events.size ≤ 64
  ranked : ∀ i : Fin events.size, index[trigger events[i]]? = some i.val

def Inventory.watch (inv : Inventory) (i : Fin inv.events.size) : Watch :=
  let a := inv.events[i]
  ⟨i,inv.defaults,a.site,a.polarity,fun e =>
    match e with
    | .chapterLink .. => a.site == "seen190+183140"
    | _ => (inv.index[e]?).any (· > i.val),
    if a.before then a.visit else none⟩

/-- Every occurrence of the lower-ranked trigger precedes every occurrence
of the higher-ranked one, even if a physical test repeats. -/
def Strict (a b : Watch) :=
  a.trigger ≠ b.trigger ∧ ∀ es, Ordered a es →
    ∀ pre post, es = pre ++ a.trigger :: post → b.trigger ∉ pre

theorem strict_order (inv : Inventory) (i j : Fin inv.events.size) (lt : i < j) :
    Strict (inv.watch i) (inv.watch j) := by
  have rank (u : Fin inv.events.size) :
      inv.index[(inv.watch u).trigger]? = some u.val := inv.ranked u
  constructor
  · intro eq
    have h := rank i
    rw [eq,rank j] at h
    exact (Nat.ne_of_lt lt) (Option.some.inj h.symm)
  · intro es ordered pre post eq mem
    have bad := (ordered pre post eq).1 _ mem
    change (inv.index[(inv.watch j).trigger]?).any (· > i.val) = false at bad
    rw [rank j] at bad
    simp [show i.val < j.val from lt] at bad

private def inventory (events : Array Event.Candidate) : Except String Inventory := do
  if hw : events.size ≤ 64 then
    let mut defaults := 0
    let mut index : Std.HashMap Obs Nat := {}
    for h : i in [:events.size] do
      let a := events[i]
      if defaultOn a then defaults := defaults ||| 2 ^ i
      if index.contains (trigger a) then throw s!"Duplicate joint trigger {a.site}/{a.polarity}"
      if a.before && a.visit.isNone then throw s!"Missing prerequisite visit {a.id}"
      index := index.insert (trigger a) i
    if hr : ∀ i : Fin events.size, index[trigger events[i]]? = some i.val then
      return ⟨events,index,defaults,hw,hr⟩
    else throw "Invalid trigger ranks"
  else throw "Joint event inventory exceeds 64 bits"

def certify (p : Compiled) (g : Graph) (air : Bool) (input : Lean.Json) :
    Except String (Inventory × List String × Array (Root × Data)) := do
  let raw : Array Event.Candidate ← Lean.fromJson? input
  let inv ← inventory (raw.qsort fun a b => compare (rank a) (rank b) == .lt)
  let events := inv.events
  let compiled := compileRules g events
  let rules : Rules := fun pick => compiled.getD pick default
  let rows := derive g rules
  let table := fun i => rows.getD i []
  unless checked g rules table do throw "Inconsistent joint event table"
  let mut result := #[]
  for r in g.roots do
    -- Both bird roots enter through the actual save in row_exact.
    if r.scene == "seen163" then continue
    let initial := if air then {} else Kanon.initial r.history
    unless rootCheck p g air r initial do throw "Joint event root"
    for i in List.finRange events.size do
      let a := events[i]
      let w := inv.watch i
      unless !w.later (.enter r.entry) && Monitor.check p (spec rules w initial) r.entry do
        throw s!"Joint event mismatch {r.scene}/{r.history} {a.id}"
    result := result.push (r,family (table r.row) inv.defaults)
  let linked := if air then
      ((table g.roots[3]!.row ++ table g.roots[4]!.row).map Bucket.dest).eraseDups
    else []
  return (inv,linked,result)

end KeyGuides.Joint
