import KeyGuides.Gallery
import KeyGuides.RetryProgress

namespace KeyGuides.DirectCollections
open Lean Gallery Persistence.Retry

abbrev Bitmap := Nat → Bool

structure State where
  cg : Bitmap
  music : Bitmap
  story : Store
  varS1 : Bitmap
  gate : Nat

def write (before : Bitmap) (target : Option Nat) : Bitmap :=
  fun i => target == some i || before i

def Exact (before after : Bitmap) (hit : Nat → Prop) : Prop :=
  (∀ i, after i = true ↔ hit i ∨ before i = true) ∧
  (∀ i, ¬hit i → after i = before i) ∧
  (after = before ↔ ∀ i, hit i → before i = true)

theorem write_exact {target : Option Nat} {hit : Nat → Prop}
    (h : ∀ i, target = some i ↔ hit i) (b : Bitmap) : Exact b (write b target) hit := by
  have eq : ∀ i, write b target i = true ↔ hit i ∨ b i = true := by
    simp [write,h]
  refine ⟨eq,fun i hi => ?_,⟨fun e i hi => ?_,fun f => ?_⟩⟩
  · simp [write,show target ≠ some i from mt (h i).mp hi]
  · rw [← e]
    exact (eq i).mpr (.inl hi)
  · funext i
    apply Bool.eq_iff_iff.mpr
    rw [eq]
    exact ⟨fun x => x.elim (f i) id,Or.inr⟩

def index (value limit : Nat) : Option Nat :=
  if 0 < value && value ≤ limit then some (value-1) else none

theorem index_iff (value limit i : Nat) :
    index value limit = some i ↔ value = i+1 ∧ i < limit := by
  unfold index
  split <;> simp_all <;> omega

def special (mode : Int) := 1 ≤ mode && mode ≤ 5

/-- Direct grid records have layer zero and slot zero or one. Both polls
are on the dispatch path. Secondary readiness never selects the bitmap ID. -/
def committed (air : Bool) (c : Gallery.Command) (p : Poll) :=
  let q := {p with reached := fun _ => true, operand := 0}
  image c && !blocked air q .displayId && !blocked air q .lookup

structure Image where
  poll : Poll := {}
  bypass : Bool := false
  aliasOf : Nat → UInt16 := fun _ => 0
  type2 : Nat → Nat
  limit : Nat

def resolved (x : Image) (id : Nat) :=
  let alias := (x.aliasOf id).toNat
  if special x.poll.mode || x.bypass || alias == 0 then id else alias

def display (air : Bool) (c : Gallery.Command) (x : Image) (s : State) : State :=
  if committed air c x.poll then
    let target := if s.gate = 0 then index (x.type2 (resolved x c.resource)) x.limit else none
    {s with cg := write s.cg target, gate := 0}
  else s

def DisplaySpec (air : Bool) (c : Gallery.Command) (x : Image) (s : State) :=
  let t := display air c x s
  Exact s.cg t.cg (fun i => committed air c x.poll = true ∧ s.gate = 0 ∧
    x.type2 (resolved x c.resource) = i+1 ∧ i < x.limit) ∧
  t.gate = (if committed air c x.poll then 0 else s.gate) ∧
  t.music = s.music ∧ t.story = s.story ∧ t.varS1 = s.varS1

theorem display_exact (air c x s) : DisplaySpec air c x s := by
  by_cases h : committed air c x.poll = true
  · simp only [DisplaySpec,display,h,if_true,true_and,and_true]
    apply write_exact; intro i
    split <;> simp_all [index_iff]
  · simpa [DisplaySpec,display,h,write] using
      (write_exact (target := none) (hit := fun _ => False) (by simp) s.cg)

/-- For the positive literal requests in the two archives. Mode 2 is the
default and the sole explicit mode. The optional restart byte is absent. -/
structure Playback where
  mode : Int := 0
  reg26033 : Nat := 0
  current : Nat := 0
  playing : Bool := false
  status : Nat := 0
  limit : Nat

def playback (op : Nat) := op == 0x6b || op == 0x16b

def attempts (c : Gallery.Command) (x : Playback) :=
  c.opcode == 0x17b || (playback c.opcode &&
    if special x.mode then x.reg26033 == 0
    else x.current != c.resource || (!x.playing && x.status == 12))

def track (s : State) (id limit : Nat) : State :=
  {s with music := write s.music (index (id-100000) limit)}

def play (c : Gallery.Command) (x : Playback) (s : State) :=
  if attempts c x then track s c.resource x.limit else s

def title (limit : Nat) (s : State) := track s 100012 limit

def MusicSpec (s t : State) (hit : Nat → Prop) :=
  Exact s.music t.music hit ∧ t.cg = s.cg ∧ t.story = s.story ∧
    t.varS1 = s.varS1 ∧ t.gate = s.gate

theorem play_exact (c x s) : MusicSpec s (play c x s)
    (fun i => attempts c x = true ∧ c.resource = 100001+i ∧ i < x.limit) := by
  by_cases h : attempts c x = true
  · simp only [MusicSpec,play,h,if_true,true_and,and_true,track]
    apply write_exact; intro i
    rw [index_iff]
    omega
  · simpa [MusicSpec,play,h,write] using
      (write_exact (target := none) (hit := fun _ => False) (by simp) s.music)

theorem title_exact (limit s) : MusicSpec s (title limit s)
    (fun i => i = 11 ∧ 11 < limit) := by
  refine ⟨write_exact (fun i => ?_) _,rfl,rfl,rfl,rfl⟩
  rw [index_iff]
  omega

structure Data where
  grid : List Nat
  reverse : List Reverse
  cg : List Nat
  base : Nat
  count : Nat
  tracks : List Nat
  cmds : List Gallery.Command

def read (e : Json) : Except String Data := do
  let r ← e.getObjVal? "raw"
  let system ← r.getObjVal? "system"
  let music : Pack ← fromJson? (← r.getObjVal? "music")
  let first := fun key => do
    let lists : List (List Nat) ← fromJson? (← system.getObjVal? key)
    pure (lists.head?.getD [])
  return ⟨← fromJson? (← e.getObjVal? "grid"),
    ← fromJson? (← (← r.getObjVal? "table").getObjVal? "reverse"),
    ← first "cg", music.base,music.count,← first "music",← fromJson? (← r.getObjVal? "commands")⟩

def lookup (d : Data) (id : Nat) : Nat :=
  let v := d.reverse.findSome? fun r =>
    if r.base ≤ id then r.indices[id-r.base]? else none
  (v.getD (-1) + 1).toNat

def ids (d : Data) (cg : Bool) :=
  (if cg then d.grid else d.tracks).filter fun id => d.cmds.any (·.resource == id)

def rows (d : Data) (cg : Bool) :=
  (ids d cg).map fun id =>
    let ops := (d.cmds.filter (·.resource == id)).map Gallery.Command.opcode
    id :: (if cg then d.cg.indexOf id else id-d.base) :: ops.eraseDups.mergeSort

def titleSites (air : Bool) : List Nat :=
  if air then [] else [0x31A104,100012,0x31D3F0,0x31D4A3,0x31D5AD]

def canonical (air : Bool) (d : Data) (sites : List Nat) :=
  let handlers : List Nat := if air then
      [0x18F552,0x195914,0x196D8A,0xCE5A0,0x15B5A0,0x15E810,0x501A80,0x501A7C]
    else [0x18B900,0x191C2E,0x193049,0xCC5B0,0x157CE0,0x15AF50,0x4FEDD0,0x4FEDCC]
  (Json.mkObj [("cg",toJson (rows d true)),("music",toJson (rows d false)),
    ("handlers",toJson (handlers ++ [30022,30022,30022,30022,26033])),
    ("title",toJson sites)]).compress ++ "\n"

abbrev Spans := List (Loc × Nat)

def anchor (air : Bool) (c : Gallery.Command) :=
  c.opcode == 0x16b && (c.scene,c.pc,c.after,c.resource) ==
    (if air then ("seen163",12574,12584,100006) else ("seen050",102,112,100017))

def bound (d : Data) (cg : Bool) (id : Nat) :=
  if cg then index (lookup d id) d.cg.length = some (d.cg.indexOf id)
  else index (id-100000) d.count = some (d.tracks.indexOf id)

instance (d : Data) (cg : Bool) (id : Nat) : Decidable (bound d cg id) := by
  unfold bound
  split <;> infer_instance

/-- A witness is a fetch and a successful local attempt under the pinned
lookup, clear gates and idle playback. No liveness premise is inferred. -/
def ready (air : Bool) (d : Data) (cg : Bool) (c : Gallery.Command) :=
  let blank : State := ⟨fun _ => false,fun _ => false,{},fun _ => false,0⟩
  if cg then
    let x : Image := {type2 := lookup d, limit := d.cg.length}
    (display air c x blank).cg (d.cg.indexOf c.resource)
  else (play c {limit := d.count} blank).music (d.tracks.indexOf c.resource)

def Covered (air : Bool) (d : Data) (spans : Spans) (cg : Bool) :=
  ∀ id ∈ ids d cg, ∃ c ∈ d.cmds, ready air d cg c = true ∧ c.resource = id ∧
    ∃ span ∈ spans, covers c span = true

def covered (air : Bool) (d : Data) (spans : Spans) (cg : Bool) :=
  let reached := witnessed (d.cmds.filter (ready air d cg)) spans
  (ids d cg).all reached.contains

theorem coverage {air d spans cg} (h : covered air d spans cg = true) :
    Covered air d spans cg := by
  simp only [covered,List.all_eq_true,List.contains_iff_mem,witnessed_iff,List.mem_filter] at h
  intro id hi
  obtain ⟨c,⟨hc,ok⟩,eq,w⟩ := h id hi
  exact ⟨c,hc,ok,eq,w⟩

def titleEvidence (raw : String) : Option (List Nat) :=
  (Json.parse raw >>= (·.getObjVal? "title") >>= fromJson?).toOption

def Certified (air : Bool) (d : Data) (spans : Spans) (raw : String) :=
  raw.replace "\r\n" "\n" = canonical air d (titleSites air) ∧
  titleEvidence raw = some (titleSites air) ∧
  (ids d true).length = (if air then 121 else 141) ∧
  (ids d false).length = (if air then 26 else 21) ∧
  d.cg.length = (if air then 162 else 148) ∧
  d.base = 100001 ∧ d.count = (if air then 28 else 22) ∧
  d.tracks = List.range' d.base d.count ∧
  (∀ id ∈ ids d true, bound d true id) ∧
  (∀ id ∈ ids d false, bound d false id) ∧
  Covered air d spans true ∧ Covered air d spans false ∧
  (∃ c ∈ d.cmds, anchor air c = true ∧ ∃ span ∈ spans, covers c span = true) ∧
  (∀ c x s, DisplaySpec air c x s) ∧
  (∀ c x s, MusicSpec s (play c x s)
    (fun i => attempts c x = true ∧ c.resource = 100001+i ∧ i < x.limit)) ∧
  (air = false → ∀ limit s, MusicSpec s (title limit s) (fun i => i = 11 ∧ 11 < limit))

def verify (air : Bool) (d : Data) (spans : Spans) (raw : String) :
    Except String (PLift (Certified air d spans raw)) :=
  if a : (ids d true).length = (if air then 121 else 141) then
  if b : (ids d false).length = (if air then 26 else 21) then
  if l : d.cg.length = (if air then 162 else 148) then
  if m : d.base = 100001 ∧ d.count = (if air then 28 else 22) ∧
      d.tracks = List.range' d.base d.count then
  if u : ∀ id ∈ ids d true, bound d true id then
  if v : ∀ id ∈ ids d false, bound d false id then
  if w : d.cmds.any (fun c => anchor air c && spans.any (covers c)) = true then
  if t : titleEvidence raw = some (titleSites air) then
  if e : raw.replace "\r\n" "\n" = canonical air d ((titleEvidence raw).getD []) then
  if f : covered air d spans true = true then
  if g : covered air d spans false = true then
    .ok ⟨by
      simp only [List.any_eq_true,Bool.and_eq_true] at w
      rw [t,Option.getD_some] at e
      exact ⟨e,t,a,b,l,m.1,m.2.1,m.2.2,u,v,coverage f,coverage g,w,
        display_exact air,play_exact,fun _ => title_exact⟩⟩
  else .error "Missing direct music witness"
  else .error "Missing direct image witness"
  else .error "Wrong direct commands or native sites"
  else .error "Wrong title playback sites"
  else .error "Missing direct playback anchor"
  else .error "Invalid direct music index"
  else .error "Invalid direct CG index"
  else .error "Wrong music table"
  else .error "Wrong CG limit"
  else .error "Wrong direct music count"
  else .error "Wrong direct CG count"

end KeyGuides.DirectCollections
