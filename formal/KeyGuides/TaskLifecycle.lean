import KeyGuides.Opaque
import KeyGuides.Gallery
import KeyGuides.RetryProgress

namespace KeyGuides.TaskLifecycle
open Lean Gallery Persistence.Retry

structure Inventory where
  calls : List TaskCall
  directory : List String
  dispatch : Nat
  handlers : List (List Nat)
  signed : List Nat
  stores : List (Nat × Int)
  tails : List (List Nat)
  deriving FromJson, ToJson

def canonical (a : Inventory) := (toJson a).compress ++ "\n"

def directory (air : Bool) : List String :=
  if air then ["task::AllOut", "task::EyeCatch", "task::EndRoll995", "task::EndRoll900", "task::Event996_LEAF", "task::Flash", "task::EventScroll", "task::Flash_CHAR"]
  else ["task::AllOut", "task::Moji000", "task::Moji269", "task::Moji414", "task::Moji415",
    "task::Moji424", "task::Moji511", "task::Moji512", "task::Moji513", "task::Moji514", "task::WhiteFlash", "task::Kanon_EndRoll", "task::Snow"]

def handlers (air : Bool) : List (List Nat) :=
  if air then [
    [0x3,0x2f52e3,0x499030,0x35ef30,0x35f270,0x35f020,0x21260],
    [0x4,0x2f5243,0x498d88,0x35c830,0x35ce90,0x35cb20,0x21260],
    [0x5,0x2f5383,0x499388,0x360070,0x360330,0x360240,0x21260],
    [0x6,0x2f5423,0x4999a0,0x362230,0x3627e0,0x362ab0,0x21260],
    [0x7,0x2f5563,0x4996d0,0x361770,0x361a10,0x360240,0x21260],
    [0x8,0x2f54c3,0x4999a0,0x362230,0x3627e0,0x362ab0,0x21260]]
  else [
    [0x2,0x2ef9a3,0x495ce0,0x355a20,0x355f70,0x20da0,0x20da0],
    [0x3,0x2efa43,0x495f80,0x357150,0x357890,0x20da0,0x20da0],
    [0x4,0x2efae3,0x496220,0x3581c0,0x3584a0,0x20da0,0x20da0],
    [0x5,0x2efb83,0x4964c0,0x3591e0,0x3596c0,0x20da0,0x20da0],
    [0x6,0x2efc23,0x496760,0x35a020,0x35a420,0x20da0,0x20da0],
    [0x7,0x2efcc3,0x496a00,0x35a750,0x35aa80,0x20da0,0x20da0],
    [0x8,0x2efd63,0x496ca0,0x35ba50,0x35be60,0x20da0,0x20da0],
    [0x9,0x2efe03,0x496f40,0x35c820,0x35cc60,0x20da0,0x20da0],
    [0xa,0x2efea3,0x4971e0,0x35db90,0x35dfd0,0x20da0,0x20da0],
    [0xc,0x2ef7c3,0x495a40,0x3514d0,0x351a20,0x351740,0x20da0],
    [0xd,0x2ef903,0x497480,0x20efc0,0x35e8e0,0x20da0,0x20da0]]

def tails (air : Bool) : List (List Nat) :=
  if air then [[0x35ff57],[0x35ea6f],[0x36077a],[0x362aa4],[0x361f51],[0x362aa4]]
  else [[0x3569b9],[0x358122,0x357ea5],[0x35915c,0x358e30],[0x359fa3,0x359af0],
    [0x35a64e,0x35a620],[0x35b4ae],[0x35c7fa,0x35c247],[0x35d662],
    [0x35e873,0x35e3c0],[0x3554c2],[0x35f842,0x35f174]]

def looping (air : Bool) (key : Nat) : Bool :=
  ((handlers air).zip (tails air)).any fun (h,t) => h.head? == some key && t.length == 2


def stateStores (air : Bool) : List (Nat × Int) :=
  if air then [(0x35cc17,-1),(0x35cdca,-1),(0x35d359,101),(0x35d372,2),(0x35e6c1,-1),
    (0x35f109,-1),(0x35f22d,-1),(0x35f399,100),(0x35f583,102),(0x35fbfe,-1)]
  else [(0x3515a1,-1),(0x351864,2),(0x351981,2),(0x352132,-1),(0x3534bf,-1)]

def breakdown (air : Bool) : List (Nat × Nat) :=
  if air then [(3,1),(4,3),(5,2),(6,16),(7,3),(8,1)]
  else [(2,366),(3,7),(4,22),(5,9),(6,4),(7,30),(8,32),(9,24),(10,8),(12,6),(13,13)]

def histogram (a : Inventory) :=
  (a.handlers.map fun h => (h.headD 0,a.calls.countP (·.key == h.headD 0)))

def valid (air : Bool) (a : Inventory) (c : TaskCall) : Bool :=
  let bytes := air && (c.key == 6 || c.key == 8)
  let snow := !air && c.key == 13
  let payload := if bytes then c.args.length else if snow then 4 else 2 * c.args.length
  let size := payload + (if c.opcode == 0x7c then 6 else if c.opcode == 0x17c then 8 else 10)
  [0x7c,0x17c,0x37c].contains c.opcode && c.key > 0 &&
    a.directory[c.key-1]? == some c.task && a.handlers.any (·.head? == some c.key) &&
    c.after == c.pc + size + size % 2 && c.pc % 2 == 0 &&
    (if snow then c.args == [0,1,-1] else c.args.all fun n =>
      if bytes then 0 ≤ n && n < 256 else -32768 ≤ n && n < 32768)

def aliases (a : Inventory) :=
  [("0x17c",0x17c),("0x37c",0x37c),("0x7c",0x7c)].map fun (s,n) =>
    (s,a.calls.countP (fun (c : TaskCall) => c.opcode == n))

def retryAliases (air : Bool) :=
  ((records (inventory air)).filter fun r => ["0x7c","0x17c","0x37c"].contains r.1)

def anchors (air : Bool) (cs : List TaskCall) :=
  cs.filter fun c => if air then [3,4,7].contains c.key else c.key == 12

inductive Result where
  | retry | absent | occupied | suppressed | start | update | cleanup | ignored
  deriving DecidableEq, Repr

structure Entry where
  poll : Poll := {task := true}
  dc5 : Bool := false
  dc8 : Bool := false
  object : Bool := false
  inhibit : Bool := false

def scroll (arg : Int) (present : Bool) : Result :=
  if arg = 1 then .start else if arg = 0 then .cleanup
  else if arg = 2 && present then .update else .ignored

def mojiRetry (key : Nat) (n : Int) (p : Poll) :=
  let normal := !(1 ≤ p.mode && p.mode ≤ 5)
  if n < 0 then
    normal && childWait p &&
      (if [2,7,9].contains key then blocked false p .child
       else blocked false {p with directEntry := false} .entryInput ||
         (key == 3 && [.fadeA,.fadeB,.fadeC].any (blocked false p)))
  else if n == 0 && key != 5 then false
  else if [3,6,8].contains key then blocked false {p with directEntry := true} .entryInput
  else blocked false p .entry

/-- The poll selects the reached entry tests. A start requests activation,
    which can be deferred by the child or scheduler. -/
def enter (air : Bool) (key : Nat) (args : List Int) (e : Entry) : Result :=
  let p := e.poll
  let n := args.headD 0
  if !p.task then .absent
  else if p.dc1 && (p.e04 || p.skip) then
    if blocked air p .dispatch then .retry else .occupied
  else if !air && key ≤ 10 then
    if mojiRetry key n p then .retry
    else if n < 0 then .update else if n = 0 then .cleanup
    else if 1 ≤ p.mode && p.mode ≤ 5 then .suppressed else .start
  else if p.mode > 0 || e.inhibit then .suppressed
  else if air && key == 7 then scroll n e.object
  else if air && key == 5 && n == 0 then .cleanup
  else if !air && key == 13 && e.object then .update
  else .start

def nextPC (c : TaskCall) (r : Result) := if r = .retry then c.pc else c.after

def suspend (air : Bool) (key : Nat) (e : Entry) : Result → Bool
  | .occupied => e.dc8 || e.dc5
  | .absent => false
  | .retry => true
  | .start => e.dc8 || (if air then key == 3 || key == 4 else key == 12)
  | _ => e.dc8

theorem busy (air k args e) (h : e.poll.task = true)
    (b : e.poll.dc1 && (e.poll.e04 || e.poll.skip)) :
    enter air k args e = if blocked air e.poll .dispatch then .retry else .occupied := by
  simp [enter,h,b]

theorem returns (c : TaskCall) (forward : c.pc < c.after) (r : Result) :
    (nextPC c r = c.pc ↔ r = .retry) ∧ (nextPC c r = c.after ↔ r ≠ .retry) := by
  unfold nextPC
  split <;> simp_all [Nat.ne_of_lt forward,(Nat.ne_of_lt forward).symm]

theorem scroll_modes (n : Int) (obj : Bool) :
    (scroll n obj = .start ↔ n = 1) ∧ (scroll n obj = .cleanup ↔ n = 0) ∧
    (scroll n obj = .update ↔ n = 2 ∧ obj) := by
  unfold scroll
  cases obj <;> by_cases a : n = 1 <;> by_cases b : n = 0 <;> by_cases c : n = 2 <;> simp_all <;> omega

inductive Phase where
  | air900 | air995 | kanon | tail
  deriving DecidableEq, Repr

structure Roll where
  phase : Phase
  state : Int
  deriving DecidableEq, Repr

/-- State at the first switch after the initial wait, and the optional delay in ms. -/
def kanonStart (arg delay : Int) : Roll × Int :=
  if arg = 0 then (⟨.kanon,102⟩,0) else (⟨.kanon,100⟩,delay)

def callback (r : Roll) :=
  match r.phase with
  | .air900 => callback900 r.state
  | .air995 => callback995 r.state
  | .kanon | .tail => callbackKanon r.state

structure Input where
  mask : Bool := false
  mode : Int := 0
  unlocked : Bool := false
  key13 : Bool := false
  pointerHit : Bool := false
  veto : Bool := false
  fadeBusy : Bool := false
  childBlocked : Bool := false
  tailStarted : Bool := false

def requested (r : Roll) (i : Input) :=
  (!i.childBlocked || r.phase == .air900 || r.phase == .air995) &&
  !i.fadeBusy && (i.mask || ((i.mode == 1 || (i.mode == 0 && i.unlocked)) &&
    (i.key13 || i.pointerHit) && !i.veto))

inductive Action where
  | wait | advance (next : Roll) | cancel | fade | finish | release
  deriving DecidableEq, Repr

/-- A released timer executes one switch arm. Negative signed states
    bypass the switch. In Kanon state 2 the deferred increment precedes
    dispatch of arm 3 on the next released timer. -/
def advance (r : Roll) : Action :=
  let s := r.state
  let go := fun n => Action.advance {r with state := n}
  if s < 0 then .release else
  match r.phase with
  | .air900 =>
    if s = 1 then go 101 else if s = 101 then go 2
    else if s ≤ 80 then go (s+1) else .finish
  | .air995 =>
    if s = 102 then go 0 else if s = 100 || s = 101 || s < 8 then go (s+1)
    else if s = 8 then .finish else .wait
  | .kanon =>
    if s = 101 || s = 102 then go 0 else if s = 100 || s < 4 then go (s+1)
    else if s = 4 then .finish else .wait
  | .tail => if s < 2 then go (s+1) else if s = 2 then .finish else .wait

def interrupt (r : Roll) (started : Bool) : Action :=
  match r.phase with
  | .air900 | .air995 => .cancel
  | .kanon => .fade
  | .tail => if r.state == 2 || (r.state == 0 && !started) then .wait
    else .advance ⟨.tail,2⟩

def step (r : Roll) (i : Input) (ready : Bool) : Action :=
  if callback r && requested r i then interrupt r i.tailStarted
  else if ready then advance r else .wait

/-- Signed +DDC after a switch arm or callback. The two AIR terminal
    paths share the sentinel while retaining distinct actions. -/
def stateAfter (r : Roll) : Action → Int
  | .finish | .cancel => -1
  | .advance next => next.state
  | _ => r.state

def Eligible (r : Roll) : Prop :=
  match r.phase with
  | .air900 => 1 ≤ r.state
  | .air995 => 1 ≤ r.state ∧ r.state ≤ 50
  | .kanon | .tail => (0 ≤ r.state ∧ r.state ≤ 50) ∨ r.state = 101

theorem callback_iff (r : Roll) : callback r = true ↔ Eligible r := by
  cases r with
  | mk phase s => cases phase <;> simp [Eligible,callback,callback900,callback995,callbackKanon]

theorem air_cancel (r : Roll) (air : r.phase = .air900 ∨ r.phase = .air995)
    (i : Input) (ready : Bool) :
    step r i ready = .cancel ↔ Eligible r ∧ requested r i = true := by
  rw [← callback_iff]
  unfold step
  split
  · rename_i h
    rw [Bool.and_eq_true] at h
    rcases air with a | a <;> simp [interrupt,a,h]
  · rename_i h
    rw [Bool.and_eq_true] at h
    simp only [h,iff_false]
    intro impossible
    rcases air with a | a <;> simp [advance,a] at impossible
    all_goals repeat' first | split at impossible | contradiction

theorem terminal_store (r : Roll) (a : Action) (endPath : a = .cancel ∨ a = .finish) :
    stateAfter r a = -1 := by rcases endPath with rfl | rfl <;> rfl

/-- Delays written by arms 100, 101 and 102 in 60 Hz units. -/
def delayTicks (state ms : Int) : Int :=
  if state = 100 then (ms * 60).tdiv 1000
  else if state = 101 then ((15000 - ms) * 60).tdiv 1000
  else if state = 102 then 900 else 0

theorem kanon_delay :
    delayTicks 100 4000 = 240 ∧ delayTicks 101 4000 = 660 ∧ delayTicks 102 0 = 900 := by decide


theorem exclusion (r : Roll) (no : callback r = false) (i : Input) (ready : Bool) :
    step r i ready = if ready then advance r else .wait := by simp [step,no]

theorem cancellation (r : Roll) (i : Input) :
    step r i false = if callback r && requested r i then interrupt r i.tailStarted else .wait := by
  simp [step]

theorem signed_exit (r : Roll) (neg : r.state < 0) (i : Input) :
    step r i true = .release := by
  have h : callback r = false := by
    cases r with
    | mk phase s =>
      cases phase <;> simp [callback,callback900,callback995,callbackKanon] at * <;> omega
  simp [step,h,advance,neg]

theorem progress900 (s : Int) (lo : 2 ≤ s) (hi : s ≤ 80) :
    advance ⟨.air900,s⟩ = .advance ⟨.air900,s+1⟩ := by
  simp [advance,hi,show ¬s < 0 by omega,show s ≠ 1 by omega,show s ≠ 101 by omega]

theorem kanon_modes :
    kanonStart 0 4000 = (⟨.kanon,102⟩,0) ∧ kanonStart 1 4000 = (⟨.kanon,100⟩,4000) ∧
    advance ⟨.kanon,102⟩ = .advance ⟨.kanon,0⟩ ∧
    advance ⟨.kanon,100⟩ = .advance ⟨.kanon,101⟩ ∧
    advance ⟨.kanon,101⟩ = .advance ⟨.kanon,0⟩ := by decide

/-- +8 is independent of the per-frame +60 routine. A broadcast
    invokes +260 on the registered list, not an unconditional stop. -/
inductive Effect where
  | none | broadcast | stop
  deriving DecidableEq

structure Signals where
  input : Input := {}
  ownerReady : Bool := false
  skipActive : Bool := false
  reg26013 : Int := 0
  flashEnabled : Bool := false
  forced : Bool := false

def auxiliaryCallback (air : Bool) (key : Nat) (s : Signals) : Effect :=
  if !air then .none
  else if key == 5 || key == 7 then
    if s.ownerReady && s.input.mask then .broadcast else .none
  else if (key == 6 || key == 8) && ((s.flashEnabled && s.input.mask) || s.forced) then .stop
  else .none

def skipAfterBroadcast (s : Signals) :=
  s.skipActive || (s.ownerReady && s.input.mask && s.reg26013 == 0)

theorem auxiliary_exclusions (k : Nat) (s : Signals) :
    auxiliaryCallback false k s = .none ∧
    (auxiliaryCallback true k s = .stop ↔
      (k = 6 ∨ k = 8) ∧ ((s.flashEnabled ∧ s.input.mask) ∨ s.forced)) := by
  simp [auxiliaryCallback]
  by_cases h : k = 5 ∨ k = 7
  · rcases h with rfl | rfl <;> simp <;> split <;> simp
  · cases a : s.flashEnabled <;> cases b : s.input.mask <;> simp [h,a,b] <;> omega

/-- State of the worker, separate from the script cursor. Scheduler
    observations are sampled at the particular yield being resumed. -/
inductive Worker where
  | idle | queued | running | roll (r : Roll) | draining (cancelled : Bool)
  deriving DecidableEq

structure Tick where
  signals : Signals := {}
  allocated : Bool := false
  ready : Bool := false
  cleanupDone : Bool := false
  stopped : Bool := false
  atFinalWait : Bool := false
  input92ef0 : Bool := false
  fadeLevel : Nat := 0
  tailAbort : Bool := false
  control : Int := 1
  c52 : Bool := false
  c53 : Bool := false
  c4e : Bool := false
  queuePending : Bool := false
  be8 : Bool := false
  bea : Bool := false

/-- The command cursor is committed independently of worker completion.
    A control that does not start a worker retains the existing slot. -/
structure Dispatch where
  result : Result
  pc : Nat
  suspended : Bool
  worker : Worker

def dispatch (air : Bool) (c : TaskCall) (e : Entry) (w : Worker) : Dispatch :=
  let r := enter air c.key c.args e
  ⟨r,nextPC c r,suspend air c.key e r,if r = .start then .queued else w⟩

theorem dispatch_retry (air : Bool) (c : TaskCall) (e : Entry) (w : Worker)
    (h : enter air c.key c.args e = .retry) :
    (dispatch air c e w).pc = c.pc ∧ (dispatch air c e w).suspended ∧
    (dispatch air c e w).worker = w := by simp [dispatch,h,nextPC,suspend]

theorem dispatch_start (air : Bool) (c : TaskCall) (e : Entry) (w : Worker)
    (h : enter air c.key c.args e = .start) :
    (dispatch air c e w).pc = c.after ∧ (dispatch air c e w).worker = .queued := by
  simp [dispatch,h,nextPC]

theorem dispatch_occupied (air : Bool) (c : TaskCall) (e : Entry) (w : Worker)
    (h : enter air c.key c.args e = .occupied) :
    (dispatch air c e w).pc = c.after ∧ (dispatch air c e w).worker = w ∧
    (dispatch air c e w).suspended = (e.dc8 || e.dc5) := by
  simp [dispatch,h,nextPC,suspend]

def CursorContract (air : Bool) (c : TaskCall) : Prop :=
  ∀ e w, let d := dispatch air c e w
         (enter air c.key c.args e = .retry → d.pc = c.pc ∧ d.suspended ∧ d.worker = w) ∧
         (enter air c.key c.args e = .start → d.pc = c.after ∧ d.worker = .queued) ∧
         (enter air c.key c.args e = .occupied →
           d.pc = c.after ∧ d.worker = w ∧ d.suspended = (e.dc8 || e.dc5))

theorem cursor (air : Bool) (c : TaskCall) : CursorContract air c :=
  fun e w => ⟨dispatch_retry air c e w,dispatch_start air c e w,dispatch_occupied air c e w⟩

def initial (air : Bool) (c : TaskCall) : Worker :=
  if air && c.key == 4 then .roll ⟨.air900,0⟩
  else if air && c.key == 3 then .roll ⟨.air995,100⟩
  else if !air && c.key == 12 then
    .roll (kanonStart (c.args.headD 0) (c.args[1]?.getD 0)).1
  else .running

def resumeRoll (r : Roll) (t : Tick) : Worker :=
  let i := t.signals.input
  if r.phase == .tail && t.tailAbort then .draining true
  else if r.phase == .kanon && t.fadeLevel ≥ 255 then .roll ⟨.tail,0⟩
  else match step r i t.ready with
  | .wait | .fade => .roll r
  | .advance next => .roll next
  | .cancel => .draining true
  | .finish | .release => if r.phase == .kanon && t.fadeLevel != 0 then .roll ⟨.tail,0⟩ else .draining false

/-- In the final timer loop Moji000 also checks the current owner.
    The other workers with backward jumps need a separate stop. -/
def kanonWorker (key : Nat) (t : Tick) : Worker :=
  if t.stopped then .draining true
  else if looping false key then .running
  else if t.atFinalWait && t.input92ef0 && (key != 2 || t.signals.ownerReady) then .draining true
  else if t.atFinalWait && t.ready then .draining false
  else .running

theorem worker_loop (key : Nat) (t : Tick) (h : looping false key = true) :
    kanonWorker key t = if t.stopped then .draining true else .running := by
  simp [kanonWorker,h]

theorem worker_classes :
    ((breakdown false).map Prod.fst).filter (looping false) = [3,4,5,6,8,10,13] ∧
    ((breakdown true).map Prod.fst).filter (looping true) = [] := by decide


def tick (air : Bool) (c : TaskCall) (t : Tick) : Worker → Worker
  | .idle => .idle
  | .queued => if t.allocated then initial air c else .queued
  | .roll r => resumeRoll r t
  | .draining cancelled =>
    if !t.cleanupDone then .draining cancelled
    else .idle
  | .running =>
    if !air then kanonWorker c.key t
    else if t.stopped || auxiliaryCallback air c.key t.signals == .stop then .draining true
    else if c.key == 5 || c.key == 7 then
      if t.control == 0 && ((!t.c4e && (t.queuePending || (t.be8 && t.bea))) ||
          (!t.c52 && !t.c53)) then .draining false else .running
    else if t.ready then .draining false else .running

theorem pending (air : Bool) (c : TaskCall) (t : Tick) (h : t.allocated = false) :
    tick air c t .queued = .queued := by simp [tick,h]

theorem drains (air : Bool) (c : TaskCall) (t : Tick) (b : Bool)
    (h : t.cleanupDone = false) :
    tick air c t (.draining b) = .draining b := by simp [tick,h]

open Persistence

/-- The correspondence premise covers the complete trace, including
    any indirect callback admitted by the scheduler. -/
def Frame (air : Bool) : Prop :=
  ∀ (p : Program) (e : Opaque.Evidence) (s t : Opaque.State) (ops : List String),
    Opcode.Frame (Opcode.registers p ++ Opcode.reserved air) (Opaque.setters air) →
    Opaque.Trace air e s ops t → Opaque.Preserved p air s ops t

theorem frame (air : Bool) : Frame air :=
  fun _ _ _ _ _ hf path => Opaque.multi hf path

def Schedule (air : Bool) : Prop :=
  (((breakdown false).map Prod.fst).filter (looping false) = [3,4,5,6,8,10,13] ∧
   ((breakdown true).map Prod.fst).filter (looping true) = []) ∧
  (∀ key t, looping false key = true →
    kanonWorker key t = if t.stopped then .draining true else .running) ∧
  (∀ r, callback r = true ↔ Eligible r) ∧
  (∀ r : Roll, r.phase = .air900 ∨ r.phase = .air995 → ∀ i ready,
    step r i ready = .cancel ↔ Eligible r ∧ requested r i = true) ∧
  (∀ r a, a = .cancel ∨ a = .finish → stateAfter r a = -1) ∧
  (delayTicks 100 4000 = 240 ∧ delayTicks 101 4000 = 660 ∧ delayTicks 102 0 = 900) ∧
  (∀ k s, auxiliaryCallback false k s = .none ∧
    (auxiliaryCallback true k s = .stop ↔
      (k = 6 ∨ k = 8) ∧ ((s.flashEnabled ∧ s.input.mask) ∨ s.forced))) ∧
  (∀ c t, t.allocated = false → tick air c t .queued = .queued) ∧
  (∀ c t b, t.cleanupDone = false → tick air c t (.draining b) = .draining b) ∧
  (∀ k args (e : Entry), e.poll.task = true → (e.poll.dc1 && (e.poll.e04 || e.poll.skip)) →
    enter air k args e = if blocked air e.poll .dispatch then .retry else .occupied) ∧
  (∀ (c : TaskCall), c.pc < c.after → ∀ r,
    (nextPC c r = c.pc ↔ r = .retry) ∧ (nextPC c r = c.after ↔ r ≠ .retry)) ∧
  (∀ n obj, (scroll n obj = .start ↔ n = 1) ∧ (scroll n obj = .cleanup ↔ n = 0) ∧
    (scroll n obj = .update ↔ n = 2 ∧ obj)) ∧
  (∀ r i, step r i false = if callback r && requested r i then interrupt r i.tailStarted else .wait) ∧
  (∀ r, callback r = false → ∀ i ready, step r i ready = if ready then advance r else .wait) ∧
  (∀ r : Roll, r.state < 0 → ∀ i, step r i true = .release) ∧
  (∀ s, 2 ≤ s → s ≤ 80 → advance ⟨.air900,s⟩ = .advance ⟨.air900,s+1⟩) ∧
  advance ⟨.air900,1⟩ = .advance ⟨.air900,101⟩ ∧
  advance ⟨.air900,101⟩ = .advance ⟨.air900,2⟩ ∧ advance ⟨.air900,81⟩ = .finish ∧
  advance ⟨.air995,100⟩ = .advance ⟨.air995,101⟩ ∧
  advance ⟨.air995,101⟩ = .advance ⟨.air995,102⟩ ∧
  advance ⟨.air995,102⟩ = .advance ⟨.air995,0⟩ ∧ advance ⟨.air995,8⟩ = .finish ∧
  kanonStart 0 4000 = (⟨.kanon,102⟩,0) ∧ kanonStart 1 4000 = (⟨.kanon,100⟩,4000) ∧
  advance ⟨.kanon,102⟩ = .advance ⟨.kanon,0⟩ ∧
  advance ⟨.kanon,100⟩ = .advance ⟨.kanon,101⟩ ∧
  advance ⟨.kanon,101⟩ = .advance ⟨.kanon,0⟩

theorem schedule (air : Bool) : Schedule air :=
  ⟨worker_classes,worker_loop,callback_iff,air_cancel,terminal_store,kanon_delay,auxiliary_exclusions,pending air,drains air,busy air,returns,scroll_modes,cancellation,exclusion,signed_exit,progress900,
    rfl,rfl,rfl,rfl,rfl,rfl,rfl,kanon_modes⟩

def Certified (air : Bool) (raw : String) (gallery : List TaskCall) (a : Inventory) : Prop :=
  raw.replace "\r\n" "\n" = canonical a ∧
  a.calls.length = (if air then 26 else 521) ∧
  histogram a = breakdown air ∧
  aliases a = retryAliases air ∧
  a.directory = directory air ∧
  a.dispatch = (if air then 0x197b2d else 0x193db4) ∧
  a.handlers = handlers air ∧
  a.tails = tails air ∧
  a.stores = stateStores air ∧
  a.signed = (if air then [0x35cf6e,0xddc,0x8c] else [0x351cfe,0xddc,0x7c]) ∧
  (∀ c ∈ a.calls, valid air a c = true) ∧
  anchors air a.calls = gallery ∧
  gallery = (taskInventory air).2 ∧
  hash (toJson a.calls).compress = (if air then 15408844829465970354 else 12918439159427976268) ∧
  (∀ c ∈ a.calls, CursorContract air c) ∧ Schedule air ∧ Frame air

def verify (air : Bool) (raw : String) (gallery : List TaskCall) (a : Inventory) :
    Except String (PLift (Certified air raw gallery a)) := do
  if canon : raw.replace "\r\n" "\n" = canonical a then
    if checks : a.calls.length = (if air then 26 else 521) ∧
        histogram a = breakdown air ∧
        aliases a = retryAliases air ∧
        a.directory = directory air ∧
        a.dispatch = (if air then 0x197b2d else 0x193db4) ∧
        a.handlers = handlers air ∧
        a.tails = tails air ∧
        a.stores = stateStores air ∧
        a.signed = (if air then [0x35cf6e,0xddc,0x8c] else [0x351cfe,0xddc,0x7c]) ∧
        (∀ c ∈ a.calls, valid air a c = true) ∧
        anchors air a.calls = gallery ∧
        gallery = (taskInventory air).2 ∧
        hash (toJson a.calls).compress = (if air then 15408844829465970354 else 12918439159427976268) then
      let ⟨n,hist,retry,names,dispatch,tables,ends,writes,sign,args,subset,sites,pin⟩ := checks
      return ⟨canon,n,hist,retry,names,dispatch,tables,ends,writes,sign,args,subset,sites,pin,fun c _ => cursor air c,schedule air,frame air⟩
    else throw "Invalid task inventory, operands, dispatch or lifecycle guards"
  else throw "Noncanonical task evidence"

end KeyGuides.TaskLifecycle
