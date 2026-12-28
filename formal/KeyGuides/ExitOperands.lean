import KeyGuides.Terminals

namespace KeyGuides.ExitOperands
open Lean Reduction

structure Site where
  scene : String
  pc : Nat
  word : Nat
  deriving ToJson, FromJson, DecidableEq

structure Inventory where
  sites : List Site
  setter : Nat
  retry : Nat
  modeLimit : Nat
  load : Nat
  handler : Nat
  consume : Nat
  deriving ToJson, FromJson, DecidableEq

def pinned (air : Bool) (xs : List Site) : Inventory :=
  if air then ⟨xs,0x15e810,0x18ed6e,4,0x182f8a,0x18edfc,0x18b630⟩
  else ⟨xs,0x15af50,0x18b17a,4,0x17f51a,0x18b208,0x187a70⟩

def canonical (a : Inventory) := (toJson a).compress ++ "\n"

def Site.row (x : Site) : Json :=
  .arr #[toJson x.scene,toJson x.pc,toJson 793,toJson x.word,toJson (x.pc + 8)]

def program (vm : Json) : Option (List Site) := do
  let rows ← (vm.getObjVal? "program" >>= Json.getArr?).toOption
  let exits := rows.toList.filter fun r => (r.getArrVal? 2 >>= Json.getNat?).toOption == some 793
  exits.mapM fun r => do
    let #[scene,pc,_,word,after] ← r.getArr?.toOption | none
    let x : Site := ⟨← scene.getStr?.toOption,← pc.getNat?.toOption,← word.getNat?.toOption⟩
    guard (after.getNat?.toOption == some (x.pc + 8))
    return x

def histogram (xs : List Site) :=
  let ws := xs.map Site.word
  (ws.length,ws.count 32768,ws.count 32769,ws.count 32770)

def counts (air : Bool) := if air then (15,9,4,2) else (11,7,3,1)

def anchors (air : Bool) : List Site :=
  if air then [⟨"seen241",354840,32769⟩,⟨"seen241",415282,32770⟩]
  else [⟨"seen236",346060,32770⟩]

inductive Owner where
  | main | alternate | other
  deriving DecidableEq

inductive Control where
  | retry | stop | notifyStop
  deriving DecidableEq

/-- The two header stores are zero-extended. Only the main VM retries. -/
def dispatch (limit : Nat) (owner : Owner) (mode word : Nat) :=
  let w := word % 65536
  let control := match owner with
    | .main => if 1 ≤ mode ∧ mode ≤ limit + 1 then Control.retry else .stop
    | .alternate => .notifyStop
    | .other => .stop
  (control,w,w)

def key (w : Nat) := (w / 16384 % 4,w % 16384)

/-- Conditional main-VM consumption of the pending word. A missing table
or a negative base has no usable entry. -/
def mark (table : Nat → Option (Nat × Nat)) (w : Nat) : Option Nat := do
  let (group,index) := key w
  let (base,size) ← table group
  if index < size then some (base + index) else none

def Valid (w : Nat) := w ∈ [32768,32769,32770]
instance (w : Nat) : Decidable (Valid w) := by unfold Valid; infer_instance

theorem effects {w : Nat} (h : Valid w) (owner : Owner) (mode : Nat)
    (table : Nat → Option (Nat × Nat)) :
    dispatch 4 owner mode w =
      ((match owner with
        | .main => if 1 ≤ mode ∧ mode ≤ 5 then Control.retry else .stop
        | .alternate => .notifyStop
        | .other => .stop),w,w) ∧
    key w = (2,w - 32768) ∧
    mark table w = (table 2).bind (fun (base,size) =>
      if w - 32768 < size then some (base + (w - 32768)) else none) := by
  simp [Valid] at h
  rcases h with rfl | rfl | rfl <;>
    cases owner <;> exact ⟨rfl,rfl,rfl⟩

inductive Path where
  | pause | wrapper | primary | finish
  deriving DecidableEq

/-- One main-loop poll with stable mode and register samples. The two
pending-header flags tested by this loop are set for 0x319. -/
def poll (mode w : Nat) (forceCheck wasRead reg26019 allowGroup2 : Bool) : Path :=
  if 1 ≤ mode ∧ mode ≤ 5 then
    if (forceCheck || (!wasRead && !reg26019)) && !((key w).1 == 2 && allowGroup2) then .pause
    else if reg26019 then .primary else .wrapper
  else .finish

theorem paths {w : Nat} (h : Valid w) (mode : Nat) (forceCheck wasRead reg26019 allow : Bool) :
    poll mode w forceCheck wasRead reg26019 allow =
      (if 1 ≤ mode ∧ mode ≤ 5 then
        if (forceCheck || (!wasRead && !reg26019)) && !allow then .pause
        else if reg26019 then .primary else .wrapper
      else .finish) ∧
    (poll mode w forceCheck wasRead reg26019 allow = .finish ↔
      (dispatch 4 .main mode w).1 = .stop) := by
  have group := (effects h .main mode (fun _ => none)).2.1
  simp [poll,group,dispatch]
  split <;> cases reg26019 <;> simp [Nat.not_le]

/-- Project only the completed main-VM stop. A retry has no title step. -/
def project (p : Program) (c : Cursor) (s : Store) (control : Control) :=
  if control = .stop then transition p (state c [] s) .advance else none

theorem title {p : Program} {c line} (f : p.fetch c = some ⟨line,.returnmenu⟩)
    (s : Store) (mode w : Nat) :
    project p c s (dispatch 4 .main mode w).1 =
      (if 1 ≤ mode ∧ mode ≤ 5 then none else some ⟨none,[],s⟩) ∧
    ∀ a, transition p ⟨none,[],s⟩ a = none := by
  obtain ⟨step,halt⟩ := Terminals.title_bound f s
  refine ⟨?_,halt⟩
  by_cases h : 1 ≤ mode ∧ mode ≤ 5 <;> simp [dispatch,project,h,step]

def Certified (air : Bool) (vm : Json) (raw : String) (a : Inventory) :=
  raw.replace "\r\n" "\n" = canonical a ∧
  a = pinned air a.sites ∧
  program vm = some a.sites ∧
  histogram a.sites = counts air ∧
  (a.sites.map fun x => (x.scene,x.pc)).Nodup ∧
  (∀ x ∈ anchors air, x ∈ a.sites) ∧
  (∀ x ∈ a.sites, Valid x.word ∧
    (decodeRow x.row).toOption = some ⟨⟨x.scene,x.pc⟩,.returnmenu,x.pc+8⟩) ∧
  (∀ x ∈ a.sites, ∀ owner mode table,
    (dispatch a.modeLimit owner mode x.word).1 = (dispatch 4 owner mode 32768).1 ∧
    key x.word = (2,x.word - 32768) ∧
    mark table x.word = (table 2).bind (fun (base,size) =>
      if x.word - 32768 < size then some (base + (x.word - 32768)) else none)) ∧
  (∀ x ∈ a.sites, ∀ mode forceCheck wasRead reg allow,
    poll mode x.word forceCheck wasRead reg allow = .finish ↔
      (dispatch a.modeLimit .main mode x.word).1 = .stop) ∧
  (∀ x ∈ a.sites, ∀ (p : Program) c line, p.fetch c = some ⟨line,.returnmenu⟩ →
    ∀ s mode, project p c s (dispatch a.modeLimit .main mode x.word).1 =
      (if 1 ≤ mode ∧ mode ≤ 5 then none else some ⟨none,[],s⟩) ∧
    ∀ act, transition p ⟨none,[],s⟩ act = none)

theorem inventory {air vm raw a} (h : Certified air vm raw a) :
    (program vm).map histogram = some (counts air) ∧
    ∀ xs, program vm = some xs →
      (xs.map fun x => (x.scene,x.pc)).Nodup ∧
      (∀ x ∈ anchors air, x ∈ xs) ∧ (∀ x ∈ xs, Valid x.word) := by
  obtain ⟨_,_,rows,n,unique,sites,valid,_⟩ := h
  rw [rows,← n]
  refine ⟨rfl,fun xs eq => ?_⟩
  cases eq
  exact ⟨unique,sites,fun x hx => (valid x hx).1⟩

def verify (air : Bool) (vm : Json) (raw : String) (a : Inventory) :
    Except String (PLift (Certified air vm raw a)) := do
  if e : raw.replace "\r\n" "\n" = canonical a then
    if h : a = pinned air a.sites ∧ program vm = some a.sites ∧
        histogram a.sites = counts air ∧ (a.sites.map fun x => (x.scene,x.pc)).Nodup ∧
        (∀ x ∈ anchors air, x ∈ a.sites) ∧
        (∀ x ∈ a.sites, Valid x.word ∧
          (decodeRow x.row).toOption = some ⟨⟨x.scene,x.pc⟩,.returnmenu,x.pc+8⟩) then
      let ⟨pin,rows,n,unique,sites,valid⟩ := h
      have limit : a.modeLimit = 4 := by
        have l := congrArg Inventory.modeLimit pin
        cases air <;> exact l
      return ⟨e,pin,rows,n,unique,sites,valid,fun x hx owner mode table => by
        rw [limit]
        exact ⟨rfl,(effects (valid x hx).1 owner mode table).2⟩,
        fun x hx m forceCheck read reg allow => by
          rw [limit]
          exact (paths (valid x hx).1 m forceCheck read reg allow).2,
        fun x _ _ _ _ f s mode => by rw [limit]; exact title f s mode x.word⟩
    else throw "Wrong EXIT dispatch, VM rows, counts, key sites or decoding"
  else throw "Noncanonical EXIT evidence"

end KeyGuides.ExitOperands
