import KeyGuides.DirectCollections
import KeyGuides.Admission

namespace KeyGuides.Eligibility
open Lean Gallery DirectCollections Reduction

/-- No guard before IDIV. None represents a zero divisor, not a zero score.
The checked tables bound the numerator by 14100. -/
def percentage (total missing : Nat) : Option Nat :=
  if total = 0 then none else some (100 * (total - missing) / total)

theorem percentage_exact {n m : Nat} (pos : 0 < n) :
    percentage n m = some 100 ↔ m = 0 := by
  simp only [percentage,if_neg (Nat.ne_of_gt pos),Option.some.injEq]
  constructor
  · intro h
    apply Classical.byContradiction
    intro hm
    have lt := (Nat.div_lt_iff_lt_mul pos).2
      (show 100 * (n-m) < 100 * n by omega)
    omega
  · rintro rfl
    simp [Nat.mul_div_cancel _ pos]

abbrev Rows := List (Option Nat)

def missingRows (rows : Rows) (bits : Bitmap) :=
  (rows.filter fun r => !(r.any bits)).length

def full (rows : Rows) (bits : Bitmap) :=
  percentage rows.length (missingRows rows bits) == some 100

theorem full_exact {rows : Rows} (pos : 0 < rows.length) (bits : Bitmap) :
    full rows bits = true ↔ ∀ r ∈ rows, r.any bits = true := by
  rw [full,beq_iff_eq,percentage_exact pos]
  simp [missingRows,List.filter_eq_nil_iff]

theorem fixed_exact {rows : List Nat} {kind : Collection} {key pages : Nat}
    (shape : (key,rows.length,pages) = kind.spec) (unique : rows.Nodup)
    (pos : 0 < rows.length) (bits : Bitmap) :
    full (rows.map some) bits = request kind key pages rows bits := by
  apply Bool.eq_iff_iff.mpr
  rw [request_iff,full_exact (by simpa using pos)]
  simp [shape,unique]

structure Report where
  pages : List (List Int)
  groups : List (List Nat)
  flags : List (List Int)
  counts : List Nat
  rows : List Int
  total : Nat
  cg : List Nat
  gate : List Nat
  music : List Int
  checks : List (List Nat)
  deriving FromJson, ToJson

def counts (air : Bool) : List Nat :=
  if air then [38,32,25,28] else [30,31,21,24,35]

def nativeRows (air : Bool) : List Int :=
  0 :: (if air then List.range' 100001 19 ++ [100028,100020,100021,100022,100023,100025,100026,100027]
        else List.range' 100001 22).map Int.ofNat

def cgSites (air : Bool) : List Nat :=
  if air then [0x6D50A,0x1F270,0x1F55C,0x1F0F0,2,0xCE5A0,0x501A80,0x10CF2FC,0x15E8E0]
  else [0x6ABAA,0x1EFE0,0x6B338,0x1EE80,2,0xCC5B0,0x4FEDD0,0x106D89C,0x15B020]

def gateSites (air : Bool) : List Nat :=
  if air then [0x6DA99,3,12079,0x57D584,1,4,0x6E9A5,4]
  else [0x6B138,0xBC9270,0xBC9274,0xBC9274]

def musicSites (air : Bool) : List Int :=
  if air then [0x1C761,0xFC0,0x1C0D91,1,144,0x828B0,0x84780,0x57D584,1,-1,
    0xFA2124,0x15827C0,0x501A7C,0x10CF3F6,0x15E8E0]
  else [0x1C2DB,0xB80,0x1BA643,1,128,0x7FE90,0x81CA0,0x57A9C4,1,-1,
    0xF52284,0x14C97D8,0x4FEDCC,0x106D996,0x15B020]

def sites (air : Bool) : List (List Nat) :=
  let pair := fun site key total missing =>
    [site,key,if air then 0x2D4010 else 0x2CE7D0,if air then 0x2A0 else 0x298,
     if air then 0x2A8 else 0x2A0,total,missing,0xffffffff,0xffffffff,0xffffffff,100,0xf9,100]
  if air then [pair 0x6E9FA 13 0x76A50 0x76AE0,pair 0x83E3A 14 0x84720 0x84730]
  else [pair 0x6C1BC 12 0x741A0 0x74250,pair 0x81282 13 0x81C40 0x81C50]

def expanded (r : Report) := r.pages.map (expandSlots r.groups)

def cgRows (r : Report) (limit : Nat) :=
  r.flags.map fun page => page.map fun f => index (f+1).toNat limit

def active (air : Bool) (s : Store) (o : UInt32) :=
  if air then Unlock.airGalleryPages s o else 5

def galleryTask (air : Bool) (pages : List Rows) (s : Store) (o : UInt32) (bits : Bitmap) :=
  let n := active air s o
  (!air || n == 4) && full (pages.take n).flatten bits

def tracks (rows : List Int) (current base : Int) (limit : Nat) : Rows :=
  (rows.tail.filter (· != 0)).map fun id =>
    index ((if id = -1 then current else id) - base).toNat limit

def musicTask (rows : Rows) (o : UInt32) (bits : Bitmap) :=
  percentage rows.length (if o = 1 then 0 else missingRows rows bits) == some 100

theorem music_exact {rows : Rows} (pos : 0 < rows.length) (o : UInt32) (bits : Bitmap) :
    musicTask rows o bits = true ↔ o = 1 ∨ full rows bits = true := by
  by_cases h : o = 1 <;> simp [musicTask,full,h,percentage_exact pos]

theorem gallery_exact {air : Bool} {pages : List Rows} {ids : List Nat}
    (size : pages.length = if air then 4 else 5)
    (eq : pages.flatten = ids.map some)
    (len : ids.length = if air then 123 else 141) (unique : ids.Nodup)
    (s : Store) (o : UInt32) (bits : Bitmap) :
    galleryTask air pages s o bits = true ↔
      (air = false ∨ s.read 12079 ≠ 0 ∨ o = 1) ∧
      request (if air then .airGallery else .kanonGallery) (if air then 13 else 12)
        pages.length ids bits = true := by
  cases air
  · simp only [Bool.false_eq_true,↓reduceIte] at size len
    have h := fixed_exact (kind := .kanonGallery) (key := 12) (pages := 5)
      (by simp [Collection.spec,len]) unique (by omega) bits
    have take : pages.take 5 = pages := by rw [← size,List.take_length]
    simp [galleryTask,active,take,eq,size,h]
  · simp only [↓reduceIte] at size len
    have h := fixed_exact (kind := .airGallery) (key := 13) (pages := 4)
      (by simp [Collection.spec,len]) unique (by omega) bits
    have take : pages.take 4 = pages := by rw [← size,List.take_length]
    simp only [galleryTask,active,↓reduceIte,Bool.not_true,Bool.false_or,Bool.and_eq_true,
      beq_iff_eq,Bool.true_eq_false,false_or,← Unlock.air_gallery_four_iff,size,← h]
    exact and_congr_right fun e => by rw [e,take,eq]


def ActiveTotal (air : Bool) (pages : List Rows) :=
  ∀ s o, (pages.take (active air s o)).flatten.length =
    if air then (if s.read 12079 ≠ 0 ∨ o = 1 then 123 else 95) else 141

theorem active_total {air : Bool} {pages : List Rows}
    (size : pages.length = if air then 4 else 5)
    (locked : air = true → (pages.take 3).flatten.length = 95)
    (total : pages.flatten.length = if air then 123 else 141) :
    ActiveTotal air pages := by
  intro s o
  have allPages := List.take_length (l := pages)
  rw [size] at allPages
  cases air
  · simp only [Bool.false_eq_true,↓reduceIte] at allPages total
    simp only [active,Bool.false_eq_true,↓reduceIte,allPages,total]
  · by_cases h : s.read 12079 ≠ 0 ∨ o = 1
    · have e := (Unlock.air_gallery_four_iff s o).mpr h
      simp only [↓reduceIte] at allPages total
      simp [active,h,e,allPages,total]
    · obtain ⟨hs,ho⟩ := not_or.mp h
      have e : active true s o = 3 := by simp [active,Unlock.airGalleryPages,Classical.byContradiction hs,ho]
      rw [e,locked rfl,if_pos rfl,if_neg h]

def directory (air : Bool) := List.range (if air then 28 else 22)
def selected (air : Bool) := (nativeRows air).tail.map fun id => (id-100001).toNat

theorem build_tracks (air : Bool) (current : Int) :
    tracks (nativeRows air) current 100000 (if air then 28 else 22) =
      (selected air).map some := by
  cases air <;> rfl

/-- The directory predicate agrees after masking the omitted AIR bit.
Override skips the music loop even when a row has an invalid index. -/
theorem music_bridge (air : Bool) (current : Int) (o : UInt32) (bits : Bitmap) :
    musicTask (tracks (nativeRows air) current 100000 (if air then 28 else 22)) o bits = true ↔
      o = 1 ∨ request (if air then .airMusic else .kanonMusic) (if air then 14 else 13)
        0 (directory air) (fun i => (air && i == 23) || bits i) = true := by
  have pos : 0 < ((selected air).map some).length := by cases air <;> decide
  have shape : ((if air then 14 else 13),(directory air).length,0) =
      (if air then Collection.airMusic else .kanonMusic).spec := by cases air <;> decide
  have unique : (directory air).Nodup := by cases air <;> decide
  have sub : ∀ i ∈ selected air, i ∈ directory air ∧ (air && i == 23) = false := by
    cases air <;> decide
  have cover : ∀ i ∈ directory air, (air && i == 23) = true ∨ i ∈ selected air := by
    cases air <;> decide
  rw [build_tracks,music_exact pos,full_exact pos,request_iff]
  simp only [shape,unique,true_and,List.mem_map,forall_exists_index,and_imp,
    forall_apply_eq_imp_iff₂,Option.any_some,Bool.or_eq_true]
  apply or_congr_right
  constructor
  · intro h i hi
    exact (cover i hi).imp_right (h i)
  · intro h i hi
    obtain ⟨mem,off⟩ := sub i hi
    simpa [off] using h i mem

theorem omitted_track :
    musicTask (tracks (nativeRows true) 0 100000 28) 0 (· != 23) = true ∧
    request .airMusic 14 0 (directory true) (· != 23) = false := by decide

def render (r : Report) := (toJson r).compress ++ "\n"

structure Source where
  data : Data
  table : Table
  packs : List Pack
  system : List (List Nat)
  music : List (List Nat)

def readSource (e : Json) : Except String Source := do
  let raw ← e.getObjVal? "raw"
  let system ← raw.getObjVal? "system"
  return ⟨← DirectCollections.read e,← fromJson? (← raw.getObjVal? "table"),
    ← fromJson? (← raw.getObjVal? "images"),← fromJson? (← system.getObjVal? "cg"),
    ← fromJson? (← system.getObjVal? "music")⟩

def bitsOf (d : Data) := indices d.cg d.grid

def Bound (air : Bool) (r : Report) (d : Data) :=
  (∀ s o bits, galleryTask air (cgRows r d.cg.length) s o bits = true ↔
    (air = false ∨ s.read 12079 ≠ 0 ∨ o = 1) ∧
    request (if air then .airGallery else .kanonGallery) (if air then 13 else 12)
      (cgRows r d.cg.length).length (bitsOf d) bits = true) ∧
  (∀ current o bits, musicTask (tracks r.rows current 100000 d.count) o bits = true ↔
    o = 1 ∨ request (if air then .airMusic else .kanonMusic) (if air then 14 else 13)
      0 (directory air) (fun i => (air && i == 23) || bits i) = true)

def Certified (air : Bool) (src : Source) (raw : String) (r : Report) :=
  let d := src.data
  let pages := cgRows r d.cg.length
  raw.replace "\r\n" "\n" = render r ∧
  r.cg = cgSites air ∧ r.gate = gateSites air ∧ r.music = musicSites air ∧ r.checks = sites air ∧
  r.pages = src.table.pages ∧ r.groups = src.table.groups ∧
  (expand src.table src.packs src.system).toOption = some d.grid ∧
  (expanded r).flatten = d.grid ∧
  r.flags = (expanded r).map (fun page => page.map fun id => (lookup d id : Int)-1) ∧
  d.cg.length = (if air then 162 else 148) ∧
  r.counts = counts air ∧ pages.map List.length = r.counts ∧
  pages.length = (if air then 4 else 5) ∧
  (air = true → (pages.take 3).flatten.length = 95) ∧
  pages.flatten = (bitsOf d).map some ∧ (bitsOf d).Nodup ∧
  (bitsOf d).length = (if air then 123 else 141) ∧
  d.base = 100001 ∧ d.count = (if air then 28 else 22) ∧
  src.music = [List.range' d.base d.count,List.range' d.base d.count] ∧
  r.rows = nativeRows air ∧ r.total = (if air then 27 else 22) ∧
  (∀ current, (tracks r.rows current 100000 d.count).length = r.total) ∧
  (∀ n m : Nat, 0 < n → (percentage n m = some 100 ↔ m = 0)) ∧
  ActiveTotal air pages ∧ Bound air r d

def verify (air : Bool) (src : Source) (raw : String) :
    Except String (PLift (∃ r, Certified air src raw r)) := do
  let r : Report ← Json.parse raw >>= fromJson?
  let d := src.data
  let pages := cgRows r d.cg.length
  if a : raw.replace "\r\n" "\n" = render r then
  if b : r.cg = cgSites air ∧ r.gate = gateSites air ∧ r.music = musicSites air ∧ r.checks = sites air then
  if c : r.pages = src.table.pages ∧ r.groups = src.table.groups ∧
      (expand src.table src.packs src.system).toOption = some d.grid ∧ (expanded r).flatten = d.grid then
  if f : r.flags = (expanded r).map (fun page => page.map fun id => (lookup d id : Int)-1) ∧
      d.cg.length = (if air then 162 else 148) then
  if g : r.counts = counts air ∧ pages.map List.length = r.counts ∧
      pages.length = (if air then 4 else 5) ∧
      (air = true → (pages.take 3).flatten.length = 95) then
  if h : pages.flatten = (bitsOf d).map some ∧ (bitsOf d).Nodup ∧
      (bitsOf d).length = (if air then 123 else 141) then
  if j : d.base = 100001 ∧ d.count = (if air then 28 else 22) ∧
      src.music = [List.range' d.base d.count,List.range' d.base d.count] then
  if k : r.rows = nativeRows air ∧ r.total = (if air then 27 else 22) then
    return ⟨r,a,b.1,b.2.1,b.2.2.1,b.2.2.2,c.1,c.2.1,c.2.2.1,c.2.2.2,f.1,f.2,
      g.1,g.2.1,g.2.2.1,g.2.2.2,h.1,h.2.1,h.2.2,j.1,j.2.1,j.2.2,k.1,k.2,
      fun current => by
        rw [k.1,j.2.1,k.2,build_tracks]
        cases air <;> decide,
      fun _ _ => percentage_exact,
      active_total g.2.2.1 g.2.2.2 (by rw [h.1,List.length_map,h.2.2]),
      gallery_exact g.2.2.1 h.1 h.2.2 h.2.1,
      fun current o bits => by
        rw [k.1,j.2.1]
        exact music_bridge air current o bits⟩
  else throw "Wrong native music rows or total"
  else throw "Wrong music system order"
  else throw "Invalid CG bitmap projection"
  else throw "Wrong gallery page totals"
  else throw "Wrong gallery flag mapping"
  else throw "Wrong gallery expansion"
  else throw "Wrong collection task sites"
  else throw "Noncanonical collection evidence"

end KeyGuides.Eligibility
