import KeyGuides.Unlock

namespace KeyGuides.Admission
open Lean Reduction

structure Selector where
  registers : List Nat
  counts : List Nat
  field : Nat
  overrides : List Nat
  gallery : List Nat
  strings : List Nat
  starts : List String
  extras : List Nat
  deriving ToJson, FromJson, DecidableEq

def air : Selector :=
  ⟨[12077,12076,12073,12074,12075],[1,2,3,4],0xB828,[0x57D584,0x57D584],
   [12079,1,3,4],[0x495978,0x495988,0x495980,0x495990],
   ["seen170","seen700","seen163","seen800"],[0xF43210,0xF6FCB0]⟩

structure Menu where
  title : List Nat
  spans : List Nat
  stride : Nat
  offsets : List Nat
  targets : List Nat
  args : List Nat
  items : List Nat
  page : List Nat
  dispatch : List Nat
  resource : Nat
  first : String
  deriving ToJson, FromJson, DecidableEq

def kanon : Menu :=
  ⟨[0x168A8E0,0x493E20,0x319FA0],[0x8E8,0x390],0x1C8,
   [0xD80,0xF48,0x1110,0x12D8,0x14A0,0x9F0,0xBB8],
   [0x14C7E10,0x10F8A20,0x164EFF0,0x10E8E60,0x162CFB0,0xEF4490,0xF20080],
   [0,1,0,1,0,0,0],[1,0,1],[0x388,0x38C,0x38C],[0x14C7E10,0x38,0x40],1,"seen050"⟩

-- TEST EAX,EAX is a nonzero test even outside the decoded bit domain.
def count (s : Store) (o : UInt32) : Nat :=
  let test := fun i => s.read air.registers[i]! ≠ 0
  if test 0 ∨ o = 1 then air.counts[3]!
  else if test 1 then air.counts[2]!
  else if test 2 ∧ test 3 ∧ test 4 then air.counts[1]!
  else air.counts[0]!

def bits (s : Store) := Air.clears.all fun (k,_) => s.read k == 0 || s.read k == 1

theorem count_eq (s : Store) (o : UInt32) (h : bits s = true) :
    count s o = Unlock.airChapterCount s o := by
  have bit (k : Slot) (m : k ∈ Air.clears.map Prod.fst) : s.read k ≠ 0 ↔ s.read k = 1 := by
    obtain ⟨⟨i,x⟩,mem,rfl⟩ := List.mem_map.mp m
    have v := List.all_eq_true.mp h (i,x) mem
    simp at v
    dsimp
    omega
  simp [count,air,bit 12077 (by decide),bit 12076 (by decide),bit 12073 (by decide),
    bit 12074 (by decide),bit 12075 (by decide),Unlock.airChapterCount,Unlock.airStage]
  by_cases ho : o = 1 <;> simp [ho]
  (repeat' split) <;> simp_all

def select (s : Store) (o : UInt32) (i : Nat) :=
  if i < count s o then air.starts[i]? else none

-- The ordinary object additionally checks name lookup, bounds and record type.
def enabled (s : Store) (o : UInt32) (i : Nat) (present : String → Bool) :=
  (select s o i).filter present

theorem prefix_exact (s : Store) (o : UInt32) (i : Nat) (name : String)
    (present : String → Bool) :
    enabled s o i present = some name ↔
      i < count s o ∧ air.starts[i]? = some name ∧ present name = true := by
  unfold enabled select
  split <;> simp [*]

-- The graph distinguishes two DREAM records at the same native AIR item.
def histories (s : Store) (i root h : Nat) : Bool :=
  match i with
  | 0 => root == 0 && h == 0
  | 1 => root == 1 && h == 0
  | 2 => root == 3 + h && h < 2 && (Air.handoff (h == 1) "seen241+415282").eval s
  | 3 => root == 2 && h == 0
  | _ => false

def choice (s : Store) (o : UInt32) (i root : Nat) (scene : String) (h : Nat) :=
  bits s && some scene == select s o i && histories s i root h

theorem choice_eq (s : Store) (o : UInt32) (i root : Nat) (scene : String) (h : Nat) :
    choice s o i root scene h = Unlock.airChoice s o i root scene h := by
  by_cases b : bits s = true
  · have hb := b
    unfold bits at hb
    simp only [choice,select,count_eq s o b,Unlock.airChoice,hb,b]
    match i with
    | 0 | 1 | 2 | 3 | _ + 4 =>
      split <;> apply Bool.eq_iff_iff.mpr <;> simp [air,histories, *,and_assoc,and_left_comm,and_comm]
  · simp only [choice,b,Bool.false_and]
    unfold bits at b
    simp only [Unlock.airChoice,Bool.eq_false_iff.mpr b,Bool.and_false,Bool.false_and]

def galleryPages (s : Store) (o : UInt32) :=
  if s.read air.gallery[0]! != 0 || o == UInt32.ofNat air.gallery[1]! then air.gallery[3]!
  else air.gallery[2]!

theorem gallery_eq (s : Store) (o : UInt32) :
    galleryPages s o = Unlock.airGalleryPages s o := by
  simp [galleryPages,air,Unlock.airGalleryPages]

theorem gallery (s t : Store) (o : UInt32) (h : s.read 12079 = t.read 12079) :
    (Unlock.airGalleryPages s o = 4 ↔ s.read 12079 ≠ 0 ∨ o = 1) ∧
    Unlock.airGalleryPages s o = Unlock.airGalleryPages t o :=
  ⟨Unlock.air_gallery_four_iff s o,by simp [Unlock.airGalleryPages,h]⟩

inductive Action where
  | start (scene : String) | load | options | manual | exit | cg | music
  deriving DecidableEq, Repr

def destination (m : Menu) (addr : Nat) : Option Action :=
  if m.dispatch.head? == some addr then some (.start m.first) else
  match addr with
  | 0x10F8A20 => some .load
  | 0x164EFF0 => some .options
  | 0x10E8E60 => some .manual
  | 0x162CFB0 => some .exit
  | 0xEF4490 => some .cg
  | 0xF20080 => some .music
  | _ => none

def descriptors (m : Menu) (active : Fin 2) :=
  let n := (m.spans.headD 0) / m.stride
  let k := (m.spans[1]?.getD 0) / m.stride
  let rows := m.targets.zip m.args
  let page := if active = 0 then rows.take n else (rows.drop n).take k
  if m.items == [1,0,1] then page else []

def actions (m : Menu) (a : Fin 2) :=
  (descriptors m a).filterMap fun (addr,_) => destination m addr

def Dispatch (a : Fin 2) : Prop :=
    descriptors kanon a = if a = 0 then
      [(0x14C7E10,0),(0x10F8A20,1),(0x164EFF0,0),(0x10E8E60,1),(0x162CFB0,0)]
      else [(0xEF4490,0),(0xF20080,0)]

theorem dispatch (a : Fin 2) : Dispatch a := by
  revert a
  unfold Dispatch
  decide

theorem pages (a : Fin 2) :
    actions kanon a = if a = 0 then [.start "seen050",.load,.options,.manual,.exit]
      else [.cg,.music] := by
  revert a
  decide

theorem permits (a : Fin 2) :
    (.start "seen050" ∈ actions kanon a ↔ a = 0) ∧
    (.cg ∈ actions kanon a ↔ a = 1) ∧ (.music ∈ actions kanon a ↔ a = 1) := by
  revert a
  decide

structure Title where
  active : Fin 2
  flags : Store
  cg : List Bool
  music : List Bool

def available (t : Title) := actions kanon t.active

theorem independent (x y : Title) :
    available x = available y ↔ x.active = y.active := by
  unfold available
  rw [pages,pages]
  split <;> split <;> simp_all <;> omega

def roots (isAir : Bool) : List (String × Nat) :=
  if isAir then [(air.starts[0]!,0),(air.starts[1]!,0),(air.starts[3]!,0),
    (air.starts[2]!,0),(air.starts[2]!,1)]
  else (List.range 4).map (kanon.first,·)

def bound (isAir : Bool) (p : Compiled) (g : Graph) :=
  g.roots.toList.map (fun r => (r.scene,r.history)) == roots isAir &&
    g.roots.toList.all fun r => p.scenes[r.entry]? == some r.scene &&
      (p.program.fetch ⟨r.entry,0⟩).isSome && r.row < g.rows.size

def Bound (isAir : Bool) (p : Compiled) (g : Graph) :=
  g.roots.toList.map (fun r => (r.scene,r.history)) = roots isAir ∧
  ∀ r ∈ g.roots.toList, p.scenes[r.entry]? = some r.scene ∧
    (p.program.fetch ⟨r.entry,0⟩).isSome = true ∧ r.row < g.rows.size

theorem bindings {isAir p g} (h : bound isAir p g = true) : Bound isAir p g := by
  simpa only [bound,Bound,Bool.and_eq_true,List.all_eq_true,beq_iff_eq,decide_eq_true_eq,and_assoc] using h

-- The native page gate precedes the independently checked restart and carry.
def enter (p : Compiled) (g : Graph) (isAir : Bool) (a : Fin 2)
    (root : Nat) (prior start : State) :=
  g.roots[root]?.any fun r =>
    prior.cursor.isNone && prior.stack.isEmpty && p.scenes[r.entry]? == some r.scene &&
    (p.program.fetch ⟨r.entry,0⟩).isSome &&
    start == state ⟨r.entry,0⟩ [] (if isAir then Unlock.carry prior.regs else Unlock.restart prior.regs) &&
    if isAir then [0,1,2,3].any fun i => choice prior.regs 0 i root r.scene r.history
    else decide (.start r.scene ∈ actions kanon a) && r.history == root &&
      Unlock.kanonStart prior.regs root

theorem correspondence (p : Compiled) (g : Graph) (isAir : Bool) (a : Fin 2)
    (root : Nat) (prior start : State) :
    enter p g isAir a root prior start =
      ((isAir || a == 0) && Unlock.checkAdmission p g isAir root prior start) := by
  cases isAir
  · cases loc : g.roots[root]? with
    | none => simp [enter,Unlock.checkAdmission,loc]
    | some r =>
      by_cases h : a = 0 <;>
        apply Bool.eq_iff_iff.mpr <;> simp [enter,Unlock.checkAdmission,loc,pages,h]
  · simp only [enter,Unlock.checkAdmission,choice_eq,if_true,Bool.true_or,Bool.true_and]

def render {α : Type} [ToJson α] (x : α) := (toJson x).compress ++ "\n"

inductive Inventory where
  | selector (data : Selector)
  | menu (data : Menu)
  deriving DecidableEq

def inventory (isAir : Bool) := if isAir then Inventory.selector air else .menu kanon

def decode (isAir : Bool) (raw : String) : Option Inventory := do
  let j ← (Json.parse raw).toOption
  if isAir then return .selector (← (fromJson? j).toOption)
  else return .menu (← (fromJson? j).toOption)

def canonical : Inventory → String
  | .selector d => render d
  | .menu m => render m

def Certified (isAir : Bool) (p : Compiled) (g : Graph) (raw : String) :=
  raw.replace "\r\n" "\n" = canonical (inventory isAir) ∧
  decode isAir raw = some (inventory isAir) ∧
  Bound isAir p g ∧
  (∀ a i prior start, enter p g isAir a i prior start =
    ((isAir || a == 0) && Unlock.checkAdmission p g isAir i prior start)) ∧
  (if isAir then
    (∀ s o i name present, enabled s o i present = some name ↔
      i < count s o ∧ air.starts[i]? = some name ∧ present name = true) ∧
    (∀ s o, bits s = true → count s o = Unlock.airChapterCount s o) ∧
    (∀ s o i r scene h, choice s o i r scene h = Unlock.airChoice s o i r scene h) ∧
    (∀ s o, galleryPages s o = Unlock.airGalleryPages s o) ∧
    (∀ (s t : Store) o, s.read 12079 = t.read 12079 →
      (Unlock.airGalleryPages s o = 4 ↔ s.read 12079 ≠ 0 ∨ o = 1) ∧
      Unlock.airGalleryPages s o = Unlock.airGalleryPages t o)
  else
    (∀ a, Dispatch a) ∧
    (∀ a, actions kanon a = if a = 0 then [.start "seen050",.load,.options,.manual,.exit]
      else [.cg,.music]) ∧
    (∀ a, (.start "seen050" ∈ actions kanon a ↔ a = 0) ∧
      (.cg ∈ actions kanon a ↔ a = 1) ∧ (.music ∈ actions kanon a ↔ a = 1)) ∧
    (∀ x y, available x = available y ↔ x.active = y.active))

theorem classify {isAir p g raw d} (e : decode isAir raw = some d)
    (h : raw.replace "\r\n" "\n" = canonical d) (i : d = inventory isAir)
    (b : bound isAir p g = true) : Certified isAir p g raw := by
  subst d
  refine ⟨h,e,bindings b,correspondence p g isAir,?_⟩
  cases isAir
  · exact ⟨dispatch,pages,permits,independent⟩
  · exact ⟨prefix_exact,count_eq,choice_eq,gallery_eq,gallery⟩

def verify (isAir : Bool) (p : Compiled) (g : Graph) (raw : String) :
    Except String (PLift (Certified isAir p g raw)) :=
  match e : decode isAir raw with
  | none => .error "Malformed title evidence"
  | some d =>
    if h : raw.replace "\r\n" "\n" = canonical d then
      if i : d = inventory isAir then
        if b : bound isAir p g then
          .ok ⟨classify e h i b⟩
        else .error "Unbound title start"
      else .error "Wrong title inventory"
    else .error "Noncanonical title evidence"

end KeyGuides.Admission
