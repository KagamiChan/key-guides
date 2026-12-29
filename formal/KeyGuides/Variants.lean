import KeyGuides.Display
import KeyGuides.TaskLifecycle
import KeyGuides.Admission

namespace KeyGuides.Variants
open Lean Persistence

-- A trace is a vector of site-local byte sequence IDs. The first two
-- channels retain order across the individual kinds of emitted records.
structure Arm where
  paths : List (List Nat)
  sha256 : String
  deriving ToJson, FromJson, Inhabited

structure Site where
  site : String
  target : String
  join : String
  events : List Bool
  accept : Arm
  fail : Arm
  deriving ToJson, FromJson, Inhabited

structure Inventory where
  rows : List Site
  sites : List Nat
  operands : List Nat
  writes : List Json
  moji : List Json
  deriving ToJson, FromJson

def collapsed (audit : Array Json) := audit.toList.filterMap fun j => do
  let c := j.getObjValD "collapse"
  if c == .null then none else
    some (j.getObjValD "site",c.getObjValD "target",j.getObjValD "eventArms")

def binding (r : Site) := (toJson r.site,toJson r.target,toJson r.events)

def hasPair (r : Site) (channel : Nat) (same : Bool) :=
  r.accept.paths.any fun a => r.fail.paths.any fun b => (a[channel]? == b[channel]?) == same

theorem hasPair_iff (r : Site) (i : Nat) (same : Bool) :
    hasPair r i same = true ↔ ∃ a ∈ r.accept.paths, ∃ b ∈ r.fail.paths,
      (a[i]? = b[i]? ↔ same = true) := by
  cases same <;> simp [hasPair,List.any_eq_true]

def profile (rs : List Site) (i : Nat) :=
  (rs.countP (fun r => hasPair r i true),rs.countP (fun r => hasPair r i false))

-- Overlap counts mixed sites. Order: raw, emitted, messages, opaque,
-- retained writes, erased writes, task calls, pair records.
def profiles (air : Bool) : List (Nat × Nat) :=
  if air then [(0,157),(3,157),(57,103),(33,126),(148,10),(100,61),(154,3),(35,124)]
  else [(0,166),(4,165),(61,107),(44,124),(155,12),(163,3),(166,0),(166,0)]

def wellFormed (r : Site) :=
  [r.accept,r.fail].all fun a => !a.paths.isEmpty && a.paths.all (·.length == 8)

def disjoint (r : Site) := !hasPair r 1 true

theorem different {r : Site} {i : Nat} (h : hasPair r i true = false)
    {a b} (ha : a ∈ r.accept.paths) (hb : b ∈ r.fail.paths) : a[i]? ≠ b[i]? := by
  intro eq
  have yes := (hasPair_iff r i true).mpr ⟨a,ha,b,hb,by simp [eq]⟩
  simp [h] at yes

theorem collapse_difference {g y n claim} (nonempty : claim ≠ Json.null)
    (ok : Display.collapse g y n = claim) {r : Site}
    (bound : claim.getObjValD "target" = .str r.target)
    (h : disjoint r = true) {a b} (ha : a ∈ r.accept.paths) (hb : b ∈ r.fail.paths) :
    y = n ∧ claim.getObjValD "target" = .str r.target ∧ a[1]? ≠ b[1]? :=
  ⟨(Display.collapse_sound nonempty ok).1,bound,different (by simpa [disjoint] using h) ha hb⟩

-- AIR. The two mode reads straddle calls. Keep them independent.
structure UI where
  current : Nat := 0
  busy : Bool := false
  main : Bool := true
  cached : Nat := 0
  active : Nat := 0
  mode : Nat := 0
  later : Nat := 0

structure Output where
  selected : Option Nat := none
  request : Option Nat := none
  clears : List Nat := []
  deriving DecidableEq

def special (n : Nat) := 1 ≤ n && n ≤ 5

def selectId (s : Opaque.Cells) :=
  let override := (s 8002 % 65536).toNat
  if override == 0 then (s 8001 % 65536).toNat else override

def dispatch (s : Opaque.Cells) (u : UI) : Output :=
  let id := selectId s
  let base := (s 8001 % 65536).toNat
  let restore := id == u.current
  if s 26021 != 0 || (restore && (u.busy || (1 ≤ id && id ≤ 134) ||
      s 101 != 0 || base == 0 || base == id)) then {}
  else
    let k := if restore then base else id
    let update := u.main && u.cached != k && (u.active == 0 || u.active != k)
    { selected := some k
      request := if update && !special u.mode then some k else none
      clears := if restore && u.main then
        (if update then [0x2f7824] else []) ++ (if special u.later then [0x2f7848] else [])
        else [] }

theorem changed (s : Opaque.Cells) (u : UI) (gate : s 26021 = 0)
    (ne : selectId s ≠ u.current) :
    (dispatch s u).selected = some (selectId s) ∧ (dispatch s u).clears = [] := by
  simp [dispatch,gate,ne]

theorem restore_iff (s : Opaque.Cells) (u : UI) :
    (dispatch s u).clears ≠ [] ↔
    s 26021 = 0 ∧ selectId s = u.current ∧ u.busy = false ∧
    (selectId s = 0 ∨ 134 < selectId s) ∧ s 101 = 0 ∧
    (s 8001 % 65536).toNat ≠ 0 ∧ (s 8001 % 65536).toNat ≠ selectId s ∧ u.main = true ∧
    ((u.cached ≠ (s 8001 % 65536).toNat ∧ (u.active = 0 ∨ u.active ≠ (s 8001 % 65536).toNat)) ∨
      special u.later = true) := by
  by_cases same : selectId s = u.current
  · by_cases main : u.main = true
    · simp [dispatch,same,main,apply_ite Output.clears,ite_eq_right_iff,not_or,not_and,or_assoc]
      simp [Decidable.imp_iff_not_or,not_or,Nat.lt_one_iff]
    · simp [dispatch,same,main,apply_ite Output.clears]
  · simp [dispatch,same,apply_ite Output.clears]

def selector (v : Int) : Opaque.Cells := fun i =>
  if i == 8002 then v else if i == 8001 then 68 else 0

theorem air_variant (p : Program) (hidden : ¬ Opaque.Protected p true 8002) :
    (∀ i, Opaque.Protected p true i → selector 0 i = selector 65001 i) ∧
    (dispatch (selector 0) {}).request = some 68 ∧
    (dispatch (selector 65001) {}).request = some 65001 := by
  refine ⟨?_,by decide,by decide⟩
  intro i hi
  have ne : i ≠ 8002 := by rintro rfl; exact hidden hi
  simp [selector,ne]

-- Positive Moji269 calls only. BED6D8 is distinct from the 1..5 suppression gate.
structure Moji where
  ready : Bool := true
  running : Bool := true
  previous : Nat := 1
  mode : Nat := 1
  suppression : Nat := 0

def moji (arg : Nat) (u : Moji) :=
  if !u.ready then (none,u.mode,false)
  else (some arg,if u.running && u.previous ≥ 1 then 0 else u.mode,!special u.suppression)

theorem moji_clear (arg : Nat) (u : Moji) (nonzero : u.mode ≠ 0) :
    (moji arg u).2.1 = 0 ↔ u.ready = true ∧ u.running = true ∧ 1 ≤ u.previous := by
  cases h : u.ready <;> simp [moji,h,nonzero,ite_eq_left_iff] <;> omega

theorem moji_variant (a b : Nat) (h : a ≠ b) (u : Moji) (ok : u.ready = true) :
    (moji a u).1 ≠ (moji b u).1 := by simp [moji,ok,h]

theorem moji_frame {p : Program} {e : Opaque.Evidence} {s : Opaque.State}
    {a : Opaque.Action} (frame : Opcode.Frame (Opcode.registers p ++ Opcode.reserved false)
      (Opaque.setters false)) (ok : Opaque.accepts false e s a) (lanes : Nat)
    (u : Moji) (ready : u.ready = true) :
    (moji 1 u).1 ≠ (moji 2 u).1 ∧
    ∀ i, Opaque.Protected p false i → s.regs i = (Opaque.run false s a lanes).regs i :=
  ⟨moji_variant 1 2 (by decide) u ready,Opaque.single frame ok lanes⟩

def mojiCalls (tasks : TaskLifecycle.Inventory) :=
  (tasks.calls.filter (·.task == "task::Moji269")).map fun c =>
    Json.arr #[toJson c.scene,toJson c.pc,toJson c.args]

def calls (air : Bool) : List Json :=
  if air then [] else
    let args : List (Nat × List Int) :=
      [(40,[1]),(292,[-1,6500]),(308,[2]),(412,[-1,4500]),(472,[3]),(540,[-1,7000]),(556,[])]
    args.map fun (pc,x) => Json.arr #[.str "event269",toJson pc,toJson x]

-- Each value vector uses the exact A01 group order and PC positions.
def groups (assignments : Json) := (assignments.getArr?.toOption.getD #[]).toList.filterMap fun j => do
  let #[s,op,k,pcs] ← j.getArr?.toOption | none
  guard (op == toJson 1 && [101,8001,8002].contains (← k.getNat?.toOption))
  return (s,k,(← pcs.getArr?.toOption).size)

def shape (xs : List Json) := xs.mapM fun j => do
  let #[s,k,vs] ← j.getArr?.toOption | none
  return (s,k,(← vs.getArr?.toOption).size)

def sites (air : Bool) :=
  if air then [0x191832,0x2f755a,0x2f7824,0x2f7848] else [0x357150,0x357515,0x3576ce]

def operands (air : Bool) :=
  if air then [26021,101,8002,8001,8001,8002,8002] else [0xbed6d8,0x1074]

def classified (rs : List Site) := (List.range 8).map (profile rs)

def declared (r : Site) := !r.events.isEmpty

def breakdown (rs : List Site) :=
  (rs.countP disjoint,rs.countP (fun r => hasPair r 1 true && hasPair r 1 false),
    rs.countP (fun r => !hasPair r 1 false))

def silent (rs : List Site) :=
  (rs.filter fun r => !hasPair r 1 false).map Site.site

def Certified (air : Bool) (p : Program) (audit : Array Json) (assignments : Json)
    (tasks : TaskLifecycle.Inventory) (raw : String) (a : Inventory) : Prop :=
  raw.replace "\r\n" "\n" = Admission.render a ∧
  (a.rows.map binding == collapsed audit) = true ∧
  a.rows.length = (if air then 157 else 166) ∧
  a.rows.countP declared = (if air then 18 else 11) ∧
  (a.rows.flatMap Site.events).length = (if air then 26 else 11) ∧
  (∀ r ∈ a.rows, wellFormed r = true) ∧
  classified a.rows = profiles air ∧
  breakdown a.rows = (if air then (154,3,0) else (162,3,1)) ∧
  silent a.rows = (if air then [] else ["seen140+302894"]) ∧
  (∀ r ∈ a.rows, declared r = true → disjoint r = true) ∧
  (∀ r ∈ a.rows, ∀ x ∈ r.accept.paths, ∀ y ∈ r.fail.paths, x[0]? ≠ y[0]?) ∧
  (∀ r ∈ a.rows, ∀ i same, hasPair r i same = true ↔
    ∃ x ∈ r.accept.paths, ∃ y ∈ r.fail.paths, (x[i]? = y[i]? ↔ same = true)) ∧
  hash (toJson a.rows).compress = (if air then 12833804600675633343 else 10561062425795585298) ∧
  a.sites = sites air ∧ a.operands = operands air ∧
  (shape a.writes == some (groups assignments)) = true ∧
  hash (toJson a.writes).compress = (if air then 11794198948212658500 else 11893762902049086281) ∧
  (a.moji == mojiCalls tasks) = true ∧ (a.moji == calls air) = true ∧
  (air = true → (∀ i, Opaque.Protected p true i → selector 0 i = selector 65001 i) ∧
    (dispatch (selector 0) {}).request = some 68 ∧
    (dispatch (selector 65001) {}).request = some 65001) ∧
  (∀ s u, s 26021 = 0 → selectId s ≠ u.current →
    (dispatch s u).selected = some (selectId s) ∧ (dispatch s u).clears = []) ∧
  (∀ u, u.mode ≠ 0 → ((moji 1 u).2.1 = 0 ↔ u.ready = true ∧ u.running = true ∧ 1 ≤ u.previous)) ∧
  (moji 1 {}).2.1 = 0 ∧ (∀ u, u.ready = true → (moji 1 u).1 ≠ (moji 2 u).1)

def verify (air : Bool) (p : Program) (audit : Array Json) (assignments : Json)
    (tasks : TaskLifecycle.Inventory) (raw : String) :
    Except String (PLift (∃ a, Certified air p audit assignments tasks raw a)) := do
  let a : Inventory ← Json.parse raw >>= fromJson?
  letI : Decidable (Opaque.Protected p true 8002) := by unfold Opaque.Protected; infer_instance
  if h : raw.replace "\r\n" "\n" = Admission.render a ∧
      (a.rows.map binding == collapsed audit) = true ∧
      a.rows.length = (if air then 157 else 166) ∧
      a.rows.countP declared = (if air then 18 else 11) ∧
      (a.rows.flatMap Site.events).length = (if air then 26 else 11) ∧
      (∀ r ∈ a.rows, wellFormed r = true) ∧
      classified a.rows = profiles air ∧
      breakdown a.rows = (if air then (154,3,0) else (162,3,1)) ∧
      silent a.rows = (if air then [] else ["seen140+302894"]) ∧
      (∀ r ∈ a.rows, declared r = true → disjoint r = true) ∧
      (∀ r ∈ a.rows, hasPair r 0 true = false) ∧
      hash (toJson a.rows).compress = (if air then 12833804600675633343 else 10561062425795585298) ∧
      a.sites = sites air ∧ a.operands = operands air ∧
      (shape a.writes == some (groups assignments)) = true ∧
      hash (toJson a.writes).compress = (if air then 11794198948212658500 else 11893762902049086281) ∧
      (a.moji == mojiCalls tasks) = true ∧ (a.moji == calls air) = true ∧
      (air = true → ¬ Opaque.Protected p true 8002) then
    let ⟨canon,eq,n,d,e,w,c,counts,quiet,events,distinct,pin,rv,ids,groupsOk,values,ts,ms,hidden⟩ := h
    return ⟨⟨a,canon,eq,n,d,e,w,c,counts,quiet,events,fun r hr _ x _ y => different (distinct r hr) x y,
      fun r _ => hasPair_iff r,pin,rv,ids,groupsOk,values,ts,ms,fun ok => air_variant p (hidden ok),
      changed,moji_clear 1,rfl,moji_variant 1 2 (by decide)⟩⟩
  else throw "Invalid variant inventory, collapse binding or output classification"

end KeyGuides.Variants
