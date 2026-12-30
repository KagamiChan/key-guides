import KeyGuides.Partitions
import KeyGuides.Sibling
import KeyGuides.Goals
import KeyGuides.Preconditions

namespace KeyGuides.Event
open Lean Reduction
abbrev Obs := Observation.Event

/-- The archived language is an untrusted conjecture. The designated answer
is consumed once, even if the ordered prior sequence was incomplete. -/
structure Candidate where
  id : String
  site : String
  polarity : Bool
  prior : List Required.Pick
  pick : Required.Pick
  exclude : Option Required.Pick
  visit : Option String
  before : Bool
  gap : Option String
  messages : Nat
  first : Option Nat
  deriving FromJson

structure Goal where
  pattern : Candidate
  trigger : Obs
  linked : Bool
  frontier : List String

structure Memory where
  progress : Nat := 0
  chosen : Option Bool := none
  excluded : Bool := false
  visited : Bool := false
  linked : Bool := false
  hit : Bool := false
  announced : Bool := false
  again : Bool := false
  second : Bool := false
  deriving DecidableEq, Hashable

def ready (g : Goal) (m : Memory) :=
  m.linked == g.linked && m.chosen == some true && !m.excluded && (!g.pattern.before || m.visited)

def completed (c : Candidate) (m : Memory) :=
  m.chosen == some true && !m.excluded && (c.visit.isNone || m.visited)

/-- Predict at the first input/exit boundary after the arm. No dependency
on the physical hit bit, future answers or the final pattern verdict. -/
def predict (g : Goal) (m : Memory) (id : String) :=
  m.announced || (ready g m && g.frontier.contains id)

def consume (g : Goal) (m : Memory) : Obs → Memory
  | .beforeMenu id => {m with announced := predict g m id, visited := m.visited || g.pattern.visit == some id}
  | .answered id j =>
    let c := g.pattern
    let a := (id,j)
    {m with
      progress := if c.prior[m.progress]? == some a then m.progress+1 else m.progress
      chosen := if m.chosen.isNone && c.pick == a then some (m.progress == c.prior.length) else m.chosen
      excluded := m.excluded || c.exclude == some a
      again := m.again || Monitor.again id j
      second := m.second || Monitor.second id}
  | .exit id => {m with announced := predict g m id}
  | .chapterLink .. => {m with linked := true}
  | _ => m

def update (g : Goal) (m : Memory) (e : Obs) :=
  {consume g m e with hit := m.hit || e == g.trigger}

def plan (g : Goal) : Monitor.Plan Memory where
  start := {}
  update := update g
  again := Memory.again
  second := Memory.second
  requirement m stack id pass := .lit (g.trigger != .tested id pass || m.hit || (stack.isEmpty && ready g m))
  boundary m id terminal := (predict g m id == m.hit) &&
    (!terminal || completed g.pattern m == m.hit)

def spec (g : Goal) (initial : Store) : Monitor.Spec Memory := ⟨plan g,initial⟩

def check (p : Compiled) (g : Goal) (entry : Nat) (initial : Store) :=
  Monitor.check p (spec g initial) entry

variable {p : Compiled} {g : Goal} {entry : Nat} {initial : Store}

theorem hit_fold (m : Memory) (es : List Obs) :
    (es.foldl (update g) m).hit = true ↔ m.hit = true ∨ g.trigger ∈ es := by
  induction es generalizing m with
  | nil => simp
  | cons e es ih => rw [List.foldl_cons,ih]; simp [update,or_assoc,eq_comm (a := e)]

theorem first_hit_iff (es : List Obs) :
    (es.foldl (update g) {}).hit = true ↔
      ∃ front back, es = front ++ g.trigger :: back ∧ g.trigger ∉ front := by
  rw [hit_fold]
  simp only [Bool.false_eq_true,false_or]
  constructor
  · intro h
    induction es with
    | nil => contradiction
    | cons a es ih =>
      by_cases eq : g.trigger = a
      · exact ⟨[],es,by simp [eq],by simp⟩
      obtain ⟨l,r,rfl,absent⟩ := ih ((List.mem_cons.mp h).resolve_left eq)
      exact ⟨a::l,r,rfl,by simp [eq,absent]⟩
  · rintro ⟨l,r,rfl,_⟩
    simp

abbrev Path (p : Compiled) (g : Goal) (entry : Nat) (initial : Store) :=
  Observation.Prefix p (update g) {} (state ⟨entry,0⟩ [] initial)

theorem requires_before {c ks r m line e dst}
    (ok : check p g entry initial = true)
    (path : Path p g entry initial (state c ks r) m)
    (fetch : p.program.fetch c = some ⟨line,.test e dst⟩)
    (first : m.hit = false)
    (fires : g.trigger = .tested (site p c line) (e.eval r != 0)) :
    ks = [] ∧ ready g m = true := by
  have test := (Monitor.prefix_safe (q := spec g initial) ok path).at_test fetch
  simpa [spec,plan,Formula.eval,fires,first] using test

def picked (a : Required.Pick) : Obs := .answered a.1 a.2

/-- TrackedHistory-style projection for ordered answers. A later visit
cannot discharge an obligation at an earlier cut. -/
private structure Tracks (a : Candidate) (xs : List Obs) (m : Memory) : Prop where
  prior : ((a.prior.take m.progress).map picked).Sublist xs
  chosen : m.chosen = some true → ((a.prior ++ [a.pick]).map picked).Sublist xs
  allowed : ∀ x, a.exclude = some x → m.excluded = false → picked x ∉ xs
  visited : ∀ id, a.visit = some id → m.visited = true → .beforeMenu id ∈ xs

private theorem Tracks.step {xs m} (h : Tracks g.pattern xs m) (e : Obs) :
    Tracks g.pattern (xs ++ [e]) (update g m e) := by
  constructor
  · have old := h.prior.trans (List.sublist_append_left xs [e])
    cases e <;> try exact old
    rename_i id j
    simp only [update,consume]
    split
    · rename_i eq
      simpa [List.take_add_one,eq_of_beq eq,picked] using h.prior.append_right [.answered id j]
    · exact old
  · have old := fun yes => (h.chosen yes).trans (List.sublist_append_left xs [e])
    cases e <;> try exact old
    rename_i id j
    simp only [update,consume]
    split
    · rename_i fresh
      simp at fresh
      intro ok
      simp at ok
      simpa [fresh.2,ok,picked] using h.prior.append_right [.answered id j]
    · exact old
  · rintro ⟨id,j⟩ ex ok
    rw [List.mem_append,not_or]
    constructor
    · apply h.allowed _ ex
      cases e <;> simp [update,consume] at ok <;> simp [ok]
    · cases e <;> simp [picked]
      simp [update,consume,ex] at ok
      exact ok.2
  · intro id visit ok
    rw [List.mem_append]
    cases e <;> try exact .inl (h.visited id visit ok)
    simp [update,consume,visit] at ok
    exact ok.imp (h.visited id visit) (by simp)

/-- A first physical arm forces the ordered picks, the absence of any
excluded answer and every claimed prior visit in the actual VM prefix. -/
theorem first_hit_history {c ks r xs line e dst}
    (ok : check p g entry initial = true)
    (path : Observation.History p (state ⟨entry,0⟩ [] initial) (state c ks r) xs)
    (fetch : p.program.fetch c = some ⟨line,.test e dst⟩)
    (first : g.trigger ∉ xs)
    (fires : g.trigger = .tested (site p c line) (e.eval r != 0)) :
    ((g.pattern.prior ++ [g.pattern.pick]).map picked).Sublist xs ∧
    (∀ x, g.pattern.exclude = some x → picked x ∉ xs) ∧
    (∀ id, g.pattern.before = true → g.pattern.visit = some id → .beforeMenu id ∈ xs) := by
  have tracks (ys : List Obs) : Tracks g.pattern ys.reverse (ys.reverse.foldl (update g) {}) := by
    induction ys with
    | nil => constructor <;> simp
    | cons e ys ih =>
      rw [List.reverse_cons,List.foldl_append]
      exact ih.step e
  have fresh : (xs.foldl (update g) {}).hit = false := by simp [hit_fold,first,Bool.eq_false_iff]
  have valid := (requires_before ok (path.project (update g) {}) fetch fresh fires).2
  simp [ready] at valid
  have h := tracks xs.reverse
  rw [List.reverse_reverse] at h
  exact ⟨h.chosen valid.1.1.2,fun x ex => h.allowed x ex valid.1.2,
    fun id before visit => h.visited id visit (by simpa [before] using valid.2)⟩

theorem pattern_iff_hit {c r m line}
    (ok : check p g entry initial = true)
    (path : Path p g entry initial (state c [] r) m)
    (fetch : p.program.fetch c = some ⟨line,.returnmenu⟩) :
    completed g.pattern m = true ↔ m.hit = true := by
  have accept := ((Monitor.prefix_safe ok path).at_exit fetch).1
  simp [spec,plan] at accept
  rw [accept.2]

theorem boundary_iff {c r m line k n}
    (ok : check p g entry initial = true)
    (path : Path p g entry initial (state c [] r) m)
    (fetch : p.program.fetch c = some ⟨line,.menu k n⟩) :
    predict g m (site p c line) = true ↔ m.hit = true := by
  simpa [spec,plan] using ((Monitor.prefix_safe ok path).at_menu fetch).2

private theorem segment_path {rows i s t m es}
    (path : Path p g entry initial s m) (run : Observation.Segment p rows i s es t) :
    Path p g entry initial t (es.foldl (update g) m) := by
  induction run generalizing m with
  | done => exact path
  | more move _ _ ih =>
    rw [List.foldl_append]
    exact ih (.move path move)

/-- At the first boundary, an announcement newly earned by an automatic
suffix has a physical first occurrence inside that suffix. No later answer
or continuation at a title screen can supply the witness. -/
theorem grant_before_input {rows i s c r m es line op}
    (ok : check p g entry initial = true)
    (path : Path p g entry initial s m) (fresh : m.hit = false)
    (run : Observation.Segment p rows i s es (state c [] r))
    (fetch : p.program.fetch c = some ⟨line,op⟩)
    (boundary : (∃ k n, op = .menu k n) ∨ op = .returnmenu)
    (grant : predict g (es.foldl (update g) m) (site p c line) = true) :
    ∃ front back, es = front ++ g.trigger :: back ∧ g.trigger ∉ front := by
  have dest := segment_path path run
  have hit : (es.foldl (update g) m).hit = true := by
    rcases boundary with ⟨k,n,rfl⟩ | rfl
    · exact (boundary_iff ok dest fetch).mp grant
    have accept := ((Monitor.prefix_safe ok dest).at_exit fetch).1
    simp [spec,plan,grant] at accept
    exact accept.1
  apply (first_hit_iff es).mp
  simpa [hit_fold,fresh] using hit

/-- The planner only consumes picks. The concrete execution below also
consumes every automatic observation, including selection dispatch. -/
def answer (g : Goal) (m : Memory) (a : Required.Pick) :=
  consume g (consume g m (.beforeMenu a.1)) (.answered a.1 a.2)

/-- The compact progress counter in the published monitor. A past hit is
kept separately, even if a later answer disables future matches. -/
def progressCode (g : Goal) (m : Memory) : Int :=
  if m.excluded || m.chosen == some false then -1
  else if m.chosen == some true then g.pattern.prior.length + 1 else m.progress

theorem excluded_answer (g : Goal) (m : Memory) (a : Required.Pick)
    (h : g.pattern.exclude = some a) :
    progressCode g (answer g m a) = -1 ∧
    ∀ site, predict g (answer g m a) site = predict g m a.1 := by
  cases a
  simp [progressCode,answer,consume,h,predict,ready]

def shadow (m : Memory) := {m with hit := false}

def boundary (p : Compiled) (s : State) : Option String := do
  let c ← s.cursor
  let ins ← p.program.fetch c
  match ins.op with
  | .menu .. | .returnmenu => return site p c ins.line
  | _ => none

abbrev Handoff := Store × Memory

/-- Stop at the first input or exit after a physical hit. The one optional
link records the exact store and monitor entering the second episode. -/
inductive ToHit (p : Compiled) (g : Goal) (dest : String) :
    State → Memory → List Required.Pick → Option Handoff → Prop where
  | done {s m} (atDest : boundary p s = some dest) (hit : m.hit = true)
      (shown : predict g m dest = true) : ToHit p g dest s m [] none
  | auto {s t m es xs link} (internal : boundary p s = none)
      (step : Observation.step p s .advance = some (t,es))
      (tail : ToHit p g dest t (es.foldl (update g) m) xs link) :
      ToHit p g dest s m xs link
  | pick {s t m id j es xs link} (atMenu : boundary p s = some id) (fresh : m.hit = false)
      (step : Observation.step p s (.choose j) = some (t,es))
      (tail : ToHit p g dest t (es.foldl (update g) m) xs link) :
      ToHit p g dest s m ((id,j)::xs) link
  | link {s t m bird xs} (fresh : m.hit = false)
      (step : Observation.step p s .advance = some (t,[.exit "seen241+415282"]))
      (entry : p.scenes.findIdx? (· == "seen163") = some bird)
      (tail : ToHit p g dest (state ⟨bird,0⟩ [] (Replay.project s.regs))
        (Monitor.linked (spec g {}) m bird) xs none) :
      ToHit p g dest s m xs (some (Replay.project s.regs,Monitor.linked (spec g {}) m bird))

theorem first_hit_boundary {s m xs link dest}
    (run : ToHit p g dest s m xs link) (path : Path p g entry initial s m) :
    ∃ t result, Path p g entry initial t result ∧ boundary p t = some dest ∧
      result.hit = true ∧ predict g result dest = true := by
  induction run with
  | done stop hit shown => exact ⟨_,_,path,stop,hit,shown⟩
  | auto _ step _ ih | pick _ _ step _ ih => exact ih (.move path step)
  | link _ step bird _ ih => exact ih (.link path step bird)

inductive Run (p : Compiled) (g : Goal) (dest : String) :
    State → Memory → List Required.Pick → Memory → Prop where
  | done {c s m line} (fetch : p.program.fetch c = some ⟨line,.returnmenu⟩)
      (name : site p c line = dest) : Run p g dest (state c [] s) m [] m
  | more {s t a es m picks result}
      (move : Observation.step p s a = some (t,es)) (live : t.cursor ≠ none)
      (tail : Run p g dest t (es.foldl (update g) m) picks result) :
      Run p g dest s m ((es.filterMap fun e => match e with
        | .answered id j => some (id,j)
        | _ => none) ++ picks) result

private theorem run_exists {dest c ks r picks} (m : Memory)
    (play : Plays p dest c ks r picks) :
    ∃ result, Run p g dest (state c ks r) m picks result := by
  induction play generalizing m with
  | done f n => exact ⟨_,.done f n⟩
  | @advance c ks r d rest t picks move _ ih =>
    let es := Observation.events p (state c ks r) .advance
    obtain ⟨result,tail⟩ := ih (es.foldl (update g) m)
    have h := Run.more (a := .advance) (es := es) (s := state c ks r) (m := m)
      (by rw [Observation.step,move]; rfl) (by simp [state]) tail
    refine ⟨result,?_⟩
    cases f : p.program.fetch c with
    | none => simp [transition,state,f] at move
    | some ins =>
      obtain ⟨line,op⟩ := ins
      unfold es at h
      rw [Observation.events_fetch f] at h
      cases op <;> exact h
  | @choose c ks r line k n j picks f v _ ih =>
    let es : List Obs := [.beforeMenu (site p c line),.answered (site p c line) j]
    obtain ⟨result,tail⟩ := ih (es.foldl (update g) m)
    exact ⟨result,.more (a := .choose j) (es := es)
      (by rw [Observation.step_fetch f,execute_menu,if_pos v]; rfl)
      (by simp [state]) tail⟩

private theorem run_final {dest s m picks result}
    (run : Run p g dest s m picks result)
    (path : Path p g entry initial s m) :
    (∃ c r line, Path p g entry initial (state c [] r) result ∧
      p.program.fetch c = some ⟨line,.returnmenu⟩) ∧
    shadow result = picks.foldl (answer g) (shadow m) := by
  induction run with
  | done f => exact ⟨⟨_,_,_,path,f⟩,rfl⟩
  | @more s t a es m picks result move live _ ih =>
    obtain ⟨endPath,eq⟩ := ih (.move path move)
    refine ⟨endPath,?_⟩
    rw [eq,List.foldl_append]
    congr 1
    rw [← (Observation.step_some move).2]
    obtain ⟨_|c,ks,r⟩ := s
    · rfl
    cases f : p.program.fetch c with
    | none => simp only [Observation.events,f]; rfl
    | some ins =>
      obtain ⟨line,op⟩ := ins
      erw [Observation.events_fetch f]
      cases a <;> cases op <;> try rfl
      have emitted := (Observation.step_some move).2
      erw [Observation.events_fetch f] at emitted
      subst es
      exact False.elim (live (Observation.step_exit move))

/-- Any complete continuation from any compatible prefix (also after a
real link) is accepted by the pick-only product exactly when the concrete
execution has hit the trigger. Both directions preserve the same answers. -/
theorem monitor_reaches_iff {rows post c ks i r m dest picks}
    (ok : check p g entry initial = true)
    (path : Path p g entry initial (state c ks r) m)
    (base : Matches p rows post (c,ks,i) r) :
    (follows rows dest i picks = true ∧
      completed g.pattern (picks.foldl (answer g) (shadow m)) = true) ↔
    Plays p dest c ks r picks ∧ ∃ result, Run p g dest (state c ks r) m picks result ∧ result.hit = true := by
  have agree : ∀ result, Run p g dest (state c ks r) m picks result →
      (completed g.pattern (picks.foldl (answer g) (shadow m)) = true ↔ result.hit = true) := by
    intro result run
    obtain ⟨⟨_,_,_,last,fetch⟩,eq⟩ := run_final run path
    rw [← eq]
    exact pattern_iff_hit ok last fetch
  constructor
  · rintro ⟨legal,yes⟩
    have play := realizes base legal
    obtain ⟨result,run⟩ := run_exists (g := g) m play
    exact ⟨play,result,run,(agree result run).mp yes⟩
  · rintro ⟨play,result,run,hit⟩
    exact ⟨projects base play,(agree result run).mpr hit⟩

/-- Reachability from a particular derivative, without requiring the
player to follow a designated witness or discarding an earlier hit. -/
theorem event_policy_iff {rows post c ks i r m}
    (ok : check p g entry initial = true)
    (path : Path p g entry initial (state c ks r) m)
    (base : Matches p rows post (c,ks,i) r) :
    (∃ dest picks, follows rows dest i picks = true ∧
      completed g.pattern (picks.foldl (answer g) (shadow m)) = true) ↔
    ∃ dest picks, Plays p dest c ks r picks ∧
      ∃ result, Run p g dest (state c ks r) m picks result ∧ result.hit = true :=
  exists_congr fun _ => exists_congr fun _ => monitor_reaches_iff ok path base

/-- Compose the monitor and the base reduction at the same DREAM exit.
The store and the derivative both come from that very prefix. -/
theorem linked_start {rows post bird off on heard i s t m}
    (path : Path p g entry initial s m)
    (taken : Observation.step p s .advance = some (t,[.exit "seen241+415282"]))
    (dest : p.scenes.findIdx? (· == "seen163") = some bird)
    (chain : (Air.chain p rows post bird off on heard i "seen241+415282").eval s.regs = true) :
    Path p g entry initial (state ⟨bird,0⟩ [] (Replay.project s.regs))
      (Monitor.linked (spec g initial) m bird) ∧
    Matches p rows post (⟨bird,0⟩,[],if s.regs.read 12019 != 0 then on else off)
      (Replay.project s.regs) :=
  ⟨.link path taken dest,Air.chain_sound s.regs _ (Replay.projected s.regs) chain⟩

theorem erase (g : Goal) (m : Memory) (rows : Rows) (post : Post) (q : Key) (s : Store) :
    Observation.Monitored p rows post (update g) q s m ↔ Matches p rows post q s :=
  Observation.monitored_matches _ _ _ _

/-- The proposed next boundaries need not be exact. A false positive
or a missing destination invalidates the universal VM check. -/
def frontier (p : Compiled) (start : Cursor) : List String := Id.run do
  let mut pending := [(start,([] : List Cursor))]
  let mut visited : Std.HashSet (Cursor × List Cursor) := {}
  let mut out := []
  for _ in [:p.program.foldl (fun n xs => n + xs.size) 0] do
    let (c,ks)::tail := pending | break
    pending := tail
    if visited.contains (c,ks) then continue
    visited := visited.insert (c,ks)
    let some ins := p.program.fetch c | continue
    match ins.op with
    | .menu .. | .returnmenu => out := site p c ins.line :: out
    | .test _ d => pending := (next c,ks)::(d,ks)::pending
    | .jump d => pending := (d,ks)::pending
    | .set .. => pending := (next c,ks)::pending
    | .call d => pending := (d,next c::ks)::pending
    | .ret => if let d::rest := ks then pending := (d,rest)::pending
    | .stop => continue
  return out.eraseDups

def quietCondition (a : Candidate) : Option Condition.Basis := do
  let [x,y,z] := a.prior | none
  guard (a.site == "seen140+302966" && a.polarity && !a.before && a.exclude.isNone)
  let pick := fun (p : Required.Pick) => Condition.Basis.picked p.1 p.2
  return .all (pick x) (.all (pick y) (.all (pick z) (pick a.pick)))

def quietChecks (p : Compiled) (graph : Graph) (a : Candidate) : Bool := Id.run do
  let some basis := quietCondition a | return false
  return [(a.site,true),("seen140+308516",false),("seen140+316142",false)].all fun (id,pass) =>
    Condition.certify p graph false id false ⟨basis,pass⟩

-- Inlining Thunk.mk into derive lets the compiler rebuild ranks at each get.
@[noinline] private def lazyRanks (p : Compiled) (rows : Reduction.Rows) : Thunk Reduction.Ranks :=
  Thunk.mk fun _ => Reduction.ranks p rows

def Goal.monitorFields (g : Goal) : List (String × Json) :=
  let a := g.pattern
  [("prior",toJson a.prior),("pick",toJson a.pick),("exclude",toJson a.exclude),
   ("visit",toJson a.visit),("before",toJson a.before),("frontier",toJson g.frontier)]

def derive (p : Compiled) (graph : Graph) (air : Bool) (seen : Replay.Seen) (rawWindows : Array Sibling.RawWindow)
    (extra : Array Sibling.Window)
    (rows : Array Row) (cmds : List Gallery.Command) (bindings input : Json) : Except String (Array Json × Array Goal) := do
  let candidates : Array Candidate ← fromJson? input
  let requested ← bindings.getObjVal? "events"
  let mut out := #[]
  let mut goals := #[]
  let mut triggers : Std.HashSet String := {}
  let mut ids : Std.HashSet String := {}
  let mut arms : Std.HashMap String Cursor := {}
  for h : i in [:p.program.size] do
    for j in [:p.program[i].size] do
      let c := Cursor.mk i j
      if let some ⟨line,.test ..⟩ := p.program.fetch c then
        arms := arms.insert (site p c line) c
  let raw ← input.getArr?
  let rankTable := lazyRanks p graph.rows
  for a in candidates, item in raw do
    let quiet := a.id == "quiet-prank-week"
    let door := a.id == "bathroom-door"
    let identity ← Sibling.verifyIdentity rows seen rawWindows cmds
      (if quiet then "seen140+308516" else a.site) (if quiet then false else a.polarity)
      door a.messages a.first (← item.getObjVal? "identity")
    if ["alley","petition","quiet-prank-week"].contains a.id then
      let proof : Sibling.Contrast ← fromJson? (← item.getObjVal? "contrast")
      let some w := rawWindows.find? (fun w => a.site.startsWith (w.scene ++ "+") && w.start == proof.start)
        | throw "Missing sibling window"
      unless a.polarity && a.gap.isNone && Sibling.distinct w.offsets proof identity.distinct a.first do
        throw s!"Invalid sibling evidence {a.id}"
      Sibling.check rows air a.site a.prior a.pick proof
    if quiet && (air || !quietChecks p graph a) then throw "Invalid zero-count condition"
    let ayu := a.id == "ayu-unpacking"
    if door || ayu || a.id == "outside-council" then
      let answers ← fromJson? (α := List Nat) (← item.getObjVal? "answers")
      let expected : String × Bool × Required.Pick × Option String :=
        if door then ("seen166+129488",false,("seen120+201484",1),some "seen166+129518")
        else if ayu then ("seen090+224632",true,("seen090+224514",0),some "seen090+238408")
        else ("seen198+220860",true,("seen198+220698",1),none)
      unless !air && (a.site,a.polarity,a.pick,a.visit) == expected &&
          !a.before && a.exclude.isNone && a.prior == (if ayu then [("seen050+40286",0)] else []) do
        throw "Wrong event anchor"
      if door then
        Sibling.bathroom rows extra cmds answers (← fromJson? (← item.getObjVal? "bypass"))
      else Sibling.compareTraces rows extra cmds ayu answers a.messages a.first
    let some c := arms[a.site]? | throw s!"Missing event test {a.site}"
    let some ⟨_,.test _ dst⟩ := p.program.fetch c | throw "Bad test"
    let some sample := seen.samples[arm a.site a.polarity]? | throw s!"Unwitnessed {a.id}"
    let key := arm a.site a.polarity
    if triggers.contains key || a.gap.isSome || (a.messages == 0) != door || a.first.isSome == door then
      throw s!"Invalid scene evidence {a.id}"
    triggers := triggers.insert key
    if ids.contains a.id || (a.before && a.visit.isNone) then throw s!"Invalid event {a.id}"
    ids := ids.insert a.id
    let g : Goal := ⟨a,.tested a.site a.polarity,sample.linked,frontier p (if a.polarity then next c else dst)⟩
    let roots := graph.roots.filter (·.scene == (if air then "seen170" else "seen050"))
    unless roots.size == (if air then 1 else 4) do throw "Incomplete event roots"
    unless Monitor.checkAll p (plan g) (Condition.monitorRoots air roots) do
      throw s!"Event mismatch {a.id} {g.frontier}"
    -- The global sample proves existence for the single DREAM origin.
    -- For Kanon a missing per-entry sample requires independent VM exclusion.
    let live := fun r : Root => air || seen.historyArms.contains (r.history,key)
    for r in roots do
      unless live r || Reduction.checkWith rankTable.get p graph.rows r.entry r.row (Kanon.initial r.history)
          (Guard.protect (Guard.index [key]) unrestricted) do
        throw s!"Unresolved event root {a.id}/{r.history}"
    let bits ← Preconditions.derive air roots live
    let event ← requested.getObjVal? a.id
    let scope := if g.linked then
        Json.mkObj [("kind",.str "linked"),("entry",.str "seen163"),("from",.str "seen241+415282")]
      else Json.mkObj [("kind",.str "episode"),("entry",.str (if air then "seen170" else "seen050"))]
    let trigger := Json.mkObj [("kind",.str "arm"),("site",.str a.site),("pass",toJson a.polarity)]
    unless (← event.getObjVal? "scope") == scope && (← event.getObjVal? "trigger") == trigger do
      throw s!"Unproved event binding {a.id}"
    let detail := if quiet then [("condition",Json.str "zeroContributions")] else []
    goals := goals.push g
    out := out.push <| Json.mkObj (detail ++ [("id",.str a.id),("identity",toJson identity),
      ("requiredBits",toJson bits),("scope",scope),("trigger",trigger)] ++ g.monitorFields)
  unless ids.size == (if air then 43 else 41) && (← requested.getObj?).size == out.size do
    throw "Incomplete event inventory"
  return (out,goals)

end KeyGuides.Event
