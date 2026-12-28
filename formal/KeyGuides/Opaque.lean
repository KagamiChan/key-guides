import KeyGuides.Effects

namespace KeyGuides.Persistence.Opaque
open Lean

structure ChildSites where
  objects : List Nat
  offsets : List Nat
  copyBytes : Nat
  copyBases : List Nat
  setters : List Nat
  deriving FromJson, DecidableEq

-- Both copy/fetch pairs use one object. RCX loads from R13 (child),
-- RDX from RDI (parent), after restoring the private +0x150 pointer.
def childSites : ChildSites :=
  ⟨List.replicate 4 0x1588d90,List.replicate 4 0x150,0x3d28,[13,7],[0x15b550,0x15b550]⟩

structure Evidence where
  counts : Json
  indexed : List (List Nat)
  bound : Nat
  bases : List Nat
  pairs : Nat
  reads : List Nat
  clears : List Nat
  child : Option ChildSites
  deriving FromJson

-- The other kinds reuse the independently audited retry-site inventory.
def nonretry (air : Bool) : List (String × Nat) :=
  if air then [("0x1a",26),("0x1b",26),("0x36",51),("0x41",576),("0x89",11966),
    ("0x10b",96),("0x130",1),("0x136",17),("0x13e",11966),("0x141",192),
    ("0x17a",12),("0x17b",2)]
  else [("0x1a",32),("0x1b",32),("0x30",15),("0x41",219),("0x10b",89),
    ("0x13e",3),("0x141",73),("0x17a",11),("0x17b",1),("0x182",3)]

def candidates (air : Bool) := (Retry.families air).flatMap Retry.Family.records
def kinds (air : Bool) := candidates air ++ nonretry air

def indexedOK (air : Bool) : List Nat → Bool
  | [1,0,n] => air && 201 ≤ n && n ≤ 211
  | [1,0,n,m,k] => !air && 201 ≤ n && k ≤ 302 && n % 3 == 0 && m == n+1 && k == n+2
  | _ => false

def check (air : Bool) (skipped : Json) (e : Evidence) : Bool :=
  let ks := kinds air
  let counts := Json.mkObj (ks.map fun (op,n) => (op,toJson n))
  (ks.length,(ks.map Prod.snd).sum) == (if air then (36,134467) else (38,78867)) &&
    skipped == counts && e.counts == counts && e.child == (if air then some childSites else none) &&
    e.bound == 3 && e.bases == List.replicate 2 (if air then 0x25b8 else 0x2590) &&
    counts.getObjValD "0x10b" == toJson e.indexed.length && e.indexed.all (indexedOK air) &&
    (if air then counts.getObjValD "0x89" == toJson e.pairs &&
      counts.getObjValD "0x13e" == toJson e.pairs &&
      e.reads == [26021,101,8002,8001,8001] && e.clears == [8002,8002]
    else e.pairs == 0 && e.reads.isEmpty && e.clears.isEmpty)

abbrev Cells := Nat → Int

structure Local where
  regs : Cells
  strings : Cells
  scene : Nat

inductive Global where
  | readBit (i : Nat)
  | cg (i : Nat)
  | music (i : Nat)
  | request (i : Nat)
  | callback (i : Nat)
  | task (i : Nat)
  | ui (i : Nat)
  deriving DecidableEq

abbrev Shared := Global → Int

structure Control where
  pc : Nat
  stack : List Nat
  active : Bool -- +0x120
  pending : Bool -- +0x48
  dispatch : Bool -- +0x122
  mode : Int

structure State extends Local, Control where
  shared : Shared

def task (op : String) := ["0x7c","0x17c","0x37c"].contains op

def targets (air : Bool) (op : String) : List Slot :=
  if task op then
    if air then [26003,30022] else [26003,26007,26008,26017,26019,26038]
  else match op with
  | "0x29" | "0x129" => [30010]
  | "0x6b" | "0x16b" => [26033]
  | "0x324" => [30010,30013,30020,30024]
  | "0x377" => [26003,26017,26038]
  | "0x89" => [8002,30022] -- includes the AIR resource helper
  | _ => []

def setters (air : Bool) := if air then Opcode.AIR.setters else Opcode.Kanon.setters

set_option maxRecDepth 4096 in
set_option maxHeartbeats 2000000 in
theorem support (air : Bool) :
    (kinds air).all (fun entry => (targets air entry.1).all fun i =>
      (setters air).contains i && !bank i) = true := by
  cases air <;> decide

/-- Direct and transitive effects are bounded separately from numeric storage.
Callback answers are not the values of their backing numeric slots. -/
def direct (op : String) : Global → Bool
  | .request _ => op == "0x17a"
  | .readBit _ => ["0x29","0x129","0x324","0x4a","0x14a","0x34a"].contains op
  | .music _ => task op || ["0x6b","0x16b","0x17b"].contains op
  | .cg _ => task op || ["0x37","0x137","0x324","0x89"].contains op
  | .callback _ => task op || ["0x324","0x30","0x130","0x134"].contains op
  | .task _ => task op || ["0x318","0x37","0x137","0x79"].contains op
  | .ui _ => true

-- Do not project a child's shared effects away at a nesting site.
def permits (op : String) (g : Global) :=
  ["0x48","0x148","0x4a","0x14a","0x34a"].contains op || direct op g

def retryable (air : Bool) (op : String) (operand : Int) :=
  if op == "0x79" then air && operand == 998
  else op != "0x134" && (candidates air).any (·.1 == op)

structure Action where
  op : String
  size : Nat
  retry : Bool
  operand : Int
  row : List Nat
  writes : Writes
  flags : Control
  globals : Shared
  endRoll995 : Bool := false

def nextPC (s : Control) (a : Action) :=
  if a.retry then s.pc else s.pc + a.size + a.size % 2

def controlOK (air : Bool) (s : Control) (a : Action) :=
  a.size ≥ 4 && a.flags.pc == nextPC s a && a.flags.stack == s.stack &&
    (!a.retry || (retryable air a.op a.operand && !a.flags.active &&
      (a.op != "0x318" || a.flags.mode == 2)))

def taskOK (air : Bool) (a : Action) :=
  !a.endRoll995 || (air && a.op == "0x37c" && !a.flags.active && !a.flags.pending &&
    a.writes.contains (26003,1))

def writeOK (air : Bool) (s : Local) (op : String) (w : Slot × Int) :=
  (targets air op).contains w.1 &&
    (op != "0x89" || (s.regs 26021 == 0 && w.2 == 0))

def operandsOK (air : Bool) (e : Evidence) (a : Action) :=
  if a.op == "0x10b" then
    a.size == 6 + 2 * a.row.length && e.indexed.contains a.row && indexedOK air a.row
  else a.row.isEmpty && (a.op != "0x89" || a.size == 4) &&
    (a.op != "0x134" || (Retry.operands134 air).any (·.1 == a.operand))

def accepts (air : Bool) (e : Evidence) (s : State) (a : Action) :=
  ((kinds air).any (·.1 == a.op) && taskOK air a) && controlOK air s.toControl a &&
    operandsOK air e a &&
    a.writes.all (writeOK air s.toLocal a.op)

-- Dword offsets use the decoded index. Kanon writes at most three lanes.
def strings (air : Bool) (s : Local) (row : List Nat) (lanes : Nat) : Cells :=
  match row with
  | [idx,0,n] => fun i =>
    if air && i == 2 * idx then s.scene else if air && i == 2 * idx + 1 then n else s.strings i
  | [idx,0,n,m,k] => fun i =>
    let base := 3 * idx
    if !air && base ≤ i && i < base + lanes then
      ([n,m,k][i-base]?.map Int.ofNat).getD (s.strings i)
    else s.strings i
  | _ => s.strings

def run (air : Bool) (s : State) (a : Action) (lanes : Nat) : State :=
  { a.flags with scene := s.scene
                 regs := fun i => applyWrites i (s.regs i) a.writes
                 strings := strings air s.toLocal a.row lanes
                 shared := fun g => if permits a.op g && (a.op != "0x89" || s.regs 26021 == 0)
                   then a.globals g else s.shared g }

theorem indexed_frame {air : Bool} {skipped : Json} {e : Evidence}
    (checked : check air skipped e) (s : Local) (row : List Nat) (mem : row ∈ e.indexed)
    (lanes i : Nat) (outside : if air then i ≠ 2 ∧ i ≠ 3 else i < 3 ∨ 6 ≤ i) :
    strings air s row lanes i = s.strings i := by
  simp only [check,Bool.and_eq_true] at checked
  have ok := List.all_eq_true.mp checked.1.2 row mem
  clear checked
  unfold indexedOK at ok
  split at ok <;> cases air <;> simp_all [strings]
  rcases outside with h | h
  · simp [show ¬3 ≤ i by omega]
  · rw [List.getElem?_eq_none (by simp; omega)]
    simp

theorem control {air : Bool} {s : Control} {a : Action} (ok : controlOK air s a) :
    a.flags.stack = s.stack ∧ a.size ≥ 4 ∧
    (a.flags.pc = s.pc + a.size + a.size % 2 ∨
     (a.flags.pc = s.pc ∧ a.flags.active = false ∧ retryable air a.op a.operand ∧
      (a.op = "0x318" → a.flags.mode = 2))) := by
  cases h : a.retry <;> simp [controlOK,nextPC,h] at ok
  · exact ⟨ok.2,ok.1.1,.inl ok.1.2⟩
  · refine ⟨ok.1.2,ok.1.1.1,.inr ⟨ok.1.1.2,ok.2.1.2,ok.2.1.1,?_⟩⟩
    intro op
    simpa [op] using ok.2.2

private theorem untouched {air : Bool} {s : Local} {op : String} {ws : Writes} {i : Slot}
    (known : (kinds air).any (·.1 == op))
    (ok : ws.all (writeOK air s op)) (outside : i ∉ setters air ∨ bank i) (v : Int) :
    applyWrites i v ws = v := by
  induction ws with
  | nil => rfl
  | cons w ws ih =>
    simp only [List.all_cons, Bool.and_eq_true] at ok
    have ne : i ≠ w.1 := by
      intro eq
      subst i
      obtain ⟨entry,mem,eq⟩ := List.any_eq_true.mp known
      have allowed := List.all_eq_true.mp (support air) entry mem
      simp only [beq_iff_eq] at eq
      rw [eq] at allowed
      have target := (Bool.and_eq_true_iff.mp ok.1).1
      have safe := List.all_eq_true.mp allowed w.1 (by simpa using target)
      simp at safe
      rcases outside with h | h
      · exact h safe.1
      · simp [h] at safe
    simp only [applyWrites,List.foldl_cons,if_neg ne]
    exact ih ok.2

def Protected (p : Program) (air : Bool) (i : Slot) :=
  i ∈ Opcode.registers p ++ Opcode.reserved air ∨ bank i = true

theorem single {air : Bool} {e : Evidence} {p : Program} {s : State} {a : Action}
    (frame : Opcode.Frame (Opcode.registers p ++ Opcode.reserved air) (setters air))
    (ok : accepts air e s a) (lanes : Nat) :
    ∀ i, Protected p air i → s.regs i = (run air s a lanes).regs i := by
  simp only [accepts,Bool.and_eq_true] at ok
  have keep := fun {j : Slot} => untouched (i := j) ok.1.1.1.1 ok.2
  intro i hi
  rcases hi with mem | persistent
  · exact frame s.regs (run air s a lanes).regs
      (fun _ h => (keep (.inl h) _).symm) i mem
  · exact (keep (.inr persistent) _).symm

inductive Trace (air : Bool) (e : Evidence) : State → List String → State → Prop where
  | nil (s) : Trace air e s [] s
  | cons {s t a ops lanes} (ok : accepts air e s a)
      (tail : Trace air e (run air s a lanes) ops t) : Trace air e s (a.op :: ops) t

def Preserved (p : Program) (air : Bool) (s : State) (ops : List String) (t : State) : Prop :=
  s.stack = t.stack ∧ (∀ i, Protected p air i → s.regs i = t.regs i) ∧
  ∀ g, (∀ op ∈ ops, permits op g = false) → s.shared g = t.shared g

theorem multi {air : Bool} {e : Evidence} {p : Program} {s t : State} {ops : List String}
    (frame : Opcode.Frame (Opcode.registers p ++ Opcode.reserved air) (setters air))
    (path : Trace air e s ops t) : Preserved p air s ops t := by
  induction path with
  | nil => exact ⟨rfl,fun _ _ => rfl,fun _ _ => rfl⟩
  | @cons s t a ops lanes ok _ ih =>
    have ctl := control (air := air) (s := s.toControl) (a := a) (by
      simp only [accepts,Bool.and_eq_true] at ok
      exact ok.1.1.2)
    refine ⟨ctl.1.symm.trans ih.1, fun i hi =>
      (single frame ok lanes i hi).trans (ih.2.1 i hi), ?_⟩
    intro g clear
    rw [← ih.2.2 g (fun op h => clear op (by simp [h]))]
    simp [run,clear a.op (by simp)]

def verify (p : Program) (air : Bool) (vm : Json) (e : Evidence) :
    Except String (PLift (check air (vm.getObjValD "assumed_inert") e = true ∧
      ∀ {s ops t}, Trace air e s ops t → Preserved p air s ops t)) := do
  if h : check air (vm.getObjValD "assumed_inert") e then
    let frame ← Opcode.verify p air
    return ⟨h, fun path => multi frame.down path⟩
  else throw "Invalid opaque inventory"

/- The two call sites reinitialize the same private buffer. Only the loop
back edge reuses its contents. A child body can include retained operations. -/
structure Machine where
  parent : State
  buffer : Option State

def nested (m : Machine) (body : List (State → State)) (active : Bool) : Machine :=
  let child := body.foldl (fun s f => f s) m.parent
  ⟨{ m.parent with shared := child.shared, active := active },some child⟩

theorem isolated (m : Machine) (body : List (State → State)) (active : Bool) :
    let t := nested m body active
    t.parent.toLocal = m.parent.toLocal ∧ t.parent.pc = m.parent.pc ∧
    t.parent.stack = m.parent.stack ∧
    ∃ child, t.buffer = some child ∧ t.parent.shared = child.shared :=
  ⟨rfl,rfl,rfl,_,rfl,rfl⟩

theorem refresh (m : Machine) (body : List (State → State)) (a b : Bool) :
    let first := nested m body a
    (nested first [] b).buffer = some { m.parent with
      active := a, shared := (body.foldl (fun s f => f s) m.parent).shared } := rfl

theorem loop_vs_refresh (m : Machine) (b1 b2 : List (State → State)) (a b : Bool) :
    let child := b1.foldl (fun s f => f s) m.parent
    let fresh := { m.parent with active := a, shared := child.shared }
    (nested m (b1 ++ b2) a).buffer = some (b2.foldl (fun s f => f s) child) ∧
    (nested (nested m b1 a) b2 b).buffer = some (b2.foldl (fun s f => f s) fresh) := by
  simp [nested,List.foldl_append]

def markRead (i : Nat) (s : State) : State :=
  { s with shared := fun g => if g = .readBit i then 1 else s.shared g }

theorem shared_setter (m : Machine) (body : List (State → State)) (a : Bool) (i : Nat) :
    (nested m (body ++ [markRead i]) a).parent.shared (.readBit i) = 1 := by
  simp [nested,List.foldl_append,markRead]

end KeyGuides.Persistence.Opaque
