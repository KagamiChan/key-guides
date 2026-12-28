import KeyGuides.Effects
import KeyGuides.SourceSim

namespace KeyGuides.Erasure
open Persistence.Opcode

structure Write where
  loc : Loc
  code : Nat
  dst : Slot
  deriving DecidableEq

def safe (hidden : List Slot) : Op Loc → Bool
  | .set k e => !hidden.contains k && (reads e).all (!hidden.contains ·)
  | .test e _ => (reads e).all (!hidden.contains ·)
  | .menu k _ => !hidden.contains k
  | _ => true

def check (rows : Array Row) (ws : List Write) (hidden : List Slot) :=
  ws.all (fun w => hidden.contains w.dst) &&
  hidden.all (fun k => !Persistence.bank k) && rows.all (safe hidden ·.op)

def view (hidden : List Slot) (s : Store) (k : Slot) :=
  if k ∈ hidden then 0 else s.read k

private theorem update {d : List Slot} {s t : Store} (h : view d s = view d t)
    (k : Slot) (v : Int) : view d (s.write k v) = view d (t.write k v) := by
  funext i
  have hi := congrFun h i
  by_cases eq : i = k <;> simp [view,Store.read_write,eq] at hi ⊢
  exact hi

private theorem eval {d : List Slot} {s t : Store} (h : view d s = view d t)
    (e : Expr) (ok : (reads e).all (!d.contains ·) = true) : e.eval s = e.eval t := by
  induction e with
  | lit => rfl
  | read k =>
    simp [reads] at ok
    simpa [view,ok,Expr.eval] using congrFun h k
  | bin op x y hx hy =>
    simp only [reads,List.all_append,Bool.and_eq_true] at ok
    simp only [Expr.eval,hx ok.1,hy ok.2]

def observe (d : List Slot) (s : State) := (s.cursor,s.stack,view d s.regs)

private theorem move {d : List Slot} {s t : Store} (h : view d s = view d t)
    (f : Loc → Cursor) (l n : Loc) (ks : List Loc) (a : Action)
    (op : Op Loc) (ok : safe d op = true) :
    ((execute ⟨some l,ks,s⟩ n op a).map (SourceSim.lower f)).map (observe d) =
    ((execute ⟨some l,ks,t⟩ n op a).map (SourceSim.lower f)).map (observe d) := by
  cases op with
  | set k e =>
    have he := eval h e (Bool.and_eq_true_iff.mp ok).2
    cases a <;> simp [execute,observe,SourceSim.lower,he,update h]
  | test e dst =>
    have he := eval h e ok
    cases a <;> simp [execute,he]
    split <;> simp [observe,SourceSim.lower,h]
  | ret => cases ks <;> cases a <;> simp [execute,observe,SourceSim.lower,h]
  | menu k count =>
    cases a <;> simp [execute,guard]
    split <;> simp [failure,observe,SourceSim.lower,update h] <;> rfl
  | returnmenu =>
    cases ks <;> cases a <;> simp [execute,guard,failure,observe,SourceSim.lower,h]
  | _ => cases a <;> simp [execute,observe,SourceSim.lower,h]

/-- Raw offsets may enter partway through a sequence of erased records. Execute
only the suffix from the entry address to the first retained instruction.
Literal values are arbitrary, so the inventory need not publish them. -/
def replay (ws : List Write) (value : Loc → Int) (l stop : Loc) (s : Store) :=
  ws.foldl (fun acc w =>
    if w.loc.scene = l.scene ∧ l.pc ≤ w.loc.pc ∧ w.loc.pc < stop.pc then
      acc.write w.dst (value w.loc)
    else acc) s

private theorem silent {d : List Slot} {ws : List Write}
    (ok : ws.all (fun w => d.contains w.dst) = true)
    (v : Loc → Int) (l stop : Loc) (s : Store) :
    view d (replay ws v l stop s) = view d s := by
  induction ws generalizing s with
  | nil => rfl
  | cons w ws ih =>
    simp only [List.all_cons,Bool.and_eq_true] at ok
    unfold replay at *
    rw [List.foldl_cons,ih ok.2]
    split
    · funext k
      by_cases eq : k = w.dst
      · subst k
        simp [view,List.contains_iff.mp ok.1]
      · simp [view,Store.read_write,eq]
    · rfl

/-- Equality of optional observations in both directions, for every action,
including rejected choices, returned frames and exits. The projected store
is the invariant for the next retained step. No native handler executes here. -/
theorem bisimulation {rows : Array Row} {p : Compiled} {ws : List Write} {d : List Slot}
    (compiled : SourceSim.check rows p = true) (ok : check rows ws d = true)
    {l : Loc} {r : Row} (hit : SourceSim.fetch rows l = some r)
    (v : Loc → Int) (ks : List Loc) (s t : Store) (h : view d s = view d t) (a : Action) :
    let f := address rows p.scenes
    let full := replay ws v l r.loc s
    view d full = view d t ∧
    (∀ e dst, r.op = .test e dst → e.eval full = e.eval t) ∧
    ((execute ⟨some l,ks,full⟩ r.fall r.op a).map (SourceSim.lower f)).map (observe d) =
    (transition p.program (SourceSim.lower f ⟨some l,ks,t⟩) a).map (observe d) := by
  simp only [check,Bool.and_eq_true] at ok
  have eq := (silent ok.1.1 v l r.loc s).trans h
  have mem := (List.mem_filter.mp (List.mem_of_find?_eq_some hit)).1
  have good := Array.all_eq_true_iff_forall_mem.mp ok.2 r (Array.mem_toList.mp mem)
  refine ⟨eq,?_,?_⟩
  · intro e dst he
    change safe d r.op = true at good
    rw [he] at good
    exact eval eq e good
  · rw [SourceSim.step compiled hit]
    exact move eq _ _ _ _ _ _ good

theorem exitFrame {rows : Array Row} {ws : List Write} {d : List Slot}
    (ok : check rows ws d = true) {s t : Store} (h : view d s = view d t)
    {k : Slot} (bank : Persistence.bank k = true) : s.read k = t.read k := by
  have outside : k ∉ d := by
    intro mem
    have bad := List.all_eq_true.mp (Bool.and_eq_true_iff.mp (Bool.and_eq_true_iff.mp ok).1).2 k mem
    simp [bank] at bad
  simpa [view,outside] using congrFun h k

/-- AIR 0x89 at 2F755A has documented reads. Reserve the 260xx/300xx
system slots for native review too, without asserting a reader for each.
Absence from this boundary is not proof of native noninterference (A02/B02). -/
def nativeBoundary (air : Bool) (k : Slot) :=
  (air && [101,8001,8002].contains k) || (26000 ≤ k && k < 26100) ||
  (30000 ≤ k && k < 30100)

def partition (air : Bool) (d quiet native : List Slot) :=
  quiet == d.filter (!nativeBoundary air ·) && native == d.filter (nativeBoundary air)

theorem partition_exact {air : Bool} {d quiet native : List Slot}
    (ok : partition air d quiet native = true) (k : Slot) :
    (k ∈ quiet ↔ k ∈ d ∧ nativeBoundary air k = false) ∧
    (k ∈ native ↔ k ∈ d ∧ nativeBoundary air k = true) := by
  simp only [partition,Bool.and_eq_true,beq_iff_eq] at ok
  simp [ok.1,ok.2]

/-- Zero-width markers put branch destinations before records at the same
address. Reject targets strictly inside either kind of record and overlaps.
SourceSim.check independently checks the first retained cursor and fallthrough. -/
def aligned (rows : Array Row) (ws : List Write) : Bool := Id.run do
  let mut spans : Array (String × Nat × Nat) := #[]
  for r in rows do
    spans := spans.push (r.loc.scene,r.loc.pc,r.after)
    match r.op with
    | .test _ t | .jump t | .call t => spans := spans.push (t.scene,t.pc,t.pc)
    | _ => pure ()
  for w in ws do
    spans := spans.push (w.loc.scene,w.loc.pc,w.loc.pc + if w.code == 1 then 8 else 10)
  let mut scene := ""
  let mut last := 0
  for (name,pc,stop) in spans.qsort (fun a b => a.1 < b.1 || (a.1 == b.1 &&
      (a.2.1 < b.2.1 || (a.2.1 == b.2.1 && a.2.2 < b.2.2)))) do
    if scene == name && pc < last then return false
    scene := name
    last := stop
  return true

open Lean in
def verify (air : Bool) (rows : Array Row) (j : Json) : Except String String := do
  let mut writes := #[]
  let mut short := 0
  for group in ← j.getArr? do
    let #[scene,op,key,pcs] ← group.getArr? | throw "Invalid assignment group"
    let name ← scene.getStr?
    let code ← op.getNat?
    let dst ← key.getNat?
    unless code == 1 || code == 257 do throw "Expected a literal assignment"
    for pc in ← pcs.getArr? do
      writes := writes.push (Write.mk ⟨name,← pc.getNat?⟩ code dst)
      if code == 1 then short := short + 1
  unless (short,writes.size - short) == (if air then (18583,239) else (193,219)) do
    throw "Wrong erased opcode counts"
  let ws := (writes.qsort (fun a b => a.loc.scene < b.loc.scene ||
    (a.loc.scene == b.loc.scene && a.loc.pc < b.loc.pc))).toList
  let d := (ws.map Write.dst).eraseDups
  unless d.length == (if air then 17 else 16) && check rows ws d && aligned rows ws do
    throw "Unsafe assignment erasure"
  let samples : List Write := if air then [⟨⟨"seen163",1284⟩,257,70⟩]
    else [⟨⟨"seen050",10690⟩,257,1⟩,⟨⟨"seen288",385726⟩,257,26019⟩]
  unless samples.all (ws.contains ·) do throw "Missing assignment witness"
  let (native,quiet) := d.partition (nativeBoundary air)
  unless partition air d quiet native do throw "Invalid native partition"
  return s!"{writes.size} erased assignments, {d.length} slots, no documented reader {quiet}, native review {native}"

end KeyGuides.Erasure
