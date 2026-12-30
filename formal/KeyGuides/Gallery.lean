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

def interval (scene : String) (pc after : Nat) (span : Loc × Nat) :=
  span.1.scene == scene && span.1.pc ≤ pc && after ≤ span.2 && pc < after

def covers (c : Command) := interval c.scene c.pc c.after

structure TaskCall where
  scene : String
  pc : Nat
  after : Nat
  opcode : Nat
  key : Nat
  task : String
  args : List Int
  sha256 : String
  deriving DecidableEq, FromJson, ToJson

/-- External archive extraction and task registration are assumed. The
digest identifies the record, including controls that do not start tasks. -/
def taskInventory (air : Bool) : String × List TaskCall :=
  if air then ("10823e7b10ebb07829f167ac331a19538ef2cd505d14701becdb61705251fc5f", [
    ⟨"seen241",399520,399532,0x37c,4,"task::EndRoll900",[2],
      "a533173577bae81646f8c5fb4834d1a2ef7e345ef0901b71222dc2113bd9f207"⟩,
    ⟨"seen420",355608,355620,0x37c,3,"task::EndRoll995",[1],
      "33aba6e1c702208bb1d7ab533d1c268afb47a0ae0df3721e2343b51ea695e891"⟩,
    ⟨"seen444",21896,21906,0x17c,7,"task::EventScroll",[1],
      "b1ff35c727549bfa2ee7f6d59fddbbae699c158995c4ce34f0fbc8db94f08833"⟩,
    ⟨"seen444",22476,22486,0x17c,7,"task::EventScroll",[2],
      "d22e264b8009c9f69e10230f53580b350137ab6da34e30ff3f5a26419226e7cb"⟩,
    ⟨"seen444",22686,22696,0x17c,7,"task::EventScroll",[0],
      "139488ad4b8011a8ebc5946d080b573616b904323f1f71dce8434397abbb81ab"⟩,
    ⟨"seen501",483276,483288,0x37c,4,"task::EndRoll900",[0],
      "be2df0f0a602aaa7bf58e2f12409daf5e4fa3aea7cbcfbae69592685be931d54"⟩,
    ⟨"seen610",295798,295810,0x37c,4,"task::EndRoll900",[1],
      "e4591990dcc5f284e89c6419d65c5ee0a1597efc5a620942cb9893c7824a40ca"⟩])
  else ("aea74b16f0970c31fca1dbecacb1a5bf698689345342e31acf998d9c3b6f432d", [
    ⟨"seen236",345996,346008,0x37c,12,"task::Kanon_EndRoll",[0],
      "6400aa9e9e0c0076a4093ea4f662397f7cb60299bd314fbbb62b187de601f193"⟩,
    ⟨"seen248",235700,235712,0x37c,12,"task::Kanon_EndRoll",[0],
      "c15b04289a5c0cddd7b4ecc4a65a88fe962621de0ccbd585538571b1e033b53c"⟩,
    ⟨"seen288",385852,385866,0x37c,12,"task::Kanon_EndRoll",[1,4000],
      "7a2cc8b7761269ebd850b2a28075b2e446ea5cbb7754a701540bc5b5b95346a0"⟩,
    ⟨"seen401",340380,340394,0x37c,12,"task::Kanon_EndRoll",[1,4000],
      "7ed65f410d8d66eb60e1fc29a8790c606cffcafeecd2c7f4a47cbd4a48835796"⟩,
    ⟨"seen412",300560,300574,0x37c,12,"task::Kanon_EndRoll",[1,4000],
      "de25daf9672d6e03ea7cc8c551b8fd373008329a1620a78e262c4b3d292f8442"⟩,
    ⟨"seen424",100796,100810,0x37c,12,"task::Kanon_EndRoll",[1,4000],
      "d962de68f4b3bc7ce9cb30a0298811c5317f5569dd54c3606b8dbbca5743e461"⟩])

def TaskCall.covers (c : TaskCall) := interval c.scene c.pc c.after

def witnessedTasks (calls : List TaskCall) (spans : List (Loc × Nat)) :=
  calls.filter fun c => spans.any c.covers

theorem witnessedTasks_iff {calls spans c} :
    c ∈ witnessedTasks calls spans ↔ c ∈ calls ∧ ∃ span ∈ spans, c.covers span = true := by
  simp [witnessedTasks]

/-- A covered record need not dispatch, finish or set a collection bit. -/
theorem task_reachable_fetch {rows origin p} (ok : SourceSim.check rows p = true)
    (run : Replay.RawRun rows origin) (f : Replay.Fetch rows)
    (atPC : run.now.cursor = some f.start) (c : TaskCall)
    (hit : c.covers (f.start,f.row.loc.pc) = true) :
    let lower := SourceSim.lower (address rows p.scenes)
    Reachable p.program (lower origin) (lower run.now) ∧
    ∃ l r, run.now.cursor = some l ∧ SourceSim.fetch rows l = some r ∧
      l.scene = c.scene ∧ l.pc ≤ c.pc ∧ c.pc < c.after ∧ c.after ≤ r.loc.pc := by
  simp [TaskCall.covers,interval] at hit
  exact ⟨run.reached.lower ok,_,_,atPC,f.correct,hit.1.1.1,hit.1.1.2,hit.2,hit.1.2⟩

/-- Map expanded IDs to zero-based bitmap positions in the validated system order. -/
def indices (system expanded : List Nat) := expanded.map system.indexOf

def effectiveId (aliasWord : UInt16) : UInt16 :=
  if aliasWord = 0 then 1142 else aliasWord

/-- One sampled attempt at the indicated bit, with a one-based lookup. -/
def setsBit (value limit bit : Nat) := value == bit + 1 && bit < limit

/-- Result for bit 141 and the post-call word at 30022. A skipped call
does not touch the word. Neither input is assumed to remain zero. -/
def cg995 (called : Bool) (gate aliasWord : UInt16) (type2 : UInt16 → Nat)
    (limit : Nat) : Bool × UInt16 :=
  if called then (gate == 0 && setsBit (type2 (effectiveId aliasWord)) limit 141, 0)
  else (false,gate)

theorem cg995_spec (called gate aliasWord type2 limit) :
    let result := cg995 called gate aliasWord type2 limit
    (result.1 = true ↔ called = true ∧ gate = 0 ∧
      type2 (effectiveId aliasWord) = 142 ∧ 141 < limit) ∧
    result.2 = (if called then 0 else gate) := by
  cases called <;> simp [cg995,setsBit,and_assoc]

/-- Local attempts after the initial wait or at actual dispatch. Music
uses the pinned base 100000. Repeated attempts sample limits separately. -/
inductive Attempt where
  | roll900 (state : Int)
  | roll995Initial
  | roll995Dispatch (state : Int)
  | eventScroll (type2 : UInt16 → Nat)
  | kanonEndRoll (state : Int)

def writesTarget (limit : Nat) : Attempt → Bool
  | .roll900 s => 0 ≤ s && setsBit (100025 - 100000) limit 24
  | .roll995Initial => setsBit (100026 - 100000) limit 25
  | .roll995Dispatch s => s == 102 && setsBit (100026 - 100000) limit 25
  | .eventScroll type2 => setsBit (type2 1162) limit 161
  | .kanonEndRoll s => (s == 100 || s == 102) && setsBit (100021 - 100000) limit 20

theorem writesTarget_iff (limit : Nat) (a : Attempt) :
    writesTarget limit a = true ↔
      match a with
      | .roll900 s => 0 ≤ s ∧ 24 < limit
      | .roll995Initial => 25 < limit
      | .roll995Dispatch s => s = 102 ∧ 25 < limit
      | .eventScroll type2 => type2 1162 = 162 ∧ 161 < limit
      | .kanonEndRoll s => (s = 100 ∨ s = 102) ∧ 20 < limit := by
  cases a <;> simp [writesTarget,setsBit]

/-- Necessary state guards for cancellation via +8 only. Other vetoes
and scheduler progress are outside this local model. -/
def callback995 (s : Int) := 1 ≤ s && s ≤ 50
def callbackKanon (s : Int) := (0 ≤ s && s ≤ 50) || s == 101

theorem callback995_excluded {s : Int} (lo : 100 ≤ s) (hi : s ≤ 102) :
    callback995 s = false := by
  simp [callback995,show ¬ s ≤ 50 by omega]

theorem callbackKanon_excluded {s : Int} (dispatch : s = 100 ∨ s = 102) :
    callbackKanon s = false := by
  rcases dispatch with rfl | rfl <;> decide

def callback900 (s : Int) := decide (1 ≤ s)

theorem callback900_excluded {s : Int} (initial : s ≤ 0) : callback900 s = false := by
  simp [callback900,show ¬ 1 ≤ s by omega]

/-- Sample local dispatch states against the validated system order.
Only argument 1 starts EventScroll. Updates and cleanup give no write
witness. No scheduler progress or success of a native lookup follows. -/
def taskStates (air : Bool) (calls : List TaskCall) (cg tracks : List Nat) : Bool :=
  let type2 := fun id : UInt16 =>
    let i := cg.indexOf id.toNat
    if i < cg.length then i+1 else 0
  let music := writesTarget tracks.length
  let starts := fun name => calls.any fun c => c.task == name &&
    (name != "task::EventScroll" || c.args == [1])
  if air then
    starts "task::EndRoll900" && tracks[24]? == some 100025 &&
    !music (.roll900 (-1)) && music (.roll900 0) && !callback900 0 && callback900 1 &&
    starts "task::EndRoll995" && tracks[25]? == some 100026 &&
    music .roll995Initial && ([100,101,102] : List Int).all (fun s =>
      !callback995 s && music (.roll995Dispatch s) == (s == 102) &&
      cg995 (s == 102) 0 0 type2 cg.length == (s == 102,0)) &&
    cg995 true 1 0 type2 cg.length == (false,0) &&
    cg995 true 0 1162 type2 cg.length == (false,0) &&
    starts "task::EventScroll" &&
    writesTarget cg.length (.eventScroll type2)
  else
    starts "task::Kanon_EndRoll" &&
    tracks[20]? == some 100021 && ([100,101,102] : List Int).all (fun s =>
      callbackKanon s == (s == 101) && music (.kanonEndRoll s) == (s != 101))

def missingCount (required : List Nat) (bitmap : Nat → Bool) :=
  (required.filter fun i => !bitmap i).length

theorem zero_missing_iff {required bitmap} :
    missingCount required bitmap = 0 ↔ ∀ i ∈ required, bitmap i = true := by
  simp [missingCount,List.filter_eq_nil_iff]

/-- Normal override only, with fixed expanded rows. -/
def airEligible (pages : Nat) (required : List Nat) (bitmap : Nat → Bool) :=
  pages == 4 && !required.isEmpty && missingCount required bitmap == 0

/-- Correspondence with the native request predicate is an external premise.
This says nothing about skip-free execution or a Steam grant. -/
theorem air_request_iff {request : Prop} {pages required bitmap}
    (native : request ↔ airEligible pages required bitmap = true) :
    request ↔ pages = 4 ∧ required ≠ [] ∧ ∀ i ∈ required, bitmap i = true := by
  rw [native]
  simp [airEligible,zero_missing_iff,and_assoc]

inductive Collection where
  | airGallery | kanonGallery | airMusic | kanonMusic

-- Request ID, expanded entries and page count (zero for music).
def Collection.spec : Collection → Nat × Nat × Nat
  | .airGallery => (13,123,4)
  | .kanonGallery => (12,141,5)
  | .airMusic => (14,28,0)
  | .kanonMusic => (13,22,0)

def request (kind : Collection) (id pages : Nat) (required : List Nat) (bitmap : Nat → Bool) :=
  (id,required.length,pages) == kind.spec && decide required.Nodup &&
    missingCount required bitmap == 0

theorem request_iff {kind id pages required bitmap} :
    request kind id pages required bitmap = true ↔
      (id,required.length,pages) = kind.spec ∧ required.Nodup ∧
      ∀ i ∈ required, bitmap i = true := by
  simp [request,zero_missing_iff,and_assoc]

structure Banks where
  flags : Array UInt8
  cg : Array UInt8
  music : Array UInt8

/-- Fresh decoded system stream only. Check each little-endian length and
payload independently of the reader's reported success. -/
def decodeBanks (air readerOK : Bool) (bytes : Array UInt8) : Option Banks := do
  guard readerOK
  let take : Nat → Nat → Option (Array UInt8) := fun (offset len : Nat) => do
    guard (offset + 4 + len ≤ bytes.size)
    guard (bytes.extract offset (offset+4) == #[UInt8.ofNat len,0,0,0])
    pure (bytes.extract (offset+4) (offset+4+len))
  let n := if air then 12 else 1
  let extra := if air then 1 else 0
  let _ ← take 0 0
  let flags ← take 4 n
  let _ ← take (8+n) extra
  let _ ← take (12+n+extra) 0
  let _ ← take (16+n+extra) 0
  let cg ← take (20+n+extra) 250
  let music ← take (274+n+extra) 125
  return ⟨flags,cg,music⟩

def bit (bank : Array UInt8) (i : Nat) :=
  bank[i/8]?.any fun byte => byte.toNat.testBit (i%8)

/-- Exercise the actual expanded rows against a complete sample and every
single omission. This is a counting check, not an accumulated playthrough. -/
private def checkRequests (air : Bool) (pages : Nat) (cg music : List Nat) : Bool :=
  let sample := ([0,if air then 12 else 1,if air then 1 else 0,0,0,250,125] : List Nat).foldl
    (fun bytes n => bytes ++ #[UInt8.ofNat n,0,0,0] ++ Array.mkArray n 255) #[]
  (decodeBanks air true sample).any fun banks =>
    let checkRows := fun kind id n (rows : List Nat) bank =>
      let accepts := request kind id n rows
      accepts (bit bank) && rows.all fun i => !accepts (fun j => j != i && bit bank j)
    if air then bit banks.flags 78 && checkRows .airGallery 13 pages cg banks.cg &&
      checkRows .airMusic 14 0 music banks.music
    else checkRows .kanonGallery 12 pages cg banks.cg && checkRows .kanonMusic 13 0 music banks.music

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
  simp [covers,interval] at hit
  exact ⟨run.reached.lower ok,_,_,atPC,f.correct,hit.1.1.1,hit.1.1.2,
    Nat.lt_of_lt_of_le hit.2 hit.1.2⟩

def expandSlots (groups : List (List Nat)) (slots : List Int) :=
  slots.flatMap fun k => if k < 0 then groups[k.natAbs-1]?.getD [] else [k.toNat]

def Expanded (t : Table) (system : List (List Nat)) (grid : List Nat) : Prop :=
  grid = expandSlots t.groups t.pages.flatten ∧ grid.Nodup ∧
    ∃ ids, system = [ids,ids] ∧ ids.Nodup ∧ ∀ k ∈ grid, k ∈ ids

private theorem layout_sound {t : Table} {system} {ids : List Nat}
    (layout : ids.Nodup ∧ system = [ids,ids])
    (ok : (expandSlots t.groups t.pages.flatten).Nodup ∧
      (expandSlots t.groups t.pages.flatten).all ids.contains = true) :
    Expanded t system (expandSlots t.groups t.pages.flatten) :=
  ⟨rfl,ok.1,ids,layout.2,layout.1,by simpa using ok.2⟩

def expandChecked (t : Table) (packs : List Pack) (system : List (List Nat)) :
    Except String {grid // Expanded t system grid} := do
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
  unless bytes == t.size && ordered.map Prod.fst == Array.range indexed.size do throw "Invalid reverse inventory or size"
  let layout ← Replay.requireProof (ids.Nodup ∧ system = [ids,ids]) "Invalid system inventory"
  let grid := expandSlots t.groups slots
  let ok ← Replay.requireProof (grid.Nodup ∧ grid.all ids.contains = true) "Unindexed or duplicate gallery ID"
  return ⟨grid,layout_sound layout.down ok.down⟩

def expand (t : Table) (packs : List Pack) (system : List (List Nat)) :=
  (expandChecked t packs system).map Subtype.val

theorem expand_sound {t packs system grid}
    (ok : (expand t packs system).toOption = some grid) : Expanded t system grid := by
  unfold expand at ok
  cases h : expandChecked t packs system <;> rw [h] at ok
  case error => contradiction
  case ok result => exact (Option.some.inj ok) ▸ result.property

def story (tracks : List Nat) (c : Command) :=
  !c.scene.startsWith "_" &&
    (image c || ((c.opcode == 0x16b || c.opcode == 0x17b) && tracks.contains c.resource))

def witnessed (cmds : List Command) (spans : List (Loc × Nat)) :=
  (cmds.filter fun c => spans.any (covers c)).map Command.resource

theorem witnessed_iff {cmds spans id} :
    id ∈ witnessed cmds spans ↔
    ∃ c ∈ cmds, c.resource = id ∧ ∃ span ∈ spans, covers c span = true := by
  simp [witnessed,and_assoc,and_left_comm,and_comm]

def Accounted (ids : List Nat) (cmds : List Command) (spans : List (Loc × Nat))
    (gaps : List Nat) : Prop :=
  gaps = (ids.filter (!(cmds.map Command.resource).contains ·)).mergeSort ∧
    ∀ k ∈ ids, k ∉ gaps → ∃ c ∈ cmds, c.resource = k ∧ ∃ span ∈ spans, covers c span = true

def covered (ids gaps : List Nat) (cmds : List Command) (spans : List (Loc × Nat)) :=
  let reached := witnessed cmds spans
  ids.all fun k => gaps.contains k || reached.contains k

theorem missing_sound {ids gaps cmds spans}
    (exactGaps : gaps = (ids.filter (!(cmds.map Command.resource).contains ·)).mergeSort)
    (ok : covered ids gaps cmds spans = true) : Accounted ids cmds spans gaps := by
  refine ⟨exactGaps,fun k hk h => witnessed_iff.mp ?_⟩
  simpa [h] using List.all_eq_true.mp ok k hk

def missing (ids : List Nat) (cmds : List Command) (spans : List (Loc × Nat)) :
    Except String {gaps // Accounted ids cmds spans gaps} := do
  let gaps := (ids.filter (!(cmds.map Command.resource).contains ·)).mergeSort
  if h : covered ids gaps cmds spans then return ⟨gaps,missing_sound rfl h⟩
  else
    let direct := cmds.map Command.resource
    let reached := witnessed cmds spans
    throw s!"Unwitnessed script references {ids.filter fun k => direct.contains k && !reached.contains k}"

def summary (slots : Nat) (grid tracks absent silent : List Nat) :=
  Json.mkObj [("slots",toJson slots),("images",toJson grid.length),
    ("loaded",toJson (grid.length - absent.length)),("tracks",toJson tracks.length),
    ("referenced",toJson (tracks.length - silent.length))]

def Loads (p : Compiled) (rows : Array Row) (g : Graph) (ids gaps : List Nat) (cmds : List Command) : Prop :=
  gaps = (ids.filter (!(cmds.map Command.resource).contains ·)).mergeSort ∧
    ∀ k ∈ ids, k ∉ gaps → ∃ c ∈ cmds, c.resource = k ∧ ∃ span, Replay.Span p rows g span ∧ covers c span = true

def inventory (air : Bool) (slots : Nat) (system : List (List Nat))
    (grid tracks absent silent : List Nat) (cmds : List Command) : Bool :=
  (slots,grid.length,system.head?.getD [] |>.length,tracks.length) ==
    (if air then (72,123,162,28) else (80,141,148,22)) &&
  tracks == List.range' 100001 tracks.length && cmds.all (story tracks) &&
  absent == (if air then [1142,1162] else []) &&
  silent == (if air then [100025,100026] else [100021])

def Sound (air : Bool) (p : Compiled) (rows : Array Row) (g : Graph) (json : Json) (cmds : List Command) : Prop :=
  ∃ t system grid tracks absent silent, Expanded t system grid ∧
    inventory air t.pages.flatten.length system grid tracks absent silent cmds = true ∧
    json = summary t.pages.flatten.length grid tracks absent silent ∧
    Loads p rows g grid absent (cmds.filter image) ∧ Loads p rows g tracks silent (cmds.filter (!image ·)) ∧
    ∀ c ∈ (taskInventory air).2, ∃ span, Replay.Span p rows g span ∧ c.covers span = true

theorem check_sound {p g rows seen air t system grid tracks absent silent} {cmds : List Command}
    (trace : Replay.Sound p g rows seen) (layout : Expanded t system grid)
    (cg : Accounted grid (cmds.filter image) seen.spans.toList absent)
    (music : Accounted tracks (cmds.filter (!image ·)) seen.spans.toList silent)
    (pinned : inventory air t.pages.flatten.length system grid tracks absent silent cmds = true)
    (tasks : witnessedTasks (taskInventory air).2 seen.spans.toList = (taskInventory air).2) :
    Sound air p rows g (summary t.pages.flatten.length grid tracks absent silent) cmds := by
  have lift : ∀ {ids cs gaps}, Accounted ids cs seen.spans.toList gaps → Loads p rows g ids gaps cs := by
    intro ids cs gaps h
    refine ⟨h.1,fun k hk present => ?_⟩
    obtain ⟨c,hc,e,l,hl,hit⟩ := h.2 k hk present
    exact ⟨c,hc,e,l,trace.spans l hl,hit⟩
  refine ⟨t,system,grid,tracks,absent,silent,layout,pinned,rfl,lift cg,lift music,fun c hc => ?_⟩
  obtain ⟨l,hl,hit⟩ := (witnessedTasks_iff.mp (tasks.symm ▸ hc :
    c ∈ witnessedTasks (taskInventory air).2 seen.spans.toList)).2
  exact ⟨l,trace.spans l hl,hit⟩

def checkTaskCalls (expected : List TaskCall) (evidence : Json) : Except String Unit := do
  let calls : List TaskCall ← fromJson? (← evidence.getObjVal? "taskCalls")
  unless calls == expected do throw "Gallery task inventory mismatch"

def check {p g rows} (air : Bool) (vm persistence evidence : Json) (seen : Replay.Seen)
    (trace : Replay.Sound p g rows seen) :
    Except String {result : Json × List Command // Sound air p rows g result.1 result.2} := do
  let raw ← evidence.getObjVal? "raw"
  let system ← raw.getObjVal? "system"
  unless raw.getObjValD "build" == vm.getObjValD "build" &&
      raw.getObjValD "sha256" == vm.getObjValD "sha256" &&
      raw.getObjValD "param" == (← persistence.getObjVal? "param").getObjValD "sha256" &&
      system.getObjValD "scene" == .str "_varset_システムフラグ" do throw "Wrong gallery archive"
  let table : Table ← fromJson? (← raw.getObjVal? "table")
  let cg : List (List Nat) ← fromJson? (← system.getObjVal? "cg")
  let ⟨grid,gridOk⟩ ← expandChecked table (← fromJson? (← raw.getObjVal? "images")) cg
  let music : Pack ← fromJson? (← raw.getObjVal? "music")
  let tracks := List.range' music.base music.count
  let slots := table.pages.flatten.length
  unless evidence.getObjValD "grid" == toJson grid &&
      system.getObjValD "music" == toJson [tracks,tracks] do throw "Gallery inventory mismatch"
  unless checkRequests air table.pages.length (indices (cg.head?.getD []) grid)
      (indices tracks tracks) do throw "Invalid gallery or music request"
  let cmds : List Command ← fromJson? (← raw.getObjVal? "commands")
  let spans := seen.spans.toList
  let archive := (taskInventory air).1
  let calls := (taskInventory air).2
  checkTaskCalls calls evidence
  unless raw.getObjValD "sha256" == .str archive do throw "Wrong gallery archive"
  let tasks ← Replay.requireProof (witnessedTasks calls spans = calls) "Unwitnessed gallery task"
  unless taskStates air calls (cg.head?.getD []) tracks do throw "Invalid gallery task states"
  let ⟨absent,absentOk⟩ ← missing grid (cmds.filter image) spans
  let ⟨silent,silentOk⟩ ← missing tracks (cmds.filter (!image ·)) spans
  unless evidence.getObjValD "missingCG" == toJson absent &&
      evidence.getObjValD "missingMusic" == toJson silent do throw "Unsupported direct load"
  let pinned ← Replay.requireProof (inventory air slots cg grid tracks absent silent cmds = true)
    "Invalid gallery inventory, story command or direct load"
  return ⟨(summary slots grid tracks absent silent,cmds),
    check_sound trace gridOk absentOk silentOk pinned.down tasks.down⟩

end KeyGuides.Gallery
