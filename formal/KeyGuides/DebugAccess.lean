import KeyGuides.Eligibility

namespace KeyGuides.DebugAccess
open Lean Reduction DirectCollections Gallery Eligibility

structure Evidence where
  guards : List Nat
  tails : List (Nat × String)
  zeros : List Nat
  zeroFill : List Nat
  stores : List Nat
  slot : Nat
  refs : List (List Nat)
  ones : List Nat
  loads : List Nat
  launch : List Nat
  key : Nat
  handlers : List Nat
  gate : Nat
  flow : List (List Nat)
  counter : Nat
  blocks : List (List Nat)
  aux : List (Nat × Nat × String)
  deriving ToJson, FromJson

def guardsPin (air : Bool) :=
  (if air then [0x24bfc1,0x44f0b8] else [0x247a58,0x44d0b8]) ++ [256,122,1,3]

def tailsPin (air : Bool) :=
  [(if air then 0x48e160 else 0x48b3b8,"6fd97c595c6f96e06ec8d06205d62d2c5cfc5697f2cc4af3ade4c0b62c51feaa"),
   (if air then 0x48e148 else 0x48b408,"5728f8dc5c8792f22dba16db3622aa5c83b98fb2c057b653fb8da447e4346e7f")]

def zerosPin (air : Bool) : List Nat :=
  if air then [
    0x7c0a4,0x7c1e5,0x7c2d1,0x8080a,0x80970,0x80a52,0x1bfa27,
    0x2bacf5,0x2fc204,0x2fc345,0x2fc431]
  else [
    0x79824,0x79965,0x79a51,0x7de8a,0x7dff0,0x7e0d2,0x1b92ba,
    0x2b5b78,0x2f67a4,0x2f68e5,0x2f69d1]

def zeroFillPin (air : Bool) : List Nat :=
  if air then [0x57bc00,0x17b044c]
  else [0x579200,0x170dc7c]

def storesPin (air : Bool) : List Nat :=
  if air then [0x2daab1,0x2daac0]
  else [0x2d50d1,0x2d50e0]

def slotPin (air : Bool) : Nat :=
  if air then 0x490338
  else 0x48d568

def refsPin (air : Bool) : List (List Nat) :=
  if air then [[0x640e0,0x47e078],[0x65102,0x47e080],[0x65127,0x47e080],[0x6523e,0x47e080]]
  else [[0x61980,0x47b530],[0x62982,0x47b538],[0x629a7,0x47b538],[0x62abe,0x47b538]]

def onesPin (air : Bool) : List Nat :=
  if air then [
    0x1f621,0x6dabf,0x70e98,0x715ed,0x76212,0x76906,0x78cb0,
    0x7dc45,0x85f76,0x12127e,0x1400da,0x15edb2,0x1c172e,0x1da239,
    0x1e33ed,0x1ecbd1,0x1f10e4,0x1f1345,0x1fe9c8,0x216520,0x21655e,
    0x21682d,0x2218d0,0x312d53]
  else [
    0x1f151,0x739b2,0x74056,0x76440,0x7b352,0x833d6,0x11e8ae,
    0x13d01e,0x15b4f2,0x1bb03e,0x1d3629,0x1dc87d,0x1e5931,0x1e9e04,
    0x1ea068,0x1f737a,0x20f8a4,0x20f8e9,0x20fbad,0x21ab70]

def loadsPin (air : Bool) : List Nat :=
  if air then [0x8476d,0x18301e,0x2d8f12,0x2d9135,0x2d9358,0x2da41e,0x2daaa9]
  else [0x81c8d,0x17f5ae,0x2d3527,0x2d374a,0x2d396d,0x2d4a3e,0x2d50c9]

def launchPin (air : Bool) : List Nat :=
  if air then [0x2b6bfb,0x2b6cec]
  else [0x2b1a9b,0x2b1b8c]

def keyPin (air : Bool) : Nat :=
  if air then 0x2da9d0
  else 0x2d4ff0

def handlersPin (air : Bool) : List Nat :=
  if air then [0x18e8c2,0x18f0a9,0x18edfc,0x196d22,0x196d8a,0x15b390,0x15b5a0]
  else [0x18acde,0x18b4a8,0x18b208,0x192fe1,0x193049,0x157ad0,0x157ce0]

def gatePin (air : Bool) : Nat :=
  if air then 0x108b5b8
  else 0x102bde8

def counterPin (air : Bool) : Nat :=
  if air then 0x57d584
  else 0x57a9c4

def auxPin (air : Bool) : List (Nat × Nat × String) :=
  if air then [
    (26,3162,"25cf63d4d5cd263189a19498a67747626c50a99d07a0b06f552dd978c95f0a83"),
    (27,110,"09cf96ab70e93455dd086b2b69b29a0640e7433b7e3e3a815c4ed34564e8b491"),
    (28,432,"0e42eef400ee16d52f33d4c5afe933cb968a7df916565dfe896e519f91676f30"),
    (29,9934,"63aa6cdec9cfc4cc8416719068036cb76ce10af0f153d274591c74a758f828a8"),
    (30,48,"03cc65d6b08da8fd80fabad1203f604c51e50c07fe6cb7008bd7122d9f353974"),
    (31,6859,"2b86a81e83debbd3c2ef2fe15b977c3f19450eff1eceba671b6bbd6eae4ca251"),
    (32,1240,"fac9d848891e1fc1554993978fa351e78ed9ec4139988c06271a8c912fd957a6"),
    (33,14184,"a2d77fe8ad5f52ecaf0280135df60b807576ee27b1b29ddf14a9e09dcddc440f"),
    (34,129,"7d6b4317c9257f0c075d9280b204aa39336c6aef1e8a420778fe5e6f3fa7901d")]
  else [
    (32,2850,"675e465c69f2f761d2febc99d8551190e895bc141ed6088ac43c61deda481a76"),
    (33,134,"ddd7a1918c0fd429a92f6844a5d74a489ef7931ca560e1a3b53c633a31624449"),
    (34,528,"2400c2b301636b7a769bc16735815f4cad68b74a66d2ef5e5d709fc56eea95eb"),
    (35,3676,"ce0a8b6abf732154ea3b06e9ac76a2004728130d0051417de00717da5e740424"),
    (36,48,"8952ee231acfcd78b8839064ed1949c6693e30f1bf89c3c6824d808c44661209"),
    (37,2849,"4ffe27496fea9427e4fdcfb90350a7ca92973598f1e09916e0ce3173934b8740"),
    (38,12,"9adf894e43b553e21edaca00896edef0dc5bda6fae93611c1ed50c52edcac56a"),
    (39,356,"c94d1185d430e44bd859ad801ef4e080d429e11285318b175dc39e1019d858f3"),
    (40,15380,"54e8baf1d11e4f762f7dad8d1d4dffd9483df27417d8c11e719aa52e45a850f9"),
    (41,187,"b305545ed49f9491b2c45d391862a6a097fe56821a42c1267475bc67501c8b3a")]

-- Each EXIT ends a separate subprogram. Block headers record the presence
-- of the optional byte. The remaining commands are aligned short records.
def segment (pc kind n : Nat) :=
  let op := [0x11f,0x178,0x17b][kind]!
  let w := [0,2,4][kind]!
  let a := pc + 70
  let b := a + (if kind = 0 then 10 else 2 + n*(6+w)) + 8
  let c := b + 24
  let z := c + (if kind = 0 then 10 else 2 + n*(4+w)) + 8
  let head := fun x bit => if kind = 0 then [x,op,x+10,0,bit]
    else [x,op,x+6+w+2*(1-bit),1-bit]
  [[pc,382,pc+46,22001,8,3],[pc+46,275,a,22001,1,b],head a 0,[b-8,15,b,z],
   [b,275,c,22001,2,z],head c 1,[z-8,15,z,z],[z,793,z+8,32768+kind]]

def layout (air : Bool) :=
  (if air then [[0,1,8,30003,1]] else []) ++
  segment (if air then 8 else 0) 0 0 ++
  segment (if air then 146 else 138) 1 (if air then 162 else 148) ++
  segment (if air then 2536 else 2332) 2 (if air then 28 else 22)

def ordinary (name : String) := !(name.startsWith "_")

def closed (r : Row) :=
  ordinary r.loc.scene && match r.op with
  | .call l | .jump l | .test _ l => ordinary l.scene
  | _ => true

structure Message where
  msg : Nat
  key : Nat

def keyStep (gate : Nat) (c : Fin 4) (m : Message) :=
  Unlock.handleKey (if gate % 2 = 1 then .debugTail else .ordinary) c
    (if m.msg = 0x100 ∧ m.key = 0x7a then .f11 else .framed)

theorem key_exact (gate c m) :
    keyStep gate c m = if gate % 2 = 1 ∧ m.msg = 256 ∧ m.key = 122 then c+1 else c := by
  unfold keyStep
  split <;> split <;> simp_all [Unlock.handleKey] <;> split <;> simp_all

-- The two launch string matches each store one in the gate, never in the counter.
def launchGate (plain deck : Bool) : Nat := if plain || deck then 1 else 0

theorem ordinary_zero (ms : List Message) :
    ms.foldl (keyStep (launchGate false false)) 0 = 0 := by
  induction ms with
  | nil => rfl
  | cons m ms ih => simp [List.foldl,key_exact,launchGate] at *; exact ih

def exactOne (o : UInt32) := o == 1
def nonzero (o : UInt32) := o != 0

-- These are predicate values, independent of which side a Jcc takes.
-- MOV sites 0 and 1 feed music and VM comparisons, 2..5 select modes.
def consumers (a : Evidence) (o : UInt32) :=
  ((a.ones ++ a.loads.take 3).map (fun pc => (pc,exactOne o))) ++
  (a.zeros.map (fun pc => (pc,nonzero o))) ++
  ((a.loads.drop 3).take 3).zip [o == 2,o == 3,o == 4]

def ConsumerCases (a : Evidence) : Prop :=
    (consumers a 0,consumers a 1,consumers a 2,consumers a 3) =
    let trace := fun eq nz two three =>
      ((a.ones ++ a.loads.take 3).map (·,eq)) ++ (a.zeros.map (·,nz)) ++
      ((a.loads.drop 3).take 3).zip [two,three,false]
    (trace false false false false,trace true true false false,
     trace false true true false,trace false true false true)

theorem consumer_cases (a : Evidence) : ConsumerCases a := by rfl

theorem distinguish :
    [(exactOne 0, nonzero 0),(exactOne 1, nonzero 1),(exactOne 2, nonzero 2),
     (exactOne 3, nonzero 3)] = [(false,false),(true,true),(false,true),(false,true)] := by decide

-- A branch writes a uniform value. Repeated writes commute. A nonzero
-- 30022 suppresses only the first CG command and is consumed even then.
def paint (ids : List Nat) (value : Bool) (before : Bitmap) : Bitmap :=
  fun i => if i ∈ ids then value else before i

def cgBits (d : Data) (ids : List Nat) := ids.map fun id => lookup d id - 1
def musicBits (ids : List Nat) := ids.map (· - 100001)

def branch (input : Nat) : Option Bool :=
  if input = 1 then some false else if input = 2 then some true else none

inductive Menu where
  | flags | cg | music
  deriving DecidableEq

structure Result where
  cg : Bitmap
  music : Bitmap
  gate : Nat
  flags : Option Bool := none
  assign30003 : Option Nat := none

def run (air : Bool) (d : Data) (a : Evidence) (menu : Menu) (input : Nat)
    (s : DirectCollections.State) : Result :=
  let base : Result := ⟨s.cg,s.music,s.gate,none,none⟩
  match menu, branch input with
  | .flags, v => {base with flags := v, assign30003 := if air then some 1 else none}
  | .cg, some v =>
    let bits := cgBits d a.blocks[v.toNat]!
    {base with cg := paint (if s.gate = 0 then bits else bits.tail) v s.cg, gate := 0}
  | .music, some v => {base with music := paint (musicBits a.blocks[2+v.toNat]!) v s.music}
  | _, none => base

theorem flag_exit (air d a input s) :
    let out := run air d a .flags input s
    out.flags = (if input = 1 then some false else if input = 2 then some true else none) ∧
    out.assign30003 = (if air then some 1 else none) ∧
    out.cg = s.cg ∧ out.music = s.music ∧ out.gate = s.gate := by
  simp [run,branch]

theorem cancel (air d a menu input s) (h : input ≠ 1) (k : input ≠ 2) :
    (run air d a menu input s).cg = s.cg ∧ (run air d a menu input s).music = s.music ∧
    (run air d a menu input s).gate = s.gate := by
  cases menu <;> simp [run,branch,h,k]

def Effects (air : Bool) (d : Data) (a : Evidence) :=
  ∀ (v : Bool) (s : DirectCollections.State),
    let input := v.toNat + 1
    let c := run air d a .cg input s
    let m := run air d a .music input s
    c.gate = 0 ∧ c.music = s.music ∧ m.cg = s.cg ∧ m.gate = s.gate ∧
    (∀ i, c.cg i = if i < d.cg.length ∧ (s.gate = 0 ∨ i ≠ 0) then v else s.cg i) ∧
    (∀ i, m.music i = if i < d.count then v else s.music i)

theorem effects {air} {d : Data} {a : Evidence} (blocks : a.blocks = [d.cg,d.cg,d.tracks,d.tracks])
    (cg : cgBits d d.cg = List.range d.cg.length)
    (mu : musicBits d.tracks = List.range d.count) : Effects air d a := by
  intro v s
  have tail : ∀ i, i ∈ (List.range d.cg.length).tail ↔ i < d.cg.length ∧ i ≠ 0 := by
    intro i
    simp
    omega
  cases v <;> by_cases h : s.gate = 0 <;>
    simp [run,branch,blocks,Bool.toNat,paint,cg,mu,h,tail,-List.tail_range]

def Coverage (air : Bool) (d : Data) (r : Report) (a : Evidence) :=
  ∀ (v : Bool) (s : DirectCollections.State) (o : UInt32) (current : Int),
    let c := run air d a .cg (v.toNat+1) s
    let m := run air d a .music (v.toNat+1) s
    let ok := v = true ∧ (air = true ∨ s.gate = 0 ∨ s.cg 0 = true)
    (request (if air then .airGallery else .kanonGallery) (if air then 13 else 12)
      (cgRows r d.cg.length).length (bitsOf d) c.cg = true ↔ ok) ∧
    (galleryTask air (cgRows r d.cg.length) s.story o c.cg = true ↔
      (air = false ∨ s.story.read 12079 ≠ 0 ∨ o = 1) ∧ ok) ∧
    (request (if air then .airMusic else .kanonMusic) (if air then 14 else 13)
      0 (directory air) m.music = true ↔ v = true) ∧
    (musicTask (tracks r.rows current 100000 d.count) o m.music = true ↔ o = 1 ∨ v = true)

theorem coverage {air : Bool} {src : Source} {raw r a}
    (cert : Eligibility.Certified air src raw r)
    (eff : Effects air src.data a)
    (within : (bitsOf src.data).all (· < src.data.cg.length) = true)
    (first : (bitsOf src.data).contains 0 = !air)
    (other : (bitsOf src.data).any (· != 0) = true) :
    Coverage air src.data r a := by
  obtain ⟨_,_,_,_,_,_,_,_,_,_,_,_,_,pages,_,_,unique,len,_,count,_,_,_,_,_,_,bound⟩ := cert
  intro v s o current
  obtain ⟨_,_,_,_,cg,mu⟩ := eff v s
  simp only [List.all_eq_true,decide_eq_true_eq] at within
  simp only [List.any_eq_true,bne_iff_ne] at other
  have zero : 0 ∈ bitsOf src.data ↔ air = false := by
    rw [← List.contains_iff_mem,first]; simp
  have shape : ((if air then 13 else 12),(bitsOf src.data).length,
      (cgRows r src.data.cg.length).length) =
      (if air then Collection.airGallery else .kanonGallery).spec := by
    rw [len,pages]; cases air <;> rfl
  have allCG : (∀ i ∈ bitsOf src.data, (run air src.data a .cg (v.toNat+1) s).cg i = true) ↔
      v = true ∧ (air = true ∨ s.gate = 0 ∨ s.cg 0 = true) := by
    constructor
    · intro h
      obtain ⟨i,hi,ne⟩ := other
      refine ⟨by simpa [cg,within i hi,ne] using h i hi,?_⟩
      by_cases ha : air = true
      · exact .inl ha
      by_cases hg : s.gate = 0
      · exact .inr (.inl hg)
      exact .inr (.inr (by simpa [cg,hg] using h 0 (zero.mpr (by simpa using ha))))
    · rintro ⟨hv,h⟩ i hi
      rw [cg]
      split
      · exact hv
      · rename_i no
        have hh := within i hi
        by_cases e : i = 0
        · subst i
          simp [zero.mp hi] at h
          simp [hh] at no
          exact h.resolve_left no
        · exact False.elim (no ⟨hh,.inr e⟩)
  have shapeM : ((if air then 14 else 13),(directory air).length,0) =
      (if air then Collection.airMusic else .kanonMusic).spec := by cases air <;> decide
  have uniqueM : (directory air).Nodup := by cases air <;> decide
  have allM : ∀ i ∈ directory air, (run air src.data a .music (v.toNat+1) s).music i = v := by
    intro i hi
    rw [mu,if_pos (by simpa [directory,count] using hi)]
  have start : 0 ∈ directory air := by cases air <;> decide
  simp only [bound.1,bound.2,request_iff,shape,shapeM,unique,uniqueM,true_and,allCG]
  refine ⟨⟨fun h => (allM 0 start).symm.trans (h 0 start),
    fun hv i hi => (allM i hi).trans hv⟩,or_congr_right ?_⟩
  exact ⟨fun h => by simpa [allM 0 start] using h 0 start,
    fun hv i hi => by rw [allM i hi,hv]; simp⟩


abbrev Counts (air : Bool) (a : Evidence) :=
  let shorts := a.blocks.map (fun xs => xs.length - 1)
  shorts = (if air then [161,161,27,27] else [147,147,21,21]) ∧
  (shorts.take 2).sum = (if air then 322 else 294) ∧
  (shorts.drop 2).sum = (if air then 54 else 42)

def Certified (air : Bool) (rows : Array Row) (p : Compiled) (g : Graph)
    (d : Data) (r : Report) (raw : String) (a : Evidence) : Prop :=
  raw.replace "\r\n" "\n" = Admission.render a ∧
  a.guards = guardsPin air ∧ a.tails = tailsPin air ∧
  a.key = keyPin air ∧
  a.counter = counterPin air ∧
  a.gate = gatePin air ∧
  a.zeroFill = zeroFillPin air ∧
  a.slot = slotPin air ∧
  a.launch = launchPin air ∧
  a.stores = storesPin air ∧
  a.ones = onesPin air ∧
  a.zeros = zerosPin air ∧
  a.loads = loadsPin air ∧
  a.refs = refsPin air ∧
  a.handlers = handlersPin air ∧
  a.aux = auxPin air ∧
  a.flow = layout air ∧ Counts air a ∧
  a.blocks = [d.cg,d.cg,d.tracks,d.tracks] ∧
  cgBits d d.cg = List.range d.cg.length ∧ musicBits d.tracks = List.range d.count ∧
  Admission.Bound air p g ∧ p.scenes.size = (if air then 26 else 32) ∧
  (∀ name ∈ p.scenes.toList, ordinary name = true) ∧
  (∀ root ∈ g.roots.toList, ordinary root.scene = true) ∧
  (∀ row ∈ rows.toList, closed row = true) ∧
  (∀ gate c m, keyStep gate c m =
    if gate % 2 = 1 ∧ m.msg = 256 ∧ m.key = 122 then c+1 else c) ∧
  (∀ ms : List Message, ms.foldl (keyStep (launchGate false false)) 0 = 0) ∧
  ([(exactOne 0,nonzero 0),(exactOne 1,nonzero 1),(exactOne 2,nonzero 2),
    (exactOne 3,nonzero 3)] = [(false,false),(true,true),(false,true),(false,true)]) ∧
  (∀ input s, let out := run air d a .flags input s
    out.flags = (if input = 1 then some false else if input = 2 then some true else none) ∧
    out.assign30003 = (if air then some 1 else none) ∧
    out.cg = s.cg ∧ out.music = s.music ∧ out.gate = s.gate) ∧
  (∀ menu input s, input ≠ 1 → input ≠ 2 →
    (run air d a menu input s).cg = s.cg ∧ (run air d a menu input s).music = s.music ∧
    (run air d a menu input s).gate = s.gate) ∧
  ConsumerCases a ∧ Effects air d a ∧ Coverage air d r a

def verify (air : Bool) (rows : Array Row) (p : Compiled) (g : Graph)
    (src : Source) {eligibility : String}
    (report : {r // Eligibility.Certified air src eligibility r}) (raw : String) :
    Except String {a // Certified air rows p g src.data report.val raw a} := do
  let a : Evidence ← Json.parse raw >>= fromJson?
  let d := src.data
  if canon : raw.replace "\r\n" "\n" = Admission.render a then
  if native : a.guards = guardsPin air ∧ a.tails = tailsPin air ∧
      a.key = keyPin air ∧
      a.counter = counterPin air ∧
      a.gate = gatePin air ∧
      a.zeroFill = zeroFillPin air ∧
      a.slot = slotPin air ∧
      a.launch = launchPin air ∧
      a.stores = storesPin air ∧
      a.ones = onesPin air ∧
      a.zeros = zerosPin air ∧
      a.loads = loadsPin air ∧
      a.refs = refsPin air ∧
      a.handlers = handlersPin air ∧
      a.aux = auxPin air then
  if flow : a.flow = layout air then
  if n : Counts air a then
  if b : a.blocks = [d.cg,d.cg,d.tracks,d.tracks] ∧
      cgBits d d.cg = List.range d.cg.length ∧ musicBits d.tracks = List.range d.count then
  if title : Admission.bound air p g = true then
  if story : p.scenes.size = (if air then 26 else 32) ∧
      p.scenes.toList.all ordinary = true ∧
      g.roots.toList.all (fun root => ordinary root.scene) = true ∧ rows.toList.all closed = true then
  if grid : (bitsOf d).all (· < d.cg.length) = true ∧
      (bitsOf d).contains 0 = (!air) ∧ (bitsOf d).any (· != 0) = true then
    have eff := effects (air := air) b.1 b.2.1 b.2.2
    return ⟨a,by
      obtain ⟨guards,tails,key,counter,gate,fill,slot,launch,stores,ones,zeros,loads,refs,handlers,aux⟩ := native
      exact ⟨canon,guards,tails,key,counter,gate,fill,slot,launch,stores,ones,zeros,loads,refs,handlers,aux,
      flow,n,b.1,b.2.1,b.2.2,Admission.bindings title,story.1,
      List.all_eq_true.mp story.2.1,List.all_eq_true.mp story.2.2.1,
      List.all_eq_true.mp story.2.2.2,key_exact,ordinary_zero,distinguish,flag_exit air d a,
      cancel air d a,consumer_cases a,
      eff,coverage report.property eff grid.1 grid.2.1 grid.2.2⟩⟩
  else throw "Unexpected gallery coverage"
  else throw "Auxiliary story entry or transfer"
  else throw "Invalid title binding"
  else throw "Wrong collection commands or lookup"
  else throw "Wrong short command counts"
  else throw "Unexpected auxiliary control flow"
  else throw "Wrong native debug inventory"
  else throw "Noncanonical debug evidence"

end KeyGuides.DebugAccess
