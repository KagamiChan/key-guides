import KeyGuides.Dispatch

namespace KeyGuides.Replay
open Reduction

/-- Cached prefixes retain a proof of origin. Extending a sibling never depends
on a store reconstructed from the (deliberately lossy) planner quotient. -/
structure Run (p : Compiled) (start : State) where
  now : State
  reached : Reachable p.program start now

variable {p : Compiled} {start : State}

def Run.take (r : Run p start) (a : Action) : Except String (Run p start) :=
  match h : transition p.program r.now a with
  | none => .error "Rejected VM action"
  | some t => .ok ⟨t,.step r.reached h⟩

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

def Run.label (r : Run p start) : Option String := do
  let c ← r.now.cursor
  let ⟨line,.test e _⟩ ← p.program.fetch c | none
  return arm (site p c line) (e.eval r.now.regs != 0)

theorem witnessed {r : Run p start} {id} (h : r.label = some id) :
    Guard.Fires p id start := by
  cases pos : r.now.cursor <;> simp [Run.label,pos] at h
  rename_i c
  cases f : p.program.fetch c <;> simp [f] at h
  rename_i ins
  obtain ⟨l,op⟩ := ins
  cases op <;> simp at h
  exact ⟨_,r.reached,_,_,_,_,pos,f,h.symm⟩

def project (s : Store) : Store :=
  (List.range 69).foldl (fun t i => t.write (12001+i) (s.read (12001+i))) {}

theorem projected (s : Store) (k : Nat) :
    (project s).read k = if 12001 ≤ k && k ≤ 12069 then s.read k else 0 := by
  suffices ∀ n, ((List.range n).foldl (fun (t : Store) i =>
      t.write (12001+i) (s.read (12001+i))) {}).read k =
      if 12001 ≤ k ∧ k < 12001+n then s.read k else 0 by
    rw [project,this]
    simp only [Bool.and_eq_true,decide_eq_true_eq]
    split <;> split <;> first | rfl | omega
  intro n
  induction n with
  | zero => rw [if_neg (by omega)]; rfl
  | succ n ih =>
    rw [List.range_succ,List.foldl_append,List.foldl_cons,List.foldl_nil,Store.read_write,ih]
    split
    · subst k; rw [if_pos (by omega)]
    · rename_i ne
      simp only [← Nat.add_assoc, Nat.lt_succ_iff, show k ≤ 12001+n ↔ k < 12001+n from
        ⟨fun h => Nat.lt_of_le_of_ne h ne, Nat.le_of_lt⟩]

/-- Intersections and unions only nominate literals for the independent
universal checker. A missing sample never certifies an exclusion. -/
structure Sample where
  every : Nat
  somePick : Nat
  entry : String

def Sample.linked (s : Sample) : Bool := s.entry == "seen163"

/-- Keep raw return addresses alongside the dense replay. Two jumps to
the same compiled cursor can traverse different skipped records. -/
inductive RawReach (rows : Array Row) (origin : Machine Loc) : Machine Loc → Prop where
  | refl : RawReach rows origin origin
  | step {c ks regs a r t}
      (path : RawReach rows origin ⟨some c,ks,regs⟩)
      (fetch : SourceSim.fetch rows c = some r)
      (move : execute ⟨some c,ks,regs⟩ r.fall r.op a = some t) :
      RawReach rows origin t

theorem RawReach.lower {rows origin now} (ok : SourceSim.check rows p = true)
    (path : RawReach rows origin now) :
    let f := address rows p.scenes
    Reachable p.program (SourceSim.lower f origin) (SourceSim.lower f now) := by
  induction path with
  | refl => exact .refl
  | @step c ks regs a r t _ fetch move ih =>
    exact .step ih (a := a) (by rw [SourceSim.step ok fetch,move]; rfl)

structure Fetch (rows : Array Row) where
  start : Loc
  row : Row
  correct : SourceSim.fetch rows start = some row

abbrev Index (rows : Array Row) := Std.HashMap Loc (Fetch rows)

def index (rows : Array Row) : Index rows := Id.run do
  let mut out : Index rows := {}
  for r in rows do
    let targets := match r.op with
      | .test _ d | .jump d | .call d => [d]
      | _ => []
    for loc in r.fall :: ⟨r.loc.scene,0⟩ :: targets do
      if out.contains loc then continue
      match h : SourceSim.fetch rows loc with
      | some row => out := out.insert loc ⟨loc,row,h⟩
      | none => continue
  return out

structure RawRun (rows : Array Row) (origin : Machine Loc) where
  now : Machine Loc
  reached : RawReach rows origin now

def RawRun.take {rows origin} (raw : RawRun rows origin) (f : Fetch rows) (a : Action) :
    Except String (RawRun rows origin) := do
  let ⟨⟨pos,ks,regs⟩,path⟩ := raw
  if h : pos = some f.start then
    match move : execute ⟨some f.start,ks,regs⟩ f.row.fall f.row.op a with
    | none => throw "Rejected raw action"
    | some t => return ⟨t,.step (h ▸ path) f.correct move⟩
  else throw "Invalid raw fetch"

structure Samples where
  historyArms : Std.HashSet (Nat × String) := {}
  ports : Std.HashSet (Nat × Nat × Int) := {}
  scoreSearch : Bool := false
  peak : Std.HashMap Nat (List Required.Pick) := {}
  calls : Std.HashMap (Nat × String × Int) (List Required.Pick) := {}
  examples : Std.HashMap String (Nat × List Required.Pick) := {}
  -- Retain a representative when a new answer first reaches an arm.
  -- The first visitor may have skipped the nominated menu entirely.
  alternatives : Std.HashMap String (List (Nat × List Required.Pick)) := {}
  picks : Array Required.Pick := #[]
  offsets : Std.HashMap String Nat := {}
  samples : Std.HashMap String Sample := {}

abbrev Save := Store × Nat × List Required.Pick

structure Seen extends Samples where
  saves : Array Save := #[]
  spans : Std.HashSet (Loc × Nat) := {}
  arms : Std.HashSet String := {}
  exits : Std.HashSet String := {}

/-- A linked replay starts with the actual projected store of a reachable
DREAM return. The history bit only selects among these certified saves. -/
def Saved (p : Compiled) (g : Graph) (s : Store) : Prop :=
  ∃ entry t c line i, p.scenes.findIdx? (· == "seen170") = some entry ∧
    Reachable p.program (state ⟨entry,0⟩ [] {}) t ∧ t.cursor = some c ∧
    p.program.fetch c = some ⟨line,.returnmenu⟩ ∧ site p c line = "seen241+415282" ∧
    (Air.handoff (g.heard.contains i) "seen241+415282").eval t.regs = true ∧
    s = project t.regs

def initial (r : Root) := if r.scene == "seen050" then Kanon.initial r.history else ({} : Store)

def Entry (p : Compiled) (g : Graph) (r : Root) (s : Store) : Prop :=
  r ∈ g.roots ∧ p.scenes.findIdx? (· == r.scene) = some r.entry ∧
    if r.scene = "seen163" then Saved p g s ∧ s.read 12019 = (r.history : Int) else s = initial r

def starts {g : Graph} (r : Root) (member : r ∈ g.roots)
    (scene : p.scenes.findIdx? (· == r.scene) = some r.entry)
    (saves : Array {x : Save // Saved p g x.1}) : Array {x : Save // Entry p g r x.1} :=
  if linked : r.scene = "seen163" then
    saves.filterMap fun x =>
      if h : x.val.1.read 12019 = (r.history : Int) then
        some ⟨x.val,member,scene,by rw [if_pos linked]; exact ⟨x.property,h⟩⟩
      else none
  else #[⟨(initial r,0,[]),member,scene,by rw [if_neg linked]⟩]

def Arm (p : Compiled) (g : Graph) (id : String) : Prop :=
  ∃ r s, Entry p g r s ∧ Guard.Fires p id (state ⟨r.entry,0⟩ [] s)

def Exit (p : Compiled) (g : Graph) (id : String) : Prop :=
  ∃ r s c line t, Entry p g r s ∧ Reachable p.program (state ⟨r.entry,0⟩ [] s) t ∧
    t.cursor = some c ∧ p.program.fetch c = some ⟨line,.returnmenu⟩ ∧ id = site p c line

def Span (p : Compiled) (rows : Array Row) (g : Graph) (span : Loc × Nat) : Prop :=
  ∃ r s t row, Entry p g r s ∧ RawReach rows ⟨some ⟨r.scene,0⟩,[],s⟩ t ∧
    t.cursor = some span.1 ∧ SourceSim.fetch rows span.1 = some row ∧ span.2 = row.loc.pc

abbrev Witnesses {α : Type} [BEq α] [Hashable α] (P : α → Prop) :=
  {items : Std.HashSet α // ∀ x ∈ items, P x}

@[inline] def record {α : Type} [BEq α] [Hashable α] [LawfulBEq α] {P : α → Prop}
    (items : Witnesses P) (x : α) (ok : P x) : Witnesses P :=
  ⟨items.val.insert x,by
    intro y hy
    simp at hy
    rcases hy with h | h
    · exact h ▸ ok
    · exact items.property y h⟩

structure Trace (p : Compiled) (g : Graph) (rows : Array Row) extends Samples where
  saves : Array {x : Save // Saved p g x.1} := #[]
  spans : Witnesses (Span p rows g) := ⟨{},by simp⟩
  arms : Witnesses (Arm p g) := ⟨{},by simp⟩
  exits : Witnesses (Exit p g) := ⟨{},by simp⟩

structure Sound (p : Compiled) (g : Graph) (rows : Array Row) (seen : Seen) : Prop where
  saves : ∀ x ∈ seen.saves, Saved p g x.1
  arms : ∀ id ∈ seen.arms, Arm p g id
  exits : ∀ id ∈ seen.exits, Exit p g id
  spans : ∀ span ∈ seen.spans.toList, Span p rows g span

def Trace.seen {g rows} (t : Trace p g rows) : Seen :=
  ⟨t.toSamples,t.saves.map Subtype.val,t.spans.val,t.arms.val,t.exits.val⟩

theorem cover_sound {g rows} (t : Trace p g rows) : Sound p g rows t.seen := by
  refine ⟨?_,t.arms.property,t.exits.property,fun x h => t.spans.property x (by simpa [Trace.seen] using h)⟩
  intro x hx
  obtain ⟨a,_,rfl⟩ := Array.mem_map.mp hx
  exact a.property

@[inline] def requireProof (P : Prop) [Decidable P] (msg : String) : Except String (PLift P) :=
  if h : P then .ok ⟨h⟩ else .error msg

/-- Replay deterministic instructions up to a checked decision. A port is
expanded once per traversal. All sibling actions share this exact boundary. -/
def walk {rows origin} (idx : Index rows) (raw : RawRun rows origin) (g : Graph) (i : Nat) (run : Run p start) (seed path : Nat)
    (prior : List Required.Pick) (seen : Trace p g rows)
    (admitted : ∃ r s, Entry p g r s ∧ start = state ⟨r.entry,0⟩ [] s ∧
      origin = ⟨some ⟨r.scene,0⟩,[],s⟩) : Nat → Except String (Trace p g rows)
  | 0 => .error "Non-decreasing replay"
  | fuel+1 => do
    let some ⟨c,hc⟩ := (run.now.cursor).attach | throw "Early title"
    let some ⟨ins,hi⟩ := (p.program.fetch c).attach | throw "Bad cursor"
    let some row := g.rows[i]? | throw "Invalid replay row"
    let some ⟨pc,hpc⟩ := (raw.now.cursor).attach | throw "Early raw title"
    let some f := idx[pc]? | throw "Missing raw fetch"
    let eq ← requireProof (f.row.loc.pc = ins.line ∧ f.start = pc) "Replay divergence"
    unless p.scenes[c.scene]? == some pc.scene do throw "Replay divergence"
    let mut out := {seen with spans := record seen.spans (pc,ins.line) (by
      obtain ⟨r,s,h,_,rfl⟩ := admitted
      exact ⟨r,s,_,_,h,raw.reached,hpc,eq.down.2 ▸ f.correct,eq.down.1.symm⟩)}
    match op : ins.op with
    | .returnmenu =>
      let key := site p c ins.line
      unless row.site == key && row.children.isEmpty do throw "Wrong terminal"
      let title ← run.take .advance
      unless title.now.cursor.isNone do throw "Missing title return"
      have ret : p.program.fetch c = some ⟨ins.line,.returnmenu⟩ := by
        rw [hi]; cases ins; simp only at op; rw [op]
      if link : key = "seen241+415282" then
        let some ⟨e,dream⟩ := (p.scenes.findIdx? (· == "seen170")).attach | throw "Missing DREAM root"
        let ok ← requireProof (start = state ⟨e,0⟩ [] {} ∧
          (Air.handoff (g.heard.contains i) "seen241+415282").eval run.now.regs = true) "Invalid DREAM handoff"
        out := {out with saves := out.saves.push ⟨(project run.now.regs,path,prior),
          e,run.now,c,ins.line,i,dream,ok.down.1 ▸ run.reached,hc,ret,link,ok.down.2,rfl⟩}
      return {out with exits := record out.exits key (by
        obtain ⟨r,s,h,rfl,_⟩ := admitted
        exact ⟨r,s,c,ins.line,_,h,run.reached,hc,ret,rfl⟩)}
    | .menu _ n =>
      unless row.site == site p c ins.line && row.children.size == n do throw "Menu mismatch"
      for j in [:n] do
        let pick := (j + (((hash (i,seed)).toNat >>> 32) % n)) % n
        -- Equal planner totals can hide different remainders before a call.
        let port := (i,pick,if out.scoreSearch then run.now.regs.read 6002 else 0)
        if out.ports.contains port then continue
        out := {out with ports := out.ports.insert port}
        let bit := out.offsets[row.site]! + pick
        out ← walk idx (← raw.take f (.choose pick)) g row.children[pick]! (← run.take (.choose pick)) seed (path ||| (1 <<< bit)) ((row.site,pick)::prior) out admitted fuel
      return out
    | _ =>
      if let .call d := ins.op then
        if out.scoreSearch && p.scenes[d.scene]? == some "seen500" then
          let h := (start.regs.read 12001).toNat + 2 * (start.regs.read 12002).toNat
          let key := (h,site p c ins.line,run.now.regs.read 6003)
          out := {out with calls := out.calls.insertIfNew key prior}
      if let some ⟨id,hl⟩ := (run.label).attach then
        let some entry := p.scenes[start.cursor.get!.scene]? | throw "Missing replay entry"
        let prev := out.samples[id]?.getD ⟨path,path,entry⟩
        unless prev.entry == entry do throw s!"Mixed replay entries at {id}"
        let sample := Sample.mk (prev.every &&& path) (prev.somePick ||| path) entry
        let history := (start.regs.read 12001).toNat + 2 * (start.regs.read 12002).toNat
        if out.scoreSearch && run.now.regs.read 6002 == 5 then
          out := {out with peak := out.peak.insertIfNew history prior}
        let samplePath := (if sample.linked then 0 else history,prior)
        let alternatives := if sample.somePick != prev.somePick then
            out.alternatives.insert id (samplePath :: out.alternatives[id]?.getD [])
          else out.alternatives
        out := {out with
          alternatives
          examples := out.examples.insertIfNew id samplePath
          arms := record out.arms id (by
            obtain ⟨r,s,h,e,_⟩ := admitted
            exact ⟨r,s,h,e ▸ witnessed (r := run) hl⟩), samples := out.samples.insert id sample,
          historyArms := out.historyArms.insert (history,id)}
      walk idx (← raw.take f .advance) g i (← run.take .advance) seed path prior out admitted fuel

def cover (p : Compiled) (g : Graph) (rows : Array Row) (missing : Array String)
    (count : Nat) (idx : Index rows := index rows) :
    Except String {t : Trace p g rows // Guard.inventory rows t.seen.arms.toList missing count = true} := do
  let mut seen : Trace p g rows := {}
  for r in rows do
    if let .menu _ n := r.op then
      let offsets := seen.offsets.insert r.loc.key seen.picks.size
      seen := {seen with offsets, picks := seen.picks ++ (Array.range n).map (r.loc.key,·)}
  -- A quotient row may have multiple concrete prefixes. Rotate the first
  -- visitor deterministically to cover guards that do not affect decisions.
  -- This is only a witness search budget. Exhaustion never proves absence.
  for seed in [:count] do
    seen := {seen with ports := {}, saves := #[]}
    for hr : r in g.roots do
      if r.scene == "seen050" then seen := {seen with ports := {}}
      let scene ← requireProof (p.scenes.findIdx? (· == r.scene) = some r.entry) "Wrong replay scene"
      let regs := starts (p := p) r hr scene.down seen.saves
      if regs.isEmpty then throw "Missing DREAM save"
      for ⟨(s,path,prior),valid⟩ in regs do
        let origin := state ⟨r.entry,0⟩ [] s
        let raw : Machine Loc := ⟨some ⟨r.scene,0⟩,[],s⟩
        let visit := fun acc => walk idx (origin := raw) ⟨raw,.refl⟩ g r.row (p := p) (start := origin)
          ⟨origin,.refl⟩ seed path prior acc ⟨r,s,valid,rfl,rfl⟩ (rows.size * g.rows.size)
        -- Score witnesses need a finer quotient. Keep the extra visitors
        -- independent of published arm samples and their canonical order.
        if seed == 0 && r.scene == "seen050" then
          let extra ← visit {seen with scoreSearch := true}
          seen := {seen with calls := extra.calls, peak := extra.peak}
        seen ← visit seen
    if seen.arms.val.size == count then break
  if ok : Guard.inventory rows seen.arms.val.toList missing count then return ⟨seen,ok⟩
  else
    let gaps := (Guard.outcomes rows).filter fun id => !seen.arms.val.contains id && !missing.contains id
    throw s!"Incomplete guard inventory ({seen.arms.val.size}/{count}): {gaps}"

end KeyGuides.Replay
