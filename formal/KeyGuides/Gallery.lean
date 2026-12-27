import KeyGuides.Replay

namespace KeyGuides.Gallery
open Lean

structure Pack where
  base : Nat
  count : Nat
  sha256 : String
  deriving FromJson

structure Reverse where
  base : Nat
  indices : List Int
  deriving FromJson

structure Table where
  header : List Nat
  pages : List (List Int)
  groups : List (List Nat)
  reverse : List Reverse
  size : Nat
  sha256 : String
  deriving FromJson

structure Command where
  scene : String
  pc : Nat
  after : Nat
  opcode : Nat
  resource : Nat
  sha256 : String
  deriving FromJson

def image (c : Command) := c.opcode == 0x37 || c.opcode == 0x137

def covers (c : Command) (span : Loc × Nat) :=
  span.1.scene == c.scene && span.1.pc ≤ c.pc && c.after ≤ span.2 && c.pc < c.after

/-- A witnessed command lies entirely in a skipped interval of a reachable
source state, before the next retained row. No rendering effect is assumed. -/
theorem reachable_fetch {rows origin p} (ok : SourceSim.check rows p = true)
    (run : Replay.RawRun rows origin) (f : Replay.Fetch rows)
    (atPC : run.now.cursor = some f.start) (c : Command)
    (hit : covers c (f.start,f.row.loc.pc) = true) :
    let lower := SourceSim.lower (address rows p.scenes)
    Reachable p.program (lower origin) (lower run.now) ∧
    ∃ l r, run.now.cursor = some l ∧ SourceSim.fetch rows l = some r ∧
      l.scene = c.scene ∧ l.pc ≤ c.pc ∧ c.pc < r.loc.pc := by
  simp [covers] at hit
  exact ⟨run.reached.lower ok,_,_,atPC,f.correct,hit.1.1.1,hit.1.1.2,
    Nat.lt_of_lt_of_le hit.2 hit.1.2⟩

def expand (t : Table) (packs : List Pack) (system : List (List Nat)) :
    Except String (List Nat) := do
  let n := t.pages.length
  let slots := t.pages.flatten
  let refs := slots.filterMap fun k => if k < 0 then some k.natAbs else none
  unless t.header == [0,0,0,n,n] && refs.mergeSort == List.range' 1 t.groups.length &&
      t.groups.all (·.length ≥ 2) && packs.length == 9 && packs.length == t.reverse.length do
    throw "Invalid page or group layout"
  -- Header, per-page counts and zero padding, grouped IDs, then pack segments.
  let mut bytes := 10 + 2*n + 4*slots.length + 2 + 2*(t.groups.length + t.groups.flatten.length)
  let mut indexed : Array (Nat × Nat) := #[]
  for r in t.reverse, pack in packs do
    unless r.base == pack.base && r.indices.length == pack.count do throw "Wrong reverse segment"
    bytes := bytes + 6 + 2*pack.count
    for v in r.indices, i in [:pack.count] do
      if v < -1 then throw "Invalid reverse index"
      if v ≥ 0 then indexed := indexed.push (v.toNat,pack.base+i)
  let ordered := indexed.qsort (fun a b => a.1 < b.1)
  let ids := (ordered.map Prod.snd).toList
  unless bytes == t.size && ordered.map Prod.fst == Array.range indexed.size &&
      decide ids.Nodup && system == [ids,ids] do throw "Invalid reverse inventory or size"
  let grid := slots.flatMap fun k => if k < 0 then t.groups[k.natAbs-1]?.getD [] else [k.toNat]
  unless decide grid.Nodup && grid.all ids.contains do throw "Unindexed or duplicate gallery ID"
  return grid

def story (tracks : List Nat) (c : Command) :=
  !c.scene.startsWith "_" &&
    (image c || ((c.opcode == 0x16b || c.opcode == 0x17b) && tracks.contains c.resource))

def witnessed (cmds : List Command) (spans : List (Loc × Nat)) :=
  (cmds.filter fun c => spans.any (covers c)).map Command.resource

theorem witnessed_iff {cmds spans id} :
    id ∈ witnessed cmds spans ↔
    ∃ c ∈ cmds, c.resource = id ∧ ∃ span ∈ spans, covers c span = true := by
  simp [witnessed,and_assoc,and_left_comm,and_comm]

def missing (ids : List Nat) (cmds : List Command) (spans : List (Loc × Nat)) :
    Except String (List Nat) := do
  let direct := cmds.map Command.resource
  let reached := witnessed cmds spans
  let gaps := ids.filter (!direct.contains ·)
  unless ids.all (fun k => gaps.contains k || reached.contains k) do
    throw s!"Unwitnessed script references {ids.filter fun k => direct.contains k && !reached.contains k}"
  return gaps.mergeSort

def check (air : Bool) (vm persistence evidence : Json) (seen : Replay.Seen) :
    Except String (Json × List Command) := do
  let raw ← evidence.getObjVal? "raw"
  let system ← raw.getObjVal? "system"
  unless raw.getObjValD "build" == vm.getObjValD "build" &&
      raw.getObjValD "sha256" == vm.getObjValD "sha256" &&
      raw.getObjValD "param" == (← persistence.getObjVal? "param").getObjValD "sha256" &&
      system.getObjValD "scene" == .str "_varset_システムフラグ" do throw "Wrong gallery archive"
  let table : Table ← fromJson? (← raw.getObjVal? "table")
  let cg : List (List Nat) ← fromJson? (← system.getObjVal? "cg")
  let grid ← expand table (← fromJson? (← raw.getObjVal? "images")) cg
  let music : Pack ← fromJson? (← raw.getObjVal? "music")
  let tracks := List.range' music.base music.count
  let slots := table.pages.flatten.length
  unless (slots,grid.length,cg.head?.getD [] |>.length,music.count) ==
      (if air then (72,123,162,28) else (80,141,148,22)) &&
      evidence.getObjValD "grid" == toJson grid && music.base == 100001 &&
      system.getObjValD "music" == toJson [tracks,tracks] do throw "Gallery inventory mismatch"
  let cmds : List Command ← fromJson? (← raw.getObjVal? "commands")
  unless cmds.all (story tracks) do
    throw "Invalid story command"
  let spans := seen.spans.toList
  let absent ← missing grid (cmds.filter image) spans
  let silent ← missing tracks (cmds.filter (!image ·)) spans
  unless evidence.getObjValD "missingCG" == toJson absent &&
      evidence.getObjValD "missingMusic" == toJson silent &&
      absent == (if air then [1142,1162] else []) &&
      silent == (if air then [100025,100026] else [100021]) do throw "Unsupported direct load"
  let summary := Json.mkObj [("slots",toJson slots),("images",toJson grid.length),
    ("loaded",toJson (grid.length - absent.length)),("tracks",toJson music.count),
    ("referenced",toJson (music.count - silent.length))]
  return (summary,cmds)

end KeyGuides.Gallery
