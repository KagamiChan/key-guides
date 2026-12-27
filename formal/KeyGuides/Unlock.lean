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
    (goal : String) (path : List Required.Pick) : Nat → Except String (Witness p)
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
          return ⟨⟨none,[],s⟩,site p c line :: prior.exits,(prior.title,start) :: prior.assumptions,
            fun admit ok => .play (prior.valid admit fun e m => ok e (by simp [m]))
              (ok _ (List.mem_cons_self _ _)) reach h (Terminals.title_bound h s).1⟩
        | _ => throw "Return with pending frames"
      | some ⟨line,.menu ..⟩ =>
        let (id,j)::rest := path | throw "Missing answer"
        unless site p c line == id do throw "Mismatched menu"
        finish prior (← r.take (.choose j)) goal rest fuel
      | _ => finish prior (← r.take .advance) goal path fuel
    | _ => throw "Premature title"

private def episode {p : Compiled} (g : Graph) (prior : Witness p) (root : Nat)
    (s : Store) (goal : String) (heard : Option Bool := none) : Except String (Witness p) := do
  let some r := g.roots[root]? | throw "Missing root"
  let d ← Guidance.distances g.rows (Required.parents g.rows) fun i =>
    Commit.target g.rows goal i && heard.all (fun b => g.heard.contains i == b)
  unless d[r.row]! > 0 do throw s!"Missing episode witness {goal}"
  let path ← Guidance.witness g.rows d r.row
  let start := state ⟨r.entry,0⟩ [] s
  finish prior (start := start) ⟨start,.refl⟩ goal path.toList 10000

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

-- Only the five completion slots and the DREAM record are inputs to this
-- conditional experiment. No claim about the native global bank follows.
private def carry (s : Store) : Store :=
  Air.clears.foldl (fun t (k,_) => t.write k (s.read k)) (Replay.project s)

/-- Exercise the actual VM on both sides of each conditional restart.
No assumed admission is exported as a title unlock. -/
def checkJourneys (p : Compiled) (g : Graph) (air : Bool) : Except String Unit := do
  if air then
    for heard in [false,true] do
      let old ← episode g (fresh p) 0 {} "seen241+415282" (some (!heard))
      let dream ← episode g old 0 (carry old.title.regs) "seen241+415282" (some heard)
      unless old.title.regs.read 12019 != dream.title.regs.read 12019 do throw "Stale DREAM record"
      let kano ← episode g dream 0 (carry dream.title.regs) "seen501+483426"
      let minagi ← episode g kano 0 (carry kano.title.regs) "seen610+295948"
      let summer ← episode g minagi 1 (carry minagi.title.regs) "seen703+119682"
      let entry := carry summer.title.regs
      unless linked dream.exits.head! (some dream.title.regs) (Replay.project entry) heard do
        throw "Changed DREAM record"
      let bird ← episode g summer (3 + heard.toNat) entry "seen420+355798"
      unless Air.clears.all (fun (k,_) => bird.title.regs.read k == 1) do throw "Lost chapter clear"
      let _ ← episode g bird 2 (carry bird.title.regs) "seen800+115280"
  else
    for first in [Kanon.mai,Kanon.nayuki] do
      let other := if first.bit == Kanon.mai.bit then Kanon.nayuki else Kanon.mai
      let one ← episode g (fresh p) 0 (Kanon.initial 0) first.exit
      let root := 2 ^ first.bit
      let saved := restart one.title.regs
      unless saved == Kanon.initial root do throw "Missing first clear"
      let again ← episode g one root saved first.exit
      unless restart again.title.regs == saved do throw "Repeated clear changed history"
      let both ← episode g again root (restart again.title.regs) other.exit
      unless restart both.title.regs == Kanon.initial 3 do throw "Lost prior clear"
      let _ ← episode g both 3 (restart both.title.regs) "seen248+235764"
      if first.bit == Kanon.mai.bit then
        let _ ← episode g one root saved "seen248+235764"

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

end KeyGuides.Unlock
