import KeyGuides.Terminals
import KeyGuides.Guidance
import KeyGuides.Effects

namespace KeyGuides.Unlock
open Reduction

/-- Conditional model of the pinned AIR binary on decoded flags. The stage
at 323250 ignores the title override. Neither slice proves entry or reset. -/
def airStage (s : Store) : Nat :=
  if s.read 12077 = 1 then 3
  else if s.read 12076 = 1 then 2
  else if s.read 12073 = 1 ∧ s.read 12074 = 1 ∧ s.read 12075 = 1 then 1
  else 0

/-- Visible prefix length only. The caller supplies u32[57D584]. -/
def airChapterCount (s : Store) (override : UInt32) : Nat :=
  if override = 1 then 4 else airStage s + 1

def airGalleryPages (s : Store) (override : UInt32) : Nat :=
  if s.read 12079 != 0 || override == 1 then 4 else 3

theorem air_gallery_four_iff (s : Store) (override : UInt32) :
    airGalleryPages s override = 4 ↔ s.read 12079 ≠ 0 ∨ override = 1 := by
  by_cases h : s.read 12079 = 0 <;> simp [airGalleryPages,h]

theorem air_gallery_ignores_chapters (s : Store) (override : UInt32) (k : Slot) (v : Int)
    (h : 12079 ≠ k) :
    airGalleryPages (s.write k v) override = airGalleryPages s override := by
  simp [airGalleryPages,Store.read_write,h]

-- No consistency premise on earlier flags, even when both later flags are set.
theorem air_later_priority (s : Store) (override : UInt32) :
    (s.read 12077 = 1 → airStage s = 3 ∧ airChapterCount s override = 4) ∧
    (s.read 12077 ≠ 1 → s.read 12076 = 1 → airStage s = 2 ∧
      (override ≠ 1 → airChapterCount s override = 3)) := by
  constructor
  · intro h
    simp [airChapterCount,airStage,h]
  · intro h k
    simp [airChapterCount,airStage,h,k]

theorem first_sky_iff (s : Store) (override : UInt32) :
    airChapterCount s override = 4 ↔ override = 1 ∨ s.read 12077 = 1 := by
  unfold airChapterCount airStage
  (repeat' split) <;> simp_all

theorem air_ignores_12083 (s : Store) (override : UInt32) (v : Int) :
    airChapterCount (s.write 12083 v) override = airChapterCount s override := by
  simp [airChapterCount,airStage,Store.read_write]

inductive LaunchMode where
  | ordinary
  | debugTail

/-- Serialized handler boundaries. Other events frame both the launch gate
and the counter. This excludes transient values inside a handler. -/
inductive KeyEvent where
  | f11
  | framed

def handleKey (mode : LaunchMode) (counter : Fin 4) (event : KeyEvent) : Fin 4 :=
  match mode, event with
  | .debugTail, .f11 => counter + 1
  | _, _ => counter

theorem debug_cycle :
    let f := fun c => handleKey .debugTail c .f11
    f 0 = 1 ∧ f 1 = 2 ∧ f 2 = 3 ∧ f 3 = 0 := by decide

theorem ordinary_zero (events : List KeyEvent) :
    events.foldl (handleKey .ordinary) 0 = 0 := by
  induction events with
  | nil => rfl
  | cons _ _ ih => exact ih

theorem ordinary_prefix (s : Store) (override : UInt32) :
    airChapterCount s 0 ≤ airChapterCount s override := by
  simp [airChapterCount]
  unfold airStage
  (repeat' split) <;> omega

def fresh_state : State := ⟨none,[],{}⟩

/-- Each engine boundary is an explicit premise, including the first entry.
The retained VM cannot advance from the title by itself. -/
abbrev Admission := State → State → Prop

inductive Journey (p : Compiled) (admit : Admission) : State → List String → Prop where
  | fresh : Journey p admit fresh_state []
  | play {prior exits start c s line}
      (before : Journey p admit prior exits)
      (entry : admit prior start)
      (run : Reachable p.program start (state c [] s))
      (finish : p.program.fetch c = some ⟨line,.returnmenu⟩)
      (back : transition p.program (state c [] s) .advance = some ⟨none,[],s⟩) :
      Journey p admit ⟨none,[],s⟩ (site p c line :: exits)

structure Witness (p : Compiled) where
  title : State
  exits : List String
  assumptions : List (State × State)
  valid : ∀ admit : Admission, (∀ e ∈ assumptions, admit e.1 e.2) → Journey p admit title exits

def fresh (p : Compiled) : Witness p := ⟨fresh_state,[],[],fun _ _ => .fresh⟩

private def finish {p : Compiled} {start : State} (prior : Witness p) (r : Replay.Run p start)
    (goal : String) (path : List Required.Pick) : Nat → Except String
      {w : Witness p // w.assumptions = (prior.title,start) :: prior.assumptions}
  | 0 => .error "Unfinished episode"
  | fuel+1 => do
    let ⟨now,reach⟩ := r
    match now with
    | ⟨some c,stack,s⟩ =>
      match h : p.program.fetch c with
      | some ⟨line,.returnmenu⟩ =>
        unless path.isEmpty && site p c line == goal do throw "Wrong episode exit"
        match stack with
        | [] =>
          return ⟨⟨⟨none,[],s⟩,site p c line :: prior.exits,(prior.title,start) :: prior.assumptions,
            fun admit ok => .play (prior.valid admit fun e m => ok e (by simp [m]))
              (ok _ (List.mem_cons_self _ _)) reach h (Terminals.title_bound h s).1⟩,rfl⟩
        | _ => throw "Return with pending frames"
      | some ⟨line,.menu ..⟩ =>
        let (id,j)::rest := path | throw "Missing answer"
        unless site p c line == id do throw "Mismatched menu"
        finish prior (← r.take (.choose j)) goal rest fuel
      | _ => finish prior (← r.take .advance) goal path fuel
    | _ => throw "Premature title"

/-- Hypothetical Kanon restart. Read both values from the actual terminal
store. An early exit cannot synthesize a clear from the selected goal. -/
def restart (s : Store) : Store :=
  (({} : Store).write Kanon.nayuki.register (s.read Kanon.nayuki.register)).write
    Kanon.mai.register (s.read Kanon.mai.register)

theorem persist_across_title (s : Store) :
    (restart s).read Kanon.nayuki.register = s.read Kanon.nayuki.register ∧
    (restart s).read Kanon.mai.register = s.read Kanon.mai.register := by
  simp [restart,Store.read_write,Kanon.nayuki,Kanon.mai]

theorem reset_on_new_game (s : Store) (k : Slot)
    (a : k ≠ Kanon.nayuki.register) (b : k ≠ Kanon.mai.register) :
    (restart s).read k = 0 := by
  simp [restart,Store.read_write,a,b]
  rfl

def linked (source : String) (saved : Option Store) (entry : Store) (heard : Bool) :=
  Air.validLink source "seen163" && saved.any fun s =>
    (Air.handoff heard source).eval s && Replay.project s == entry

theorem handoff_write {source saved entry heard} (ok : linked source saved entry heard = true) :
    source = "seen241+415282" ∧ ∃ s, saved = some s ∧
      ∀ k, entry.read k = if Air.retained k then s.read k else 0 := by
  cases saved with
  | none => simp [linked] at ok
  | some s =>
    simp [linked,Air.validLink] at ok
    exact ⟨ok.1,s,rfl,fun k => by rw [← ok.2.2]; exact Replay.projected s k⟩

-- Keep the SUMMER gallery flag separately from the five chapter clears
-- and DREAM record. This models a restart, not a native bank reload.
private def carry (s : Store) : Store :=
  Air.clears.foldl (fun t (k,_) => t.write k (s.read k)) ((Replay.project s).write 12079 (s.read 12079))

/-- Decoded title flags and a conditional DREAM handoff. The original
DREAM exit and its saved record are checked separately in checkJourneys. -/
def airChoice (s : Store) (counter : UInt32) (index root : Nat) (scene : String)
    (history : Nat) : Bool :=
  index < airChapterCount s counter &&
  Air.clears.all (fun (k,_) => s.read k == 0 || s.read k == 1) &&
  match index with
  | 0 => root == 0 && scene == "seen170" && history == 0
  | 1 => root == 1 && scene == "seen700" && history == 0
  | 2 => root == 3 + history && scene == "seen163" && history < 2 &&
      (Air.handoff (history == 1) "seen241+415282").eval s
  | 3 => root == 2 && scene == "seen800" && history == 0
  | _ => false

def kanonStart (s : Store) (root : Nat) :=
  root < 4 && restart s == Kanon.initial root

/-- The ordinary selector, reset and carry are model inputs. Check the
actual compiled entry and both frame boundaries for each episode. -/
def checkAdmission (p : Compiled) (g : Graph) (air : Bool) (root : Nat)
    (prior start : State) : Bool :=
  g.roots[root]?.any fun r =>
    prior.cursor.isNone && prior.stack.isEmpty && p.scenes[r.entry]? == some r.scene &&
    (p.program.fetch ⟨r.entry,0⟩).isSome &&
    start == state ⟨r.entry,0⟩ [] (if air then carry prior.regs else restart prior.regs) &&
    if air then
      [0,1,2,3].any fun i => airChoice prior.regs 0 i root r.scene r.history
    else r.scene == "seen050" && r.history == root && kanonStart prior.regs root

def admission (p : Compiled) (g : Graph) (air : Bool) : Admission :=
  fun prior start => ∃ root, checkAdmission p g air root prior start = true

theorem Witness.admitted {p : Compiled} (w : Witness p) (g : Graph) (air : Bool)
    (ok : ∀ e ∈ w.assumptions, ∃ root, checkAdmission p g air root e.1 e.2 = true) :
    Journey p (admission p g air) w.title w.exits :=
  w.valid _ ok

structure Checked (p : Compiled) (g : Graph) (air : Bool) extends Witness p where
  entries : ∀ e ∈ assumptions, admission p g air e.1 e.2
  journey : Journey p (admission p g air) title exits

def initial (p : Compiled) (g : Graph) (air : Bool) : Checked p g air :=
  let w := fresh p
  have empty : ∀ e ∈ w.assumptions, admission p g air e.1 e.2 := by simp [w,fresh]
  ⟨w,empty,w.admitted g air empty⟩

namespace MultiRun

/-- Conditional on admitted episodes, reset preserving system flags, and
the certified DREAM record. Other exits ignore the heard parameter. -/
structure Episode where
  exit : String
  heard : Bool := false

def dream (e : Episode) : Option Bool :=
  if Air.validLink e.exit "seen163" then some e.heard else none

def records (air : Bool) (s t : Store) (e : Episode) : Bool :=
  !air || t.read 12019 == (match dream e with | some b => (b.toNat : Int) | none => s.read 12019)

end MultiRun

def episode {p : Compiled} (air : Bool) (g : Graph) (prior : Checked p g air) (root : Nat)
    (s : Store) (goal : String) (heard : Option Bool := none) : Except String (Checked p g air) := do
  let some r := g.roots[root]? | throw "Missing root"
  let d ← Guidance.distances g.rows (Required.parents g.rows) fun i =>
    Commit.target g.rows goal i && heard.all (fun b => g.heard.contains i == b)
  unless d[r.row]! > 0 do throw s!"Missing episode witness {goal}"
  let path ← Guidance.witness g.rows d r.row
  let start := state ⟨r.entry,0⟩ [] s
  if h : checkAdmission p g air root prior.title start then
    let ⟨w,step⟩ ← finish prior.toWitness (start := start) ⟨start,.refl⟩ goal path.toList 10000
    unless MultiRun.records air prior.title.regs w.title.regs ⟨goal,heard.getD false⟩ do
      throw s!"Incorrect DREAM projection at {goal}"
    have entries : ∀ e ∈ w.assumptions, admission p g air e.1 e.2 := by
      rw [step]
      intro e mem
      rcases List.mem_cons.mp mem with rfl | earlier
      · exact ⟨root,h⟩
      · exact prior.entries e earlier
    return ⟨w,entries,w.admitted g air entries⟩
  else throw "Invalid title admission"

/-- Exercise the actual VM on both sides of each conditional restart.
No assumed admission is exported as a title unlock. -/
def checkJourneys (p : Compiled) (g : Graph) (air : Bool) : Except String Unit := do
  if air then
    for heard in [false,true] do
      let old ← episode true g (initial p g true) 0 (carry {}) "seen241+415282" (some (!heard))
      let dream ← episode true g old 0 (carry old.title.regs) "seen241+415282" (some heard)
      unless old.title.regs.read 12019 != dream.title.regs.read 12019 do throw "Stale DREAM record"
      let kano ← episode true g dream 0 (carry dream.title.regs) "seen501+483426"
      let minagi ← episode true g kano 0 (carry kano.title.regs) "seen610+295948"
      let summer ← episode true g minagi 1 (carry minagi.title.regs) "seen703+119682"
      let entry := carry summer.title.regs
      unless summer.title.regs.read 12079 == 1 && entry.read 12079 == 1 do
        throw "Missing SUMMER gallery flag"
      unless linked dream.exits.head! (some dream.title.regs) (Replay.project entry) heard do
        throw "Changed DREAM record"
      let bird ← episode true g summer (3 + heard.toNat) entry "seen420+355798"
      unless Air.clears.all (fun (k,_) => bird.title.regs.read k == 1) do throw "Lost chapter clear"
      let sky ← episode true g bird 2 (carry bird.title.regs) "seen800+115280"
      unless sky.title.regs.read 12079 == 1 do throw "Lost gallery flag"
  else
    for first in [Kanon.mai,Kanon.nayuki] do
      let other := if first.bit == Kanon.mai.bit then Kanon.nayuki else Kanon.mai
      let one ← episode false g (initial p g false) 0 (Kanon.initial 0) first.exit
      let root := 2 ^ first.bit
      let saved := restart one.title.regs
      unless saved == Kanon.initial root do throw "Missing first clear"
      let again ← episode false g one root saved first.exit
      unless restart again.title.regs == saved do throw "Repeated clear changed history"
      let both ← episode false g again root (restart again.title.regs) other.exit
      unless restart both.title.regs == Kanon.initial 3 do throw "Lost prior clear"
      let followUp := fun (prior : Checked p g false) history => do
        let before := restart prior.title.regs
        let after ← episode false g prior history before "seen248+235764"
        unless restart after.title.regs == before do throw "Follow-up changed history"
      followUp both 3
      if first.bit == Kanon.mai.bit then followUp one root

open Persistence

/-- Each title admission starts at a checked root with the projected store.
The exit names determine the write log, including repeated overwrites. -/
inductive Restarts (p : Compiled) (g : Graph) (admit : Admission) (project : Store → Store) :
    Store → List String → Store → Prop where
  | nil (s) : Restarts p g admit project s [] s
  | play {s xs t u start c line} (before : Restarts p g admit project s xs t)
      (entry : admit ⟨none,[],t⟩ (state start [] (project t)))
      (root : Point.mk start [] [] ∈ initialPoints g)
      (run : Reachable p.program (state start [] (project t)) (state c [] u))
      (exit : p.program.fetch c = some ⟨line,.returnmenu⟩) :
      Restarts p g admit project s (site p c line::xs) u

theorem restart_trace_preserves {p g air table k admit project s xs t}
    (ok : closed p g air table = true) (slot : tracked air k = true)
    (projection : ∀ store : Store, (project store : Store).read k = store.read k)
    (run : Restarts p g admit project s xs t) :
    t.read k = applyWrites k (s.read k) (xs.reverse.flatMap (expectedWrites air)) := by
  induction run with
  | nil => rfl
  | play _ _ root episode exit ih =>
    rw [episode_read ok slot root episode exit,projection,ih]
    simp [applyWrites]

namespace MultiRun

def sets (air : Bool) (k : Slot) (e : Episode) :=
  applyWrites k 0 (expectedWrites air e.exit) == 1

def flags (air : Bool) : List Episode → Slot → Int
  | [], _ => 0
  | e::es, k =>
    if air && k == 12019 then
      match dream e with
      | some b => b.toNat
      | none => flags air es k
    else if sets air k e then 1 else flags air es k

theorem latest (es : List Episode) :
    flags true es 12019 = ((es.findSome? dream).getD false).toNat := by
  induction es with
  | nil => rfl
  | cons e es ih => cases h : dream e <;> simp [flags,List.findSome?,h,ih]

theorem clear_value (air : Bool) (es : List Episode) (k : Slot) (h : k ≠ 12019) :
    flags air es k = if es.any (sets air k) then 1 else 0 := by
  induction es with
  | nil => rfl
  | cons e es ih => cases a : sets air k e <;> simp [flags,h,ih,a]

theorem latest_restart (xs : List (Persistence.Action Episode)) (old : Store) :
    let s := ({} : Journal Episode).run xs
    flags true (s.run [.crashRestart,.reloadScenarioSlot old,.query]).live 12019 =
      ((s.disk.findSome? dream).getD false).toNat :=
  latest _

theorem clear_writes (air : Bool) (es : List Episode) (k : Slot) (h : k ≠ 12019)
    (checked : ∀ e ∈ es, ∀ old ∈ [0,1], applyWrites k old (expectedWrites air e.exit) =
      if sets air k e then 1 else old) :
    flags air es k = applyWrites k 0 (es.reverse.flatMap (fun e => expectedWrites air e.exit)) := by
  induction es with
  | nil => rfl
  | cons e es ih =>
    have mem : flags air es k ∈ [0,1] := by rw [clear_value _ _ _ h]; split <;> simp
    have eq := checked e (by simp) _ mem
    have step := ih (fun a ha => checked a (by simp [ha]))
    rw [List.reverse_cons,List.flatMap_append]
    simp only [List.flatMap_cons,List.flatMap_nil,List.append_nil,applyWrites,List.foldl_append]
    unfold applyWrites at step eq
    rw [← step,eq]
    simp [flags,h]

/-- Instantiate with either surviving journal. The VM witness supplies
title admission for each retained episode. The reset must preserve the
clear slot, and the checked exit table must preserve or set it. -/
theorem admitted_clear {p g air table k project t} (es : List Episode)
    (ok : closed p g air table = true) (slot : tracked air k = true) (h : k ≠ 12019)
    (reset : ∀ s : Store, (project s : Store).read k = s.read k)
    (run : Restarts p g (admission p g air) project {} (es.map Episode.exit) t)
    (checked : ∀ e ∈ es, ∀ old ∈ [0,1], applyWrites k old (expectedWrites air e.exit) =
      if sets air k e then 1 else old) :
    t.read k = flags air es k := by
  rw [restart_trace_preserves ok slot reset run,clear_writes air es k h checked]
  have zero : ({} : Store).read k = 0 := by simp [Store.read]
  simp [zero,← List.map_reverse,List.flatMap_map,Function.comp_def]

theorem flushed_monotone (air : Bool) (xs ys : List (Persistence.Action Episode)) (k : Slot) (h : k ≠ 12019)
    (done : flags air (({} : Journal Episode).run xs).disk k = 1) :
    flags air (({} : Journal Episode).run (xs ++ ys)).disk k = 1 := by
  have ok := (Journal.durable ({} : Journal Episode) xs (List.suffix_refl _)).2
  obtain ⟨pre,eq⟩ := (Journal.durable _ ys ok).1
  rw [clear_value _ _ _ h] at done ⊢
  rw [show ({} : Journal Episode).run (xs ++ ys) = (({} : Journal Episode).run xs).run ys
    by simp [Journal.run],← eq,List.any_append]
  split at done <;> simp_all

/-- Only the six inputs to the decoded AIR queries are projected. -/
def title (es : List Episode) : Store :=
  [12073,12074,12075,12076,12077,12079].foldl
    (fun s k => s.write k (flags true es k)) {}

theorem queries (es : List Episode) (counter : UInt32) :
    let has := fun k => es.any (sets true k)
    airChapterCount (title es) counter =
      (if counter = 1 ∨ has 12077 then 4 else if has 12076 then 3
       else if has 12073 && has 12074 && has 12075 then 2 else 1) ∧
    (airGalleryPages (title es) counter = 4 ↔ has 12079 ∨ counter = 1) := by
  dsimp only
  rw [air_gallery_four_iff]
  simp only [airChapterCount,airStage,title,List.foldl_cons,List.foldl_nil,Store.read_write]
  simp (config := {decide := true}) only [ite_true, ite_false, clear_value _ _ 12073 (by decide),
    clear_value _ _ 12074 (by decide), clear_value _ _ 12075 (by decide),
    clear_value _ _ 12076 (by decide), clear_value _ _ 12077 (by decide),
    clear_value _ _ 12079 (by decide)]
  generalize es.any (sets true 12073) = a
  generalize es.any (sets true 12074) = b
  generalize es.any (sets true 12075) = c
  generalize es.any (sets true 12076) = d
  generalize es.any (sets true 12077) = e
  generalize es.any (sets true 12079) = f
  simp <;> (repeat' split) <;> simp_all

def clearSlots (air : Bool) : List Slot :=
  if air then [12073,12074,12075,12076,12077,12079] else [12001,12002]

def clearRule (air : Bool) (e : Episode) (k : Slot) (old : Int) :=
  tracked air k && applyWrites k old (expectedWrites air e.exit) ==
    (if sets air k e then 1 else old)

def reset (air : Bool) (s : Store) := if air then carry s else restart s

/-- Chronological actions. A completed snapshot replaces disk, startup
clears before loading, and scenario reload frames both system copies. -/
inductive Admitted (p : Compiled) (g : Graph) (air : Bool) :
    List (Persistence.Action Episode) → Snapshots → Prop where
  | fresh : Admitted p g air [] {}
  | finish {xs s start c line t heard} (prev : Admitted p g air xs s)
      (entry : admission p g air ⟨none,[],s.live⟩ (state start [] (reset air s.live)))
      (root : Point.mk start [] [] ∈ initialPoints g)
      (run : Reachable p.program (state start [] (reset air s.live)) (state c [] t))
      (exit : p.program.fetch c = some ⟨line,.returnmenu⟩)
      (record : records air s.live t ⟨site p c line,heard⟩ = true)
      (rule : ∀ k ∈ clearSlots air, ∀ old ∈ [0,1],
        clearRule air ⟨site p c line,heard⟩ k old = true) :
      Admitted p g air (xs ++ [.finish ⟨site p c line,heard⟩]) ⟨t,s.disk,{}⟩
  | flush {xs s} (prev : Admitted p g air xs s) :
      Admitted p g air (xs ++ [.flush]) {s with disk := s.live}
  | crash {xs s} (prev : Admitted p g air xs s) :
      Admitted p g air (xs ++ [.crashRestart]) ⟨s.disk,s.disk,{}⟩
  | reload {xs s} (prev : Admitted p g air xs s) (old : Store) :
      Admitted p g air (xs ++ [.reloadScenarioSlot old]) {s with scenario := old}
  | query {xs s} (prev : Admitted p g air xs s) :
      Admitted p g air (xs ++ [.query]) s

theorem reset_clear (air : Bool) (s : Store) (k : Slot) (mem : k ∈ clearSlots air) :
    (reset air s).read k = s.read k ∧ k ≠ 12019 := by
  cases air <;> simp [clearSlots] at mem
  · rcases mem with rfl | rfl <;> simp [reset,restart,Kanon.nayuki,Kanon.mai,Store.read_write]
  · rcases mem with rfl | rfl | rfl | rfl | rfl | rfl <;>
      simp [reset,carry,Air.clears,Store.read_write]

def Agrees (air : Bool) (s : Store) (es : List Episode) : Prop :=
  (∀ k ∈ clearSlots air, s.read k = flags air es k) ∧
  (air = true → s.read 12019 = flags true es 12019)

theorem lockstep {p g air table xs s} (ok : closed p g air table = true)
    (trace : Admitted p g air xs s) :
    let j := ({} : Journal Episode).run xs
    Agrees air s.live j.live ∧ Agrees air s.disk j.disk ∧ s.scenario = j.scenario := by
  induction trace with
  | fresh =>
    have init : Agrees air {} [] := by simp [Agrees,Store.read,flags]
    exact ⟨init,init,rfl⟩
  | @finish xs s start c line t heard prev _ root run exit record rule ih =>
    simp only [Journal.run,List.foldl_append,List.foldl_cons,List.foldl_nil,Journal.step]
    refine ⟨⟨?_,?_⟩,ih.2.1,trivial⟩
    · intro k mem
      obtain ⟨resetEq,ne⟩ := reset_clear air s.live k mem
      have prior := ih.1.1 k mem
      have bit : s.live.read k ∈ [0,1] := by
        rw [prior,clear_value _ _ _ ne]
        split <;> simp
      have h := rule k mem _ bit
      simp only [clearRule,Bool.and_eq_true,beq_iff_eq] at h
      rw [episode_read ok h.1 root run exit,resetEq,h.2,prior]
      simp [flags,ne,Journal.run]
    · intro eq
      subst air
      simp [records] at record
      rw [record,ih.1.2 rfl]
      simp [flags,Journal.run]
  | flush _ ih => simp only [Journal.run,List.foldl_append]; exact ⟨ih.1,ih.1,ih.2.2⟩
  | crash _ ih => simp only [Journal.run,List.foldl_append]; exact ⟨ih.2.1,ih.2.1,rfl⟩
  | reload _ _ ih => simp only [Journal.run,List.foldl_append]; exact ⟨ih.1,ih.2.1,rfl⟩
  | query _ ih => simp only [Journal.run,List.foldl_append]; exact ih

def AirView (s : Store) (es : List Episode) (counter : UInt32) : Prop :=
  s.read 12019 = ((es.findSome? dream).getD false).toNat ∧
  airChapterCount s counter = airChapterCount (title es) counter ∧
  airGalleryPages s counter = airGalleryPages (title es) counter

theorem air_view {s es} (h : Agrees true s es) (counter) : AirView s es counter := by
  refine ⟨(h.2 rfl).trans (latest es),?_⟩
  simp [airChapterCount,airStage,airGalleryPages,title,Store.read_write,
    h.1 12073 (by decide),h.1 12074 (by decide),h.1 12075 (by decide),
    h.1 12076 (by decide),h.1 12077 (by decide),h.1 12079 (by decide)]

theorem admitted_queries {p g table xs s} (ok : closed p g true table = true)
    (trace : Admitted p g true xs s) (counter : UInt32) :
    let j := ({} : Journal Episode).run xs
    AirView s.live j.live counter ∧ AirView s.disk j.disk counter :=
  ⟨air_view (lockstep ok trace).1 _,air_view (lockstep ok trace).2.1 _⟩

theorem admitted_restart {p g table xs s} (ok : closed p g true table = true)
    (trace : Admitted p g true xs s) (old : Store) :
    let j := ({} : Journal Episode).run xs
    Admitted p g true (xs ++ [.crashRestart,.reloadScenarioSlot old,.query]) ⟨s.disk,s.disk,old⟩ ∧
    s.disk.read 12019 = ((j.disk.findSome? dream).getD false).toNat := by
  refine ⟨?_,(admitted_queries ok trace 0).2.1⟩
  simpa only [List.append_assoc,List.cons_append,List.nil_append] using
    ((trace.crash.reload old).query)

/-- Check the set-or-preserve abstraction against every certified terminal,
including the transient zero in AIR's 12077 sequence. -/
def check (air : Bool) (g : Graph) : Except String Unit := do
  for r in g.rows do
    if r.children.isEmpty then
      for k in clearSlots air do
        for old in [0,1] do
          unless clearRule air ⟨r.site,false⟩ k old do
            throw s!"Non-monotone exit {r.site}/{k}"

end MultiRun

end KeyGuides.Unlock
