import KeyGuides.Effects

namespace KeyGuides.Persistence.Retry
open Lean

/-- Observations at one dispatch. The scheduler supplies the path to each
    local test and the results of external calls, including input and I/O.
    A path may change on the next poll of the same story PC. -/
structure Poll where
  reached : Gate → Bool := fun _ => true
  main : Bool := true
  selector : Int := 0
  mode : Int := 0
  bypass : Bool := false
  counter : Int32 := 0
  operand : Int := 0
  busy : Bool := false
  displayReady : Bool := true
  maskActive : Bool := false
  found : Bool := true
  secondary : Int := 0
  secondaryFound : Bool := true
  active : Nat := 0
  queued : Bool := false
  loaded : Bool := true
  playing : Bool := false
  input : Bool := false
  inputPending : Bool := false
  reg26021 : Int := 0
  regTimer : Int := 0
  channelFlag : Bool := false
  channelMode : Nat := 0
  channelEnabled : Bool := false
  assetRequested : Bool := false
  assetReady : Bool := true
  otherBusy : Bool := false
  lookupEnabled : Bool := false
  skip : Bool := false
  timer : Bool := false
  transitionReady : Bool := true
  layerMissing : Bool := false
  animating : Bool := false
  pending : Nat := 0
  b46 : Bool := true
  b45 : Bool := false
  b47 : Bool := false
  task : Bool := false
  dc1 : Bool := false
  e04 : Bool := false
  d34 : Nat := 0
  child : Bool := false
  c4f : Bool := false
  childBusy : Bool := false
  d98 : Bool := false
  d9c : Nat := 0
  dad : Bool := false
  taskReady : Bool := false
  special : Bool := false
  ownerMatches : Bool := true
  entryReady : Bool := true
  directEntry : Bool := false
  fade : Gate → Nat × Bool := fun _ => (0,false)

def childWait (p : Poll) := p.d34 == 2 && (!p.child || p.c4f || p.childBusy)

def blocked (air : Bool) (p : Poll) (gate : Gate) : Bool :=
  let normal := !(1 ≤ p.mode && p.mode ≤ 5)
  let entry := if p.special then !p.ownerMatches else !p.entryReady
  p.reached gate && match gate with
  | .counter => p.main && p.selector != 1 && (p.mode > 0 || p.bypass) &&
      (p.counter == 0 || p.counter - 1 ≤ 0)
  | .display => normal && p.busy
  | .displayId => normal && p.busy && p.operand != (if air then 9 else 8)
  | .lookup => normal && (!p.found || (p.secondary != 0 && !p.secondaryFound))
  | .displayPending => normal && p.busy && !p.displayReady
  | .displayMask => normal && p.busy && (p.operand != 0 || p.maskActive || !p.displayReady)
  | .resetBypass => p.operand ≥ 1 && !normal && p.bypass
  | .resetMode => p.operand ≥ 1 && !normal && !p.bypass
  | .dispatch => p.task && p.dc1 && (p.e04 || p.skip) && childWait p &&
      !((p.d98 || p.d9c == 2) && p.dad && p.taskReady)
  | .child => childWait p
  | .entry => entry
  | .entryInput => if p.directEntry then entry else !p.input
  | .fadeA | .fadeB | .fadeC =>
      let (state,nonzero) := p.fade gate
      state == 1 || state == 3 || (state == 2 && nonzero)
  | .channel => p.channelEnabled && (p.active != 0 || p.timer) &&
      (!p.channelFlag || p.channelMode == 2) && !p.skip && p.b46 && p.channelMode != 3
  | .preload => if p.assetRequested && p.skip then !p.assetReady
      else !(p.queued && p.skip) && (p.otherBusy || p.queued || (p.childBusy && p.animating && !p.input))
  | .pending => !p.skip && (p.pending > 0 || !p.b46 || p.b45 || p.b47)
  | .transition => !p.transitionReady
  | .playback => p.playing
  | .input => normal && p.reg26021 == 0 && p.childBusy && p.inputPending && p.active != 0
  | .asset => !p.loaded
  | .active => normal && p.reg26021 != 0 && p.active != 0
  | .timer => normal && p.reg26021 == 0 && (p.timer || p.inputPending || p.skip)
  | .timedChannels => p.operand == 0 && p.active != 0 &&
      (if p.regTimer > 0 then p.timer else !p.skip && !p.inputPending && !p.input)
  | .layers => normal && p.operand < 0 && p.layerMissing
  | .animation => normal && ((p.busy && !p.displayReady) || p.animating)
  | .music => !p.input && p.playing
  | .musicActive => normal && !p.input && p.active != 0 && p.playing
  | .audioChannel => !p.input && p.operand != 0 && p.active == 1
  | .audioQueue => p.queued || !p.loaded
  | .resources => !p.loaded || (p.operand == 5 && p.lookupEnabled && !p.found)

theorem reset_excluded (air : Bool) (p : Poll) (h : p.operand < 1) :
    blocked air p .resetBypass = false ∧ blocked air p .resetMode = false := by
  simp [blocked,show ¬p.operand ≥ 1 by omega]

/-- Native retry writeback before the external scheduler runs. -/
def writeback (g : Gate) (p : Poll) : Poll :=
  if g == .counter then
    { p with mode := 2, counter := if p.counter == 0 then 0 else p.counter - 1 }
  else p

structure Schedule where
  air : Bool
  gates : List Gate
  poll : Nat → Poll

def waiting (s : Schedule) (i : Nat) := s.gates.any (blocked s.air (s.poll i))
def done (s : Schedule) (i : Nat) := waiting s i = false
def step (s : Schedule) (i j : Nat) := waiting s i = true ∧ j = i + 1

/-- One simultaneous clear poll suffices, even if earlier attempts switched stores. -/
def Release (s : Schedule) (atTick : Nat) :=
  ∀ g ∈ s.gates, blocked s.air (s.poll atTick) g = false

theorem progress (s : Schedule) (start horizon : Nat) (le : start ≤ horizon)
    (release : Release s horizon) :
    ∃ n ≤ horizon - start, Finishes (step s) (done s) start n := by
  have clear : waiting s horizon = false := by
    exact List.any_eq_false.mpr fun g h => by simp [release g h]
  apply bounded (fun i => i ≤ horizon) _ _ (fun i => horizon - i) _ _ start le
  · intro i _
    cases h : waiting s i with
    | false => exact .inl h
    | true => exact .inr ⟨i+1,h,rfl⟩
  · rintro i _ hi ⟨busy,rfl⟩
    have : i ≠ horizon := by intro e; rw [e,clear] at busy; contradiction
    dsimp; omega

def finishBy (s : Schedule) (horizon : Nat) :
    Except String (PLift (∃ n ≤ horizon, Finishes (step s) (done s) 0 n)) :=
  if h : ∀ g ∈ s.gates, blocked s.air (s.poll horizon) g = false then
    .ok ⟨progress s 0 horizon (Nat.zero_le _) h⟩
  else .error "Scheduler has no release at the specified poll"

def Stalls (s : Schedule) :=
  (∀ n, step s n (n+1) ∧ ¬done s n) ∧ ∀ i n, ¬Finishes (step s) (done s) i n

theorem stalls (s : Schedule) (h : ∀ i, waiting s i = true) : Stalls s := by
  have no : ∀ i, ¬done s i := by simp [done,h]
  refine ⟨fun i => ⟨⟨h i,rfl⟩,no i⟩,?_⟩
  intro i n f
  induction f with
  | stop d => exact no _ d
  | again _ _ ih => exact ih

def frozen (air : Bool) (gs : List Gate) (p : Poll) : Schedule := ⟨air,gs,fun _ => p⟩
def counterPoll : Poll := {mode := 2}
def taskPoll : Poll := {task := true, dc1 := true, e04 := true, d34 := 2}
def displayGates : List Gate := [.displayId,.lookup]

theorem counter_stalls (air : Bool) :
    writeback .counter counterPoll = counterPoll ∧ Stalls (frozen air [.counter] counterPoll) :=
  ⟨rfl,stalls _ (fun _ => rfl)⟩

theorem display_stalls (air : Bool) :
    Stalls (frozen air displayGates {busy := true}) ∧
    Stalls (frozen air displayGates {found := false}) ∧
    Stalls (frozen air displayGates {secondary := 1, secondaryFound := false}) := by
  cases air <;> exact ⟨stalls _ (fun _ => rfl),stalls _ (fun _ => rfl),stalls _ (fun _ => rfl)⟩

theorem task_stalls (air : Bool) : Stalls (frozen air [.dispatch] taskPoll) :=
  stalls _ (fun _ => rfl)

abbrev Histogram := List (Int × Nat)

structure Inventory where
  fs : List Family
  reset : Histogram
  short : Histogram
  long : Histogram

def inventory (air : Bool) : Inventory :=
  ⟨families air, operands134 air, if air then [(2,9021),(0,2457)] else [(1,7547),(0,2447)],
    [(0,if air then 9 else 10)]⟩

def records (a : Inventory) := a.fs.flatMap Family.records
def candidates (a : Inventory) := (records a).filter (·.1 != "0x134")
def total (a : Inventory) := ((candidates a).map Prod.snd).sum

def canonical (a : Inventory) : String :=
  (Json.mkObj [
    ("operands",Json.mkObj [("0x134",toJson a.reset),("0x37",toJson a.short),("0x137",toJson a.long)]),
    ("records",Json.mkObj ((records a).map fun (op,n) => (op,toJson n))),
    ("stores",toJson ((stores a.fs).mergeSort (· ≤ ·))),("total",toJson (total a))]).compress ++ "\n"

def count (vm : Json) (op : String) :=
  ((vm.getObjValD "assumed_inert").getObjValD op).getNat?.toOption

def vmTotal (vm : Json) (a : Inventory) :=
  ((candidates a).map fun r => (count vm r.1).getD 0).sum

theorem vm_total (vm : Json) (a : Inventory)
    (counts : ∀ r ∈ records a, count vm r.1 = some r.2) : vmTotal vm a = total a := by
  unfold vmTotal total
  congr 1
  apply List.map_congr_left
  intro r hr
  simp [counts r (List.mem_filter.mp hr).1]

def ProgressFor (air : Bool) (a : Inventory) :=
  ∀ f ∈ a.fs, ∀ (poll : Nat → Poll) (start horizon : Nat),
    let s : Schedule := ⟨air,f.sites.map Prod.snd,poll⟩
    start ≤ horizon → Release s horizon →
    ∃ n ≤ horizon - start, Finishes (step s) (done s) start n

def Certified (air : Bool) (vm : Json) (raw : String) (a : Inventory) : Prop :=
  raw.replace "\r\n" "\n" = canonical a ∧
  a.fs = families air ∧
  (∀ r ∈ records a, count vm r.1 = some r.2) ∧
  ((records a).map Prod.fst).Nodup ∧
  vmTotal vm a = (if air then 109521 else 78357) ∧
  (stores a.fs).length = (if air then 21 else 39) ∧
  (∀ f ∈ a.fs, f.sites ≠ []) ∧
  a.reset = operands134 air ∧
  a.short = (inventory air).short ∧ a.long = (inventory air).long ∧
  count vm "0x134" = some (a.reset.map Prod.snd).sum ∧
  count vm "0x37" = some (a.short.map Prod.snd).sum ∧
  count vm "0x137" = some (a.long.map Prod.snd).sum ∧
  (∀ x ∈ a.short ++ a.long, x.1 ≠ (if air then 9 else 8)) ∧
  (∀ x ∈ a.reset, x.1 < 1 ∧ ∀ p : Poll, p.operand = x.1 →
    blocked air p .resetBypass = false ∧ blocked air p .resetMode = false) ∧
  ProgressFor air a ∧ Contract (stores a.fs) ∧
  Stalls (frozen air [.counter] counterPoll) ∧
  Stalls (frozen air displayGates {busy := true}) ∧
  Stalls (frozen air displayGates {found := false}) ∧
  Stalls (frozen air displayGates {secondary := 1, secondaryFound := false}) ∧
  Stalls (frozen air [.dispatch] taskPoll)

def verify (air : Bool) (vm : Json) (raw : String) (a : Inventory) :
    Except String (PLift (Certified air vm raw a)) := do
  if evidence : raw.replace "\r\n" "\n" = canonical a then
    if checks : a.fs = families air ∧
        (∀ r ∈ records a, count vm r.1 = some r.2) ∧
        ((records a).map Prod.fst).Nodup ∧
        total a = (if air then 109521 else 78357) ∧
        (stores a.fs).length = (if air then 21 else 39) ∧
        (∀ f ∈ a.fs, f.sites ≠ []) ∧
        a.reset = operands134 air ∧
        a.short = (inventory air).short ∧ a.long = (inventory air).long ∧
        count vm "0x134" = some (a.reset.map Prod.snd).sum ∧
        count vm "0x37" = some (a.short.map Prod.snd).sum ∧
        count vm "0x137" = some (a.long.map Prod.snd).sum ∧
        (∀ x ∈ a.short ++ a.long, x.1 ≠ (if air then 9 else 8)) ∧
        (∀ x ∈ a.reset, x.1 < 1) then
      let ⟨fs,counts,unique,n,sites,covered,reset,short,long,nr,ns,nl,bytes,lt⟩ := checks
      let ⟨busy,missing,secondary⟩ := display_stalls air
      return ⟨evidence,fs,counts,unique,(vm_total vm a counts).trans n,sites,covered,reset,short,long,nr,ns,nl,bytes,
        fun x hx => ⟨lt x hx,fun p hp => reset_excluded air p (hp.symm ▸ lt x hx)⟩,
        fun _ _ _ _ _ => progress _ _ _,conditional _,(counter_stalls air).2,
        busy,missing,secondary,task_stalls air⟩
    else throw "Invalid retry families, stores, record counts or signed operands"
  else throw "Noncanonical retry evidence"

end KeyGuides.Persistence.Retry
