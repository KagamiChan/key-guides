import KeyGuides.Monitor

namespace KeyGuides.Kanon.Score
open Reduction Observation

abbrev Inputs := Std.HashMap String (List Int)

structure Policy where
  routine : Nat
  gains : Std.HashMap String Int
  inputs : Inputs

inductive Phase where
  | settled
  | gap (amount : Int)
  | caller (id : String)
  | inside
  deriving DecidableEq

def phase (p : Compiled) (routine : Nat) (c : Cursor) : Phase :=
  match p.program.fetch c with
  | some ⟨_,.set 6005 (.bin .add (.read 6005) (.lit d))⟩ => .gap d
  | some ⟨line,.call dst⟩ =>
    if dst.scene == routine then .caller (site p c line) else .settled
  | some ⟨_,.menu ..⟩ | some ⟨_,.returnmenu⟩ => .settled
  | _ => if c.scene == routine then .inside else .settled

structure Count where
  total : Int := 0
  calls : Nat := 0
  deriving DecidableEq, Hashable

def update (q : Policy) (m : Count) : Event → Count
  | .wrote id => {m with total := m.total + q.gains[id]?.getD 0}
  | .returned scene => if scene == q.routine then {m with calls := m.calls+1} else m
  | _ => m

/-- Count actual returns, including the saturated arm that writes nothing. -/
theorem completed (q : Policy) (xs : List Event) (m : Count) :
    (xs.foldl (update q) m).calls = m.calls + xs.count (.returned q.routine) := by
  induction xs generalizing m with
  | nil => simp
  | cons e xs ih =>
    rw [List.foldl_cons,ih,List.count_cons]
    cases e <;> simp [update]
    split <;> simp_all <;> omega

def adjustment : Phase → Int
  | .gap d => d
  | .caller _ | .inside => -3
  | .settled => 0

def equal (k : Slot) (v : Int) := assertion (.bin .eq (.read k) (.lit v))

/-- The total is a specialization hint. Every equality is checked against
the concrete store before it can simplify downstream obligations. -/
def checks (inputs : Inputs) (m : Count) (ph : Phase) : List Formula :=
  let rem := m.total - 3 * m.calls + adjustment ph
  let value : Int := min 6 m.calls
  let legal := match ph with
    | .caller id => (inputs[id]?.getD []).contains value
    | _ => true
  [.lit (legal && 0 ≤ rem && rem ≤ 5 && 0 ≤ m.total && m.total ≤ 21 && m.calls ≤ 7),
   equal 6002 rem, equal 6005 m.total,
   if ph == .inside then bounded 6003 6 else equal 6003 value]

def spec (p : Compiled) (q : Policy) (h : Nat) : Monitor.Spec Count where
  initial := initial h
  start := {}
  update := update q
  again := fun _ => false
  second := fun _ => false
  inspect := fun m c => checks q.inputs m (phase p q.routine c)

def Bounds (s : Store) (n : Nat) :=
  (0 ≤ s.read 6002 ∧ s.read 6002 ≤ 5) ∧ (0 ≤ s.read 6003 ∧ s.read 6003 ≤ 6) ∧
  (0 ≤ s.read 6005 ∧ s.read 6005 ≤ 21) ∧ n ≤ 7

variable {p : Compiled} {q : Policy} {entry h : Nat} {c : Cursor} {ks : List Cursor}
  {s : Store} {xs : List Event}

def Start (entry h : Nat) := state ⟨entry,0⟩ [] (initial h)

theorem conservation
    (ok : Monitor.check p (spec p q h) entry = true)
    (path : History p (Start entry h) (state c ks s) xs) :
    let n := xs.count (.returned q.routine)
    let ph := phase p q.routine c
    Bounds s n ∧
    s.read 6005 + adjustment ph = s.read 6002 + 3 * n ∧
    (ph ≠ .inside → s.read 6003 = min 6 (n : Int)) ∧
    (∀ id, ph = .caller id → s.read 6003 ∈ q.inputs[id]?.getD []) := by
  have a := (Monitor.prefix_safe ok (path.project (update q) {})).inspected
  simp only [Monitor.Inspected,spec,checks,List.forall_mem_cons,List.not_mem_nil,
    false_implies, implies_true, and_true,completed,Nat.zero_add] at a
  generalize (xs.foldl (update q) {}).total = t at a
  generalize phase p q.routine c = ph at *
  cases ph <;> simp [equal,assertion,bounds,Formula.eval,Formula.combine,Expr.eval,truth,
    adjustment,Bounds] at a ⊢ <;> try omega
  obtain ⟨⟨⟨⟨⟨⟨mem,_⟩,_⟩,_⟩,_⟩,_⟩,_,_,eq⟩ := a
  rw [eq]
  exact ⟨by omega,by omega,rfl,mem⟩

theorem settled
    (ok : Monitor.check p (spec p q h) entry = true)
    (path : History p (Start entry h) (state c ks s) xs)
    (atRest : phase p q.routine c = .settled) :
    let n := xs.count (.returned q.routine)
    s.read 6005 = s.read 6002 + 3 * n ∧ s.read 6003 = min 6 (n : Int) := by
  have a := conservation ok path
  simp [atRest,adjustment] at a
  exact ⟨a.2.1,a.2.2⟩

theorem boundary {line k n : Nat}
    (ok : Monitor.check p (spec p q h) entry = true)
    (path : History p (Start entry h) (state c ks s) xs)
    (fetch : p.program.fetch c = some ⟨line,.menu k n⟩ ∨
      p.program.fetch c = some ⟨line,.returnmenu⟩) :
    let calls := xs.count (.returned q.routine)
    s.read 6005 = s.read 6002 + 3 * calls ∧ s.read 6003 = min 6 (calls : Int) :=
  settled ok path (by rcases fetch with f|f <;> simp [phase,f])

/-- Compose the real call instruction with the certified cascade. -/
theorem caller_return {line routine : Nat} {v : Int}
    (fetch : p.program.fetch c = some ⟨line,.call ⟨routine,0⟩⟩)
    (input : s.read 6003 = v)
    (cascade : (progress p ⟨routine,0⟩ v (min (v+1) 6) 32).isSome = true) :
    Returns p (next c) ks (min (v+1) 6) (state c ks s) ∧
    (min (v+1) 6 = 6 ↔ 5 ≤ v) := by
  obtain ⟨proof,_⟩ := Option.isSome_iff_exists.mp cascade
  exact ⟨.more (by simp [transition,state,fetch,execute]) (proof.down s _ _ input),by omega⟩

theorem history_of_reachable {t : State}
    (run : Reachable p.program (Start entry h) t) :
    ∃ log, History p (Start entry h) t log := by
  induction run with
  | refl => exact ⟨_,.enter rfl⟩
  | @step s t a _ move ih =>
    obtain ⟨_,prior⟩ := ih
    exact ⟨_,.move (a := a) (es := events p s a) prior (by simp [step,move])⟩

/-- Candidate prefixes are replayed from the admitted root. A missing
candidate cannot discharge a negative claim. -/
def search {start : State} (test : State → Bool) (run : Replay.Run p start)
    (picks : List Required.Pick) : Nat → Option {r : Replay.Run p start // test r.now = true}
  | 0 => none
  | fuel+1 => do
    if ok : test run.now = true then return ⟨run,ok⟩
    let c ← run.now.cursor
    let ins ← p.program.fetch c
    match ins.op with
    | .menu .. =>
      let (_,j) :: rest := picks | none
      search test (← (run.take (.choose j)).toOption) rest fuel
    | _ => search test (← (run.take .advance).toOption) picks fuel

def atCaller (p : Compiled) (routine : Nat) (id : String) (v : Int) (t : State) :=
  t.cursor.any (fun c => phase p routine c == .caller id) && t.regs.read 6003 == v

def witness (p : Compiled) (entry h : Nat) (test : State → Bool)
    (prior : List Required.Pick) :=
  search (p := p) (start := Start entry h) test ⟨_,.refl⟩ prior.reverse
    (2 * p.program.foldl (fun n code => n + code.size) 0)

def peak (p : Compiled) (q : Policy) (final : Bool) (t : State) :=
  t.cursor.any (fun c => phase p q.routine c == .settled) &&
  if final then t.regs.read 6005 == 21 && t.regs.read 6002 == 0 else t.regs.read 6002 == 5

theorem sharp {prior : List Required.Pick} {final : Bool}
    (ok : Monitor.check p (spec p q h) entry = true)
    (hit : (witness p entry h (peak p q final) prior).isSome = true) :
    ∃ c ks s log, History p (Start entry h) (state c ks s) log ∧
      phase p q.routine c = .settled ∧
      (if final then s.read 6005 = 21 ∧ s.read 6003 = 6 ∧ log.count (.returned q.routine) = 7
       else s.read 6002 = 5) := by
  obtain ⟨⟨⟨⟨_|c,ks,r⟩,run⟩,good⟩,_⟩ := Option.isSome_iff_exists.mp hit
  · simp [peak] at good
  obtain ⟨log,path⟩ := history_of_reachable (p := p) run
  simp [peak] at good
  refine ⟨c,ks,r,log,path,good.1,?_⟩
  have law := settled ok (c := c) (ks := ks) (s := r) path good.1
  cases final <;> simp_all <;> omega

def witnessed (p : Compiled) (q : Policy) (entry h : Nat) (seen : Replay.Seen) (id : String) :=
  (q.inputs[id]?.getD []).all fun v =>
    (witness p entry h (atCaller p q.routine id v) (seen.calls[(h,id,v)]?.getD [])).isSome

theorem caller_exact {seen : Replay.Seen} {id : String}
    (ok : Monitor.check p (spec p q h) entry = true)
    (hits : witnessed p q entry h seen id = true) (v : Int) :
    v ∈ q.inputs[id]?.getD [] ↔
      ∃ t, Reachable p.program (Start entry h) t ∧ atCaller p q.routine id v t = true := by
  constructor
  · intro mem
    obtain ⟨r,_⟩ := Option.isSome_iff_exists.mp (List.all_eq_true.mp hits v mem)
    exact ⟨_,r.val.reached,r.property⟩
  · rintro ⟨⟨_|c,ks,r⟩,run,hit⟩
    · simp [atCaller] at hit
    simp [atCaller] at hit
    obtain ⟨log,path⟩ := history_of_reachable (p := p) run
    rw [← hit.2]
    exact (conservation ok (c := c) (ks := ks) (s := r) path).2.2.2 id hit.1

/-- All score writers are classified, including unreachable instructions.
The two halves of each pair must be physical fallthrough neighbors. -/
def inventory (rows : Array Row) : Except String (Std.HashMap String Int × Array String) := do
  let mut gains : Std.HashMap String Int := {}
  let mut paired := 0
  let mut calls := #[]
  let mut subs := 0
  let mut awards := #[]
  for row in rows do
    match row.op with
    | .set 6002 (.bin .add (.read 6002) (.lit d)) =>
      let some after := rows.find? (·.loc == row.fall) | throw "Missing score pair"
      if d > 0 then
        unless after.op == .set 6005 (.bin .add (.read 6005) (.lit d)) do throw "Unequal gain"
        paired := paired+1
      else
        unless d == -3 && after.op == .call ⟨"seen500",0⟩ do throw "Unpaired subtraction"
        subs := subs+1
    | .set 6005 (.bin .add (.read 6005) (.lit d)) =>
      gains := gains.insert row.loc.key d
    | .set 6003 (.lit n) =>
      unless row.loc.scene == "seen500" do throw "Foreign award"
      awards := awards.push (row.loc.pc,n)
    | .set k _ | .menu k _ =>
      if [6002,6003,6005].contains k then throw "Unknown score writer"
    | .call dst =>
      if dst.scene == "seen500" then calls := calls.push row.loc.key
    | _ => pure ()
  unless paired == 18 && gains.size == paired && subs == 12 && calls.size == subs &&
      awards == (Array.range 6).map (fun i => (74+52*i,Int.ofNat (i+1))) do
    throw "Changed score inventory"
  return (gains,calls)

def verify (p : Compiled) (g : Graph) (rows : Array Row) (seen : Replay.Seen) :
    Except String (Array (String × List Int)) := do
  let some routine := p.scenes.findIdx? (· == "seen500") | throw "Missing seen500"
  let (gains,sites) ← inventory rows
  let table := sites.map fun id =>
    (id,((List.range 7).map Int.ofNat).filter fun v => seen.calls.contains (0,id,v))
  let q : Policy := ⟨routine,gains,Std.HashMap.ofList table.toList⟩
  for root in g.roots do
    let some last := sites.find? (fun id => seen.calls.contains (root.history,id,6))
      | throw "No saturated call"
    unless (witness p root.entry root.history (peak p q false) (seen.peak[root.history]?.getD [])).isSome &&
      (witness p root.entry root.history (peak p q true) (seen.calls[(root.history,last,(6 : Int))]?.getD [])).isSome do
      throw "Score maximum not attained"
    for id in sites do
      unless witnessed p q root.entry root.history seen id do
        throw s!"Missing score witness {id}/{root.history}"
    unless Monitor.check p (spec p q root.history) root.entry do
      throw s!"Invalid score or incomplete caller inventory for history {root.history}: {table}"
  return table

end KeyGuides.Kanon.Score
