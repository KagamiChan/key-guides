import Checks.Common
import KeyGuides.Published

namespace Checks
open KeyGuides KeyGuides.Reduction

def nativeSlices : Except String Unit := do
  let summer := ({} : Store).write 12076 1
  let bird := ({} : Store).write 12077 1
  let firstSky := fun s => Unlock.airChapterCount s 0 == 4
  expect "AIR later flags and First Sky before its own clear"
    (firstSky bird && firstSky (summer.write 12077 1) && Unlock.airChapterCount summer 0 == 3)
    [firstSky summer,firstSky bird && bird.read 12083 == 1]
  expect "AIR exact override and independent stage"
    (Unlock.airChapterCount summer 1 == 4 && Unlock.airStage summer == 2)
    [Unlock.airChapterCount summer 2 == 4]
  let dream := ((({} : Store).write 12073 1).write 12074 1).write 12075 1
  let pages := fun (f : Store → UInt32 → Nat) =>
    f {} 0 == 3 && f dream 0 == 3 && f summer 0 == 3 && f (summer.write 12079 1) 0 == 4 &&
    f bird 0 == 3 && f {} 1 == 4 && f {} 2 == 3
  expect "AIR gallery gate independent of chapter clears" (pages Unlock.airGalleryPages)
    [pages (fun _ o => if o == 1 then 4 else 3),
     pages (fun s o => if s.read 12077 != 0 then 4 else Unlock.airGalleryPages s o)]
  let choose := fun s scene => Unlock.airChoice s 0 1 1 scene 0
  expect "SUMMER prefix and scene" (choose dream "seen700")
    [choose (dream.write 12074 0) "seen700",choose dream "seen170",
     Unlock.airChoice dream 0 0 0 "seen700" 0]
  let p : Compiled := ⟨#[#[⟨10,.returnmenu⟩]],#["seen050"]⟩
  let g : Graph := ⟨#[⟨"seen050+10",#[]⟩],#[⟨"seen050",0,0,0⟩,⟨"seen050",1,0,0⟩],#[],#[]⟩
  let play := fun root s => (Unlock.episode false g (Unlock.initial p g false) root s "seen050+10").isOk
  expect "episode admission at shared entry" (play 0 (Kanon.initial 0))
    [play 1 (Kanon.initial 0),play 1 (Kanon.initial 1)]
  let matchesProbe := fun (merge : BitVec 8 → BitVec 8 → BitVec 8) => merge 85 170 == 255
  expect "decoded bitmap OR" (matchesProbe Persistence.mergeByte)
    [matchesProbe (fun _ incoming => incoming)]

open SecondaryFlags in
def secondaryChecks (rs : Array Row) (p : Compiled) (g : Graph) (raw : String) : Except String Unit := do
  let accept := fun rows text => (SecondaryFlags.verify rows p g text).isOk
  let a := SecondaryFlags.inventory
  let forged := fun (x : SecondaryFlags.Inventory) => accept rs (Admission.render x)
  let some idx := rs.findIdx? (·.loc == ⟨"seen501",354752⟩) | throw "Missing secondary writer"
  let some other := rs.findIdx? (fun r => match r.op with | .test .. => true | _ => false)
    | throw "Missing story guard"
  let text := raw.replace "\r\n" "\n"
  expect "AIR secondary evidence" (accept rs raw && accept rs (text.replace "\n" "\r\n"))
    [accept rs (" " ++ raw), forged {a with writes := a.writes.drop 1},
     forged {a with writes := a.writes.modify (·.set 1 354754) 3},
     forged {a with names := a.names.erase 12083},
     forged {a with calls := a.calls.modify (·.set 0 0x31f91c) 15},
     forged {a with calls := a.calls.modify (·.set 1 14002) 15},
     forged {a with labels := a.labels.set 2 0x31e400},
     forged {a with labels := a.labels.set 17 0x10028},
     accept (rs.modify idx fun r => {r with op := .set 12081 (.lit 0)}) raw,
     accept (rs.modify other fun r => {r with op := .test (.read 12083) r.fall}) raw]
  let s : Store := {}
  let sky := s.write 12077 1
  let late := s.write 12083 1
  let live : Reset.Live := ⟨late.read,fun _ => false,fun _ => false⟩
  let reset := fun a => (Reset.start a (Reset.title live)).regs 12083
  let bank := Reset.inventory true
  expect "AIR native bit vs carry" (reset bank == 1 && (Unlock.carry late).read 12083 == 0)
    [reset {bank with fills := ⟨0x177e,250,6⟩ :: bank.fills} == 1]
  let dream := ((s.write 12073 1).write 12074 1).write 12075 1
  let summer := s.write 12076 1
  expect "AIR stage and First Sky"
    (Admission.select sky 0 3 == some "seen800" && stage sky == 3 && update sky 0 == 1 &&
      update sky 2 == 3 && update summer 1 == 2 && update dream 0 == 1 && update sky 255 == 255)
    [(Admission.select late 0 3).isSome, pending late 0, pending sky 3, pending summer 2,
     pending dream 1, pending (dream.write 12075 0) 0, pending (s.write 12079 1) 0]
  expect "AIR optional resources"
    (requests 0 7 8 == [7,8] && requests 0 0 8 == [8] && requests 0 7 0 == [7] &&
      appendResource 7 2 8 (· == 1) == some (0xfa5560,8))
    [(requests 1 7 8).contains 7, (requests 1 7 8).contains 8, (requests 0 0 0).contains 0,
     (appendResource 7 2 9 (fun _ => true)).isSome, (appendResource 7 2 8 (· == 0)).isSome]

def admissionChecks : Except String Unit := do
  let names := #["seen170","seen700","seen163","seen800","seen050"]
  let p ← compile (names.map fun n => ⟨⟨n,0⟩,.returnmenu,4⟩)
  let graph := fun (xs : List (Nat × Nat)) =>
    Graph.mk rows (xs.map fun (i,h) => Root.mk names[i]! h i 0).toArray #[] #[]
  let g := graph [(0,0),(1,0),(3,0),(2,0),(2,1)]
  let k := graph [(4,0),(4,1),(4,2),(4,3)]
  let a := Admission.air
  let m := Admission.kanon
  let valid := fun air g raw => (Admission.verify air p g raw).isOk
  let check := fun (x : Admission.Selector) => valid true g (Admission.render x)
  let menu := fun (x : Admission.Menu) => valid false k (Admission.render x)
  let raw := Admission.render a
  expect "Title evidence and compiled bindings" (valid true g (raw.replace "\n" "\r\n") && menu m)
    [valid true g (" " ++ raw),valid true g (raw.dropRight 2),
     valid true (graph [(0,0),(1,0),(2,0),(3,0),(2,1)]) raw,
     valid false (graph [(4,0),(4,1),(4,2),(4,2)]) (Admission.render m),
     (Admission.verify true {p with scenes := names.set! 1 "seen800"} g raw).isOk,
     (Admission.verify true {p with program := #[]} g raw).isOk]
  expect "AIR title prefix" (check a)
    ([check {a with starts := a.starts.reverse},check {a with registers := 12083 :: a.registers.drop 1},
      check {a with gallery := [12077,1,3,4]}] ++
      a.starts.map fun scene => check {a with starts := a.starts.erase scene})
  let moved := fun i j => menu {m with targets := m.targets.set i m.targets[j]!}
  expect "Kanon title pages" (menu m)
    [menu {m with spans := [4*m.stride,2*m.stride]},menu {m with spans := m.spans.reverse},
     menu {m with stride := 0x1C0},menu {m with targets := m.targets.drop 1},
     menu {m with args := m.args.reverse},menu {m with first := "seen080"},menu {m with page := [0x388,0x38C,0x390]},
     menu {m with items := [0,0,1]},menu {m with items := [1,1,1]},menu {m with items := [1,0,0]},
     moved 1 5,moved 1 6,moved 5 0]

theorem reject_stutter (budget : Nat → Nat) :
    ¬ (∀ s t : Nat, s = t → budget t < budget s) :=
  fun step => Persistence.no_fixed_retry budget (step 0 0 rfl)

private def propositionStrength : Except String Unit := do
  let p ← compile (source .eq)
  let start := state ⟨0,0⟩ [] {}
  let w : Condition.Flip := ⟨0,[],("s+10",0),1,[]⟩
  let causal := Condition.counterfactual p "s+20" start true
  expect "same-prefix flip" (causal w 5)
    [causal {w with alternative := 0} 5,causal {w with later := [("s+10",0)]} 5,
     causal {w with prior := [("s+10",0)]} 5]
  let g : Graph := ⟨#[⟨"a",#[1,3]⟩,⟨"b",#[2,2,3]⟩,⟨"goal",#[]⟩,⟨"miss",#[]⟩],
    #[⟨"s",0,0,0⟩],#[],#[]⟩
  let must := Required.required g.rows (Required.parents g.rows) 0 "goal" #[("a",0),("b",0)]
  let forced := {g with rows := g.rows.set! 1 ⟨"b",#[2,2]⟩}
  expect "necessary picks still permit bypass"
    (must == #[("a",0)] && (← SkipCauses.sufficient forced "goal" must.toList))
    [← SkipCauses.sufficient g "goal" must.toList]
  let formula := fun arms =>
    let e : SkipCauses.Entry := ⟨#[("a",#[3,0]),("b",arms)],#[2,3,1,0]⟩
    e.valid g.rows "goal"
  expect "exact entrance alternatives" (formula #[1,1,0])
    [formula #[1,1,1],formula #[1,0,0]]
  -- Isolate the terminal checks from incoming arm consistency.
  let terminals := fun goal miss =>
    let e : SkipCauses.Entry := ⟨#[],#[goal,miss]⟩
    e.valid #[⟨"goal",#[]⟩,⟨"miss",#[]⟩] "goal"
  expect "entrance terminal values" (terminals 1 0) [terminals 0 0,terminals 1 1]
  let repeated : Rows := #[⟨"a",#[1,1]⟩,⟨"a",#[2,3]⟩,⟨"goal",#[]⟩,⟨"miss",#[]⟩]
  let entry ← SkipCauses.Entry.derive repeated (Required.parents repeated) "goal"
  let full := repeated.set! 2 ⟨"goal",#[3]⟩
  let elided := {entry with atRow := entry.atRow.set! 0 entry.atRow[1]!}
  expect "first entry before goal children" (entry.valid full "goal")
    [elided.valid full "goal"]
  expect "only the second occurrence decides entry" (entry.accepts 0 [("a",1),("a",0)])
    [entry.accepts 0 [("a",0),("a",1)]]
  let shared := Display.collapse g "b" "b"
  let obs := Lean.Json.mkObj [("eventArms",Lean.toJson [true]),("passCounters",Lean.toJson [6002]),
    ("failCounters",.arr #[]),("strength",.str "localEquivalence"),("collapse",shared)]
  let gate := Lean.Json.mkObj [("overlapRoots",.arr #[]),("strength",.str "entranceNecessary")]
  let facts := Lean.Json.mkObj [("conditionAudit",.arr #[obs]),("skipCauses",.arr #[gate])]
  let accepts := fun item cuts => (Published.checkConditionAudit facts
    (Lean.Json.mkObj [("conditionAudit",.arr #[item]),("gateCuts",.arr cuts)])).isOk
  expect "only the next menu agrees" (accepts obs #[gate] && shared.getObjValD "dimension" == .str "nextMenu")
    [accepts (obs.setObjVal! "collapse" (shared.setObjVal! "dimension" (.str "global"))) #[gate],
     accepts (obs.setObjVal! "strength" (.str "independentCausal")) #[gate],
     accepts obs #[],accepts obs #[gate.setObjVal! "overlapRoots" (Lean.toJson [0])]]

private def eventIdentity : Except String Unit := do
  let w : Sibling.RawWindow := ⟨"s",10,50,[(12,101),(24,102),(40,103)]⟩
  let images := [(15,1074)]
  let claim := Lean.toJson (Sibling.measure w [(30,50)] images)
  let accepts := fun spans first item => Sibling.matchesEvidence w spans images 3 (some first) item
  expect "Event first serial and local contrast" (accepts [(30,50)] 12 claim)
    [accepts [(30,50)] 24 claim, accepts [(30,50)] 12 (claim.setObjVal! "serial" (Lean.toJson 102)),
     accepts [(30,50)] 12 (claim.setObjVal! "start" (Lean.toJson 11)),
     accepts [(30,50)] 12 (claim.setObjVal! "images" (Lean.toJson [(15,1075)])),
     accepts [(20,50)] 12 claim, accepts [(10,50)] 12 claim]
  let shared := Sibling.measure w [(10,50)] []
  expect "Identical fetch windows" (shared.tier == "editorial" && shared.distinct == 0)
    [Sibling.matchesEvidence w [(10,50)] [] 3 (some 12)
      (Lean.toJson {shared with tier := "messagePrefix"})]

open AirFrame in
private def airFrameChecks : Except String Unit := do
  let r : Root := ⟨"seen241",0,0,0⟩
  let g : Graph := ⟨#[],#[r],#[],#[]⟩
  let accepts := fun code air => checked ⟨#[code],#[r.scene]⟩ g r air (fun _ => true)
  let step := fun op air => accepts #[⟨10,op⟩,⟨20,.returnmenu⟩] air
  for op in [Op.test (.read 12073) (⟨0,1⟩ : Cursor),.set 1 (.read 12019)] do
    expect "AIR-only persistent read" (step op true) [step op false]
  expect "Retained slots outside the copy block"
    (step (.set 1 (.read 2)) false && step (.menu 2 2) false)
    [step (.set 12001 (.read 2)) true,step (.menu 12069 2) true]
  -- The Misuzu return has phase 69 by definition. Its incoming edge must certify the last copy.
  let saves := (Array.range 69).map fun i =>
    (⟨414302+i*14,.set (12001+i) (.read (1+i))⟩ : Instr)
  let finish := fun block => accepts
    (#[⟨10,.set 12085 (.lit 1)⟩,⟨20,.set 12073 (.lit 1)⟩] ++ block ++ #[⟨415282,.returnmenu⟩]) false
  expect "Complete Misuzu copy block" (finish saves) [finish saves.pop,finish #[]]
  expect "Ordinary exit at phase zero" (accepts #[⟨20,.returnmenu⟩] false)
    [accepts #[⟨414302,.set 12001 (.read 1)⟩,⟨414316,.returnmenu⟩] false]

open AirCompletion AirFrame in
private def completion : Except String Unit := do
  let prefixCode := (Array.range 69).map fun i =>
    (⟨32+i*18,.set (1+i) (.read (12001+i))⟩ : Instr)
  let restores := fun code => loads ⟨#[code],#["seen163"]⟩ 0
  expect "AIR restores all 69 slots" (restores prefixCode)
    [restores prefixCode.pop,restores (prefixCode.set! 1 ⟨49,.set 2 (.read 12002)⟩),
     restores (prefixCode.set! 1 ⟨50,.set 2 (.read 12001)⟩)]
  let allDream := [misuzu,kano,minagi]
  let dream := ([12073,12074,12075,12015,12021,12041] : List Nat).foldl
    (fun (s : Store) k => s.write k 1) {}
  let summerClear := dream.write 12076 1
  let enterSummer := fun s => Unlock.airChoice s 0 1 1 "seen700" 0
  let enterAir := fun s => Unlock.airChoice s 0 2 3 "seen163" 0
  let enterSky := fun s => Unlock.airChoice s 0 3 2 "seen800" 0
  expect "Ordinary chapter prerequisites"
    (enterSummer dream && enterAir summerClear && enterSky (summerClear.write 12077 1))
    [enterSummer (dream.write 12075 0),enterAir dream,enterSky summerClear]
  let longer := [kano,summer,bird,sky]
  expect "Shortest completion through First Sky"
    (strategy allDream [summer,bird,sky] && plan allDream longer goals)
    [strategy allDream [bird,sky],strategy allDream [summer,bird],strategy goals [],
     strategy allDream longer]
  -- Keep the AIR chapter available to isolate the Misuzu prerequisite.
  let noMisuzu := [kano,minagi,summer]
  expect "Bird requires Misuzu" (plan (allDream ++ [summer]) [bird] goals)
    [plan noMisuzu [bird] (update noMisuzu bird)]
  expect "Legal chapter transitions"
    (legal [] 0 misuzu [misuzu] && legal goals 2 sky goals &&
     legal allDream 1 summer (allDream ++ [summer]))
    [legal [] 1 misuzu [misuzu],legal allDream 2 sky allDream,legal [] 1 summer [summer]]
  let late := legal goals 0 misuzu
  expect "Replacement preserves AIR and gallery" (late goals)
    [late (allDream ++ [summer]),late allDream]
  let save := fun src => edge 18 19 ⟨414554,.set 12019 (.read src)⟩
  expect "Replacement copies the new history" (save 19) [save 12019,save 18]

open Unlock.MultiRun in
private def journeys : Except String Unit := do
  let start : Persistence.Journal Episode := {}
  let finish := fun b => Persistence.Action.finish (Episode.mk "seen241+415282" b)
  for b in [false,true] do
    let old := ({} : Store).write 12019 (!b).toNat
    let terminal := old.write 12019 b.toNat
    expect "VM DREAM projection" (records true old terminal ⟨"seen241+415282",b⟩)
      [records true old terminal ⟨"seen241+415282",!b⟩,
       records true old terminal ⟨"seen703+119682",b⟩]
    let prior := start.run [finish (!b),.flush,.crashRestart,finish b]
    let after := fun xs => flags true (prior.run xs).live 12019
    let saved := after [.flush,.crashRestart,.reloadScenarioSlot old,.query]
    let lost := after [.crashRestart,.reloadScenarioSlot old]
    expect "Latest DREAM" (saved == b.toNat && lost == (!b).toNat)
      [saved == (!b).toNat,lost == b.toNat]
  let summer := start.run [.finish ⟨"seen703+119682",false⟩]
  let lost := (summer.step .crashRestart).live
  let kept := (summer.run [.flush,.crashRestart,.reloadScenarioSlot {}]).live
  expect "Completed snapshot" (Unlock.airGalleryPages (title kept) 0 == 4 && flags true kept 12076 == 1)
    [flags true lost 12076 == 1,Unlock.airGalleryPages (title lost) 0 == 4]
  let chapter := ({} : Store).write 12076 1
  let gallery := ({} : Store).write 12079 1
  expect "Independent gallery" (Unlock.airGalleryPages gallery 0 == 4)
    [Unlock.airGalleryPages chapter 0 == 4,Unlock.airChapterCount gallery 0 == 3]
  let mixed := Recovery.quantify [true,false] id
  expect "Compatible histories" (mixed == .possible)
    [mixed == .guaranteed,mixed == .impossible,Recovery.quantify [] id == .guaranteed]

private def scoreConservation : Except String Unit := do
  let add := fun k d => Op.set (α := Cursor) k (.bin .add (.read k) (.lit d))
  let check := fun delta cap allow =>
    let code := (Array.range 7).flatMap fun i =>
      #[Instr.mk (4*i) (add 6002 3),⟨4*i+1,add 6005 3⟩,
        ⟨4*i+2,add 6002 delta⟩,⟨4*i+3,.call ⟨1,0⟩⟩]
    let p : Compiled := ⟨#[code.push ⟨28,.returnmenu⟩,
      #[⟨0,.test (.bin .le (.read 6003) (.lit cap)) ⟨1,2⟩⟩,
        ⟨1,add 6003 1⟩,⟨2,.ret⟩]],#["s","seen500"]⟩
    let gains := Std.HashMap.ofList ((List.range 7).map fun i => (s!"s+{4*i+1}",(3 : Int)))
    let inputs := Std.HashMap.ofList ((List.range 7).map fun i =>
      (s!"s+{4*i+3}",if i == 6 && !allow then [] else [Int.ofNat i]))
    Monitor.check p (Kanon.Score.spec p ⟨1,gains,inputs⟩ 0) 0
  expect "score conservation through the seventh return" (check (-3) 5 true)
    [check (-2) 5 true,check (-3) 4 true,check (-3) 5 false]

private def jointEvents : Except String Unit := do
  let g : Graph := ⟨#[⟨"s+0",#[1,1,1]⟩,⟨"s+3",#[]⟩],#[⟨"s",0,0,0⟩],#[],#[]⟩
  let rules := fun (both : Bool) (p : Required.Pick) =>
    Joint.Rule.mk 0 0 0 (if both && p.2 == 0 then 3 else 2^(p.2%2))
  let table := fun (both : Bool) =>
    let rows := Joint.derive g (rules both)
    fun i => rows.getD i []
  let separate := table false
  let together := table true
  expect "Mutually exclusive alternatives" (Joint.checked g (rules false) separate)
    [Joint.checked g (rules false) together]
  expect "Missing attainable pair" (Joint.checked g (rules true) together)
    [Joint.checked g (rules true) separate]
  let p : Compiled := ⟨#[#[⟨0,.menu 1 1⟩,⟨1,.test (.lit 1) ⟨0,4⟩⟩,
    ⟨2,.test (.lit 1) ⟨0,4⟩⟩,⟨3,.menu 2 1⟩,⟨4,.returnmenu⟩]],#["s"]⟩
  let check := fun bit first last visit =>
    let w : Joint.Watch := ⟨bit,0,first,true,(· == .tested last true),visit⟩
    Monitor.check p (Joint.spec (rules true) w {}) 0
  expect "Physical trigger bit, order and prerequisite visit" (check 0 "s+1" "s+2" (some "s+0"))
    [check 2 "s+1" "s+2" none,check 1 "s+2" "s+1" none,
     check 0 "s+1" "s+2" (some "absent"),check 0 "s+1" "s+2" (some "s+3")]

open Joint Joint.Report in
private def jointDiagrams : Except String Unit := do
  let summarize := fun (f : Family) (bit : Nat) => do
    let (r,s) ← (diagram f).run {}
    let (n,s) ← (analyze r.val).run s
    let (c,_) ← (containing r.val bit).run s
    pure (n.count,n.live,co n bit 0,c.val)
  -- The high branch already contains both values of bit 0. Setting it
  -- below bit 2 must collapse those alternatives without losing the low branch.
  let base := Family.union .unit ((Family.union .unit (.put 1 .unit)).put 4)
  let lower ← summarize (base.put 1) 2
  let equal ← summarize (base.put 4) 2
  let separate ← summarize (.union (.put 1 .unit) (.put 4 .unit)) 2
  let unseen ← summarize (base.put 1) 1
  expect "Lower and equal ZDD levels" (lower == (2,5,true,1) && equal == (2,5,true,2))
    [separate.2.2.1,unseen.2.2.2 != 0]
  let high ← summarize (.put (2^63+1) .unit) 63
  let other ← summarize (.put (2^63+2) .unit) 63
  expect "Last pair row" high.2.2.1 [other.2.2.1]

open Joint in
private def jointResiduals : Except String Unit := do
  let g : Graph := ⟨#[⟨"s+0",#[1]⟩,⟨"s+1",#[2]⟩,⟨"s+2",#[3]⟩,⟨"s+4",#[]⟩],
    #[⟨"s",0,0,0⟩],#[],#[]⟩
  let p : Compiled := ⟨#[#[⟨0,.menu 1 1⟩,⟨1,.menu 2 1⟩,⟨2,.menu 3 1⟩,
    ⟨3,.test (.lit 1) ⟨0,4⟩⟩,⟨4,.returnmenu⟩]],#["s"]⟩
  let check := fun keep start finish defaults => do
    let rules : Rules := fun pick => match pick.1 with
      | "s+0" => ⟨2,0,finish,0⟩
      | "s+1" => ⟨keep,0,0,0⟩
      | _ => ⟨0,start,0,0⟩
    let [b] := family ((derive g rules).getD 0 []) defaults | throw "Unexpected residual buckets"
    let (r,s) ← (Report.diagram b.sets).run {}
    let (n,_) ← (Report.analyze r.val).run s
    let hits := [0,1].all fun bit =>
      let w : Watch := ⟨bit,defaults,"s+3",true,fun _ => false,none⟩
      Monitor.check p (spec rules w {}) 0
    pure (n.live == 3,hits)
  let valid ← check 3 3 1 2
  let invalid ← [check 2 3 1 2,check 3 1 1 2,check 3 3 0 2,check 3 3 1 0].mapM id
  expect "Residual family and monitor" (valid.1 && valid.2) (invalid.map fun r => r.1 || r.2)
  let saved := fun flag =>
    let dream : Compiled := ⟨#[#[⟨0,.menu 1 1⟩,⟨183140,.test (.lit 1) ⟨0,2⟩⟩,
      ⟨2,.set 12019 (.lit flag)⟩,⟨3,.jump ⟨1,0⟩⟩],#[⟨415282,.returnmenu⟩],
      #[⟨0,.returnmenu⟩]],#["seen190","seen241","seen163"]⟩
    let w : Watch := ⟨0,0,"seen190+183140",true,fun _ => false,none⟩
    Monitor.check dream (spec (fun _ => ⟨0,0,0,1⟩) w {}) 0
  expect "DREAM chapter-link provenance" (saved 1) [saved 0]

private def jointInventory : Except String Unit := do
  let item := fun (i : Nat) => Lean.Json.mkObj [
    ("id",.str s!"e{i}"),("site",.str s!"s+{i}"),("polarity",.bool true),
    ("prior",.arr #[]),("pick",Lean.toJson ("m",0)),("exclude",.null),("visit",.null),
    ("before",.bool false),("gap",.null),("messages",.num 1),("first",.null)]
  let accepts := fun xs => (Joint.certify ⟨#[],#[]⟩ ⟨#[],#[],#[],#[]⟩ false (.arr xs)).isOk
  let full := (Array.range 64).map item
  expect "Joint trigger identity and width" (accepts full)
    [accepts (full.push (item 64)),accepts #[item 0,(item 1).setObjVal! "site" (.str "s+0")],
      accepts #[(item 0).setObjVal! "before" (.bool true)]]

private def erasure : Except String Unit := do
  let write : Erasure.Write := ⟨⟨"s",10⟩,257,8002⟩
  let valid := fun k op => Erasure.check #[⟨⟨"s",20⟩,op,30⟩] [{write with dst := k}] [k]
  expect "Assignment frame" (valid 8002 (.set 3 (.read 4)))
    [valid 8002 (.test (.read 8002) ⟨"s",0⟩),
     valid 8002 (.set 3 (.bin .add (.lit 1) (.read 8002))),
     valid 8002 (.set 8002 (.lit 1)),valid 8002 (.menu 8002 2),
     valid 12001 .returnmenu,valid 12089 .returnmenu]
  let code := fun op => #[Row.mk ⟨"s",0⟩ op 10,⟨⟨"s",20⟩,.ret,30⟩]
  let rows := code (.call ⟨"s",10⟩)
  let p ← compile rows
  let bad := {p with program := #[#[⟨0,.call ⟨0,2⟩⟩,⟨20,.ret⟩]]}
  expect "Erased span relocation" (Erasure.aligned rows [write] && SourceSim.check rows p)
    [Erasure.aligned (code (.jump ⟨"s",11⟩)) [write],
     Erasure.aligned (code (.call ⟨"s",21⟩)) [write],
     Erasure.aligned (code (.test (.lit 0) ⟨"s",19⟩)) [write],
     Erasure.aligned rows [{write with loc := ⟨"s",11⟩}],
     Erasure.aligned rows [write,write],SourceSim.check rows bad]
  let short := fun pc => Erasure.aligned (code (.jump ⟨"s",pc⟩)) [{write with code := 1}]
  expect "Short assignment extent" (short 18) [short 17]
  expect "Native reader" (Erasure.partition true [70,8002] [70] [8002])
    [Erasure.partition true [70,8002] [70,8002] []]
  expect "Kanon native readers" (Erasure.partition false [8002,26019,30023] [8002] [26019,30023])
    [Erasure.partition false [8002] [] [8002],Erasure.partition false [26019] [26019] [],
     Erasure.partition false [30023] [30023] []]

open Kanon Kanon.Closure in
private def kanonRoots : Except String Unit := do
  let p : Compiled := ⟨#[#[⟨0,.returnmenu⟩]],#["seen050"]⟩
  let rows : Rows := #[⟨mai.exit,#[]⟩,⟨sayuri,#[]⟩,⟨"seen050+10",#[0,1]⟩]
  let roots := (Array.range 4).map fun h => Root.mk "seen050" h 0 (if h < 2 then 0 else 2)
  let g : Graph := ⟨rows,roots,#[0,0,0],#[]⟩
  let change := fun i f => {g with roots := roots.modify i f}
  expect "Kanon title entries" (entries p g)
    [entries p (change 1 fun r => {r with scene := "seen051"}),
     entries p (change 1 fun r => {r with entry := 1}),
     entries p {g with roots := roots.swapIfInBounds 0 1},
     entries p {g with roots := roots.pop},
     entries {p with program := #[#[]]} g]
  let reach := fun graph => paths graph sayuri #[0,1,2]
  let move := fun i row => change i fun r => {r with row}
  expect "Kanon Sayuri paths" (reach g)
    [reach (move 0 2),reach (move 1 2),reach (move 2 0),reach (move 3 0),
     paths g sayuri #[0,1,1],reach (move 0 rows.size)]
  let allMai := fun graph => paths graph mai.exit #[1,0,2]
  expect "Kanon Mai paths" (allMai g) [allMai (move 3 1)]
  let exits := endings.toArray
  expect "Kanon exits" (Terminals.exact exits exits) [Terminals.exact exits.pop exits]

open Kanon Kanon.Closure in
private def kanonClosure : Except String Unit := do
  let n := nayuki.exit
  let m := mai.exit
  expect "Sayuri gate" (available true sayuri)
    [valid freshTitle [sayuri],valid (true,false) [sayuri],available true "seen248+235765"]
  let completes := fun h e => (Kanon.completion h e).eval (initial h)
  expect "Kanon completion availability" (completes 2 sayuri)
    [completes 0 sayuri,completes 1 sayuri,completes 2 "seen248+235765"]
  expect "Chronological clears" (valid freshTitle [n,n,m,sayuri,m,sayuri])
    [valid freshTitle [sayuri,m],valid freshTitle [n,n,sayuri,m]]
  let fits := fun h goals budget => decide (minimum h goals ≤ budget)
  expect "Additional episodes" (fits freshTitle [sayuri,m] 2 && fits (false,true) [sayuri] 1)
    [fits freshTitle [sayuri,m] 1,fits freshTitle [sayuri] 1,fits (true,false) [sayuri,n] 2,
     fits (true,true) [sayuri,n] 1,fits freshTitle endings 10]
  let rows : Array Row := #[
    ⟨⟨"seen401",340340⟩,.set 12001 (.lit 1),340350⟩,
    ⟨⟨"seen166",86952⟩,.test (.bin .ne (.read 12001) (.lit 1)) ⟨"seen166",86984⟩,86976⟩,
    ⟨⟨"seen288",385812⟩,.set 12002 (.lit 1),385822⟩,
    ⟨⟨"seen248",105726⟩,.test (.bin .ne (.read 12002) (.lit 1)) ⟨"seen248",105758⟩,105750⟩]
  let leaves := endings.toArray.map fun id => Required.Row.mk id #[]
  let children := Array.range leaves.size
  let graph := (leaves.push ⟨"seen050+10",children.filter (fun i => endings[i]! != sayuri)⟩).push
    ⟨"seen050+10",children⟩
  let roots := (Array.range 4).map fun h => Root.mk "seen050" h 0 (leaves.size + h / 2)
  let p : Compiled := ⟨#[#[⟨10,.menu 7 11⟩]],#["seen050"]⟩
  let verify := fun rs => (Kanon.Closure.verify p ⟨graph,rs,#[],#[]⟩ rows endings.toArray).isOk
  expect "closure excludes Sayuri before Mai" (verify roots)
    [verify (roots.modify 1 fun r => {r with row := roots[2]!.row})]
  expect "Kanon write/read sites" (coordinates rows) ((List.range 4).map fun i =>
    coordinates (rows.modify i fun r => {r with loc := {r.loc with pc := r.loc.pc+1}}))
  let replaceOp := fun i op => coordinates (rows.modify i fun r => {r with op})
  for (i,k,other,scene,pc) in [(0,12001,12002,"seen166",86984),(2,12002,12001,"seen248",105758)] do
    let test := fun cmp slot value dest =>
      replaceOp (i+1) (.test (.bin cmp (.read slot) (.lit value)) ⟨scene,dest⟩)
    expect s!"Kanon clear operations at {scene}" (coordinates rows)
      [replaceOp i (.set other (.lit 1)),replaceOp i (.set k (.lit 0)),
       test .ne other 1 pc,test .ne k 0 pc,test .eq k 1 pc,test .ne k 1 (pc+1)]

open ExitOperands in
private def exitChecks : Except String Unit := do
  for air in [true,false] do
    let keys : List Site := if air then [⟨"seen241",354840,32769⟩,⟨"seen241",415282,32770⟩]
      else [⟨"seen236",346060,32770⟩]
    let group := fun w n => (List.range n).map fun i => Site.mk "s" (w*100 + i*8) w
    let xs := keys ++ group 32768 (if air then 9 else 7) ++ group 32769 3 ++
      group 32770 (if air then 1 else 0)
    let vm := fun (ys : List Site) => Lean.Json.mkObj [("program",.arr (ys.map Site.row).toArray)]
    let a := pinned air xs
    let raw := canonical a
    let check := fun ys => (ExitOperands.verify air (vm ys) raw a).isOk
    let both := fun ys =>
      let b := pinned air ys
      (ExitOperands.verify air (vm ys) (canonical b) b).isOk
    let wrong := {a with modeLimit := 3}
    expect "EXIT evidence and mode 5 retry" (ExitOperands.verify air (vm xs)
      (raw.replace "\n" "\r\n") a).isOk
      [(ExitOperands.verify air (vm xs) (" " ++ raw) a).isOk,
       (ExitOperands.verify air (vm xs) (canonical wrong) wrong).isOk,check xs.tail]
    for k in keys do
      expect s!"EXIT {k.scene}+{k.pc}" (check xs)
        [check (xs.replace k {k with word := 32768}),both (xs.replace k {k with pc := k.pc+2})]
    let change := fun w => both (xs.modify (fun x => {x with word := w}) keys.length)
    let duplicate := xs.modify (fun x => {x with pc := x.pc-8}) (keys.length+1)
    expect "EXIT operand partition" (both xs) [change 32771,change 0,change 32769,both xs.tail,both duplicate]

-- These validators require the pinned chapter layout or complete opcode inventory.
def pipelineChecks (air : Bool) (p : Compiled) (g : Graph) (rows : Array Row)
    (seen : Replay.Seen) (assignments : Lean.Json) : Except String Unit := do
  if air then
    expect "AIR completion history" (AirCompletion.certificate p g)
      [AirCompletion.certificate p {g with heard := g.heard.pop}]
    return
  let _ ← Kanon.Score.verify p g rows seen
  let some key := seen.calls.keys.find? (fun (h,_,v) => h == 0 && v == 6)
    | throw "Missing saturated caller"
  let missing := seen.calls.erase key
  if (Kanon.Score.verify p g rows {seen with calls := missing}).isOk then
    throw "Accepted missing saturated caller"
  let groups ← assignments.getArr?
  let first ← groups[0]!.getArr?
  let _ ← Erasure.verify false rows assignments
  let alias := groups.set! 0 (.arr (first.set! 2 (Lean.toJson 12001)))
  if (Erasure.verify false rows (.arr alias)).isOk then throw "Erased a persistent assignment"

open Lean in
private def saveScopes : Except String Unit := do
  let g : Graph := ⟨rows,#[⟨"s",0,0,0⟩],#[],#[]⟩
  let p ← compile (source .eq)
  let (_,futures) ← Guidance.derive false #[] g #["s+30","s+40"]
  let intent := Json.mkObj [("at",.str "s+10"),("dimension",.str "exits"),
    ("kind",.str "compare"),("timing",.str "beforeAnswer"),("goals",.arr #[]),
    ("scope",Json.mkObj [("kind",.str "episode"),("entry",.str "s")])]
  let saves ← Saves.derive p g false #[] futures #[] (Json.mkObj [("fork",intent)])
  let facts := Json.mkObj [("saves",.arr saves)]
  let check := fun (planned displayed : List Nat) =>
    let save := Json.mkObj [("menu",.str "s+10"),("kind",.str "compare"),
      ("dimension",.str "exits"),("rows",toJson planned)]
    let detail := Json.mkObj [("fact",Json.mkObj [("kind",.str "fork")]),
      ("scope",Json.mkObj [("kind",.str "rows"),("rows",toJson displayed)])]
    let node := Json.mkObj [("details",.arr #[detail])]
    (Published.checkSaves facts (Json.mkObj [("saves",.arr #[save])])
      (Std.HashMap.ofList [("s+10",node)])).isOk
  expect "save comparison and displayed scope" (check [0] [0]) [check [1] [0],check [0] [1]]

open Lean in
def jointReport : IO Unit := do
  let p ← IO.ofExcept (compile (source .eq))
  let g : Graph := ⟨rows,#[⟨"s",0,0,0⟩],#[],#[]⟩
  let event := Json.mkObj [("id",.str "e"),("site",.str "s+20"),("polarity",.bool true),
    ("prior",.arr #[]),("pick",toJson ("s+10",0)),("exclude",.null),("visit",.null),
    ("before",.bool false),("gap",.null),("messages",.num 1),("first",.null)]
  Joint.Report.verify p g false (.arr #[event])
  -- No play hits the extra trigger. Local consistency alone still holds.
  let dead := ((event.setObjVal! "id" (.str "dead")).setObjVal! "site" (.str "s+50")).setObjVal!
    "pick" (toJson ("s+60",0))
  let input := Json.arr #[event,dead]
  let _ ← IO.ofExcept (Joint.certify p g false input)
  try
    Joint.Report.verify p g false input
  catch _ => return
  throw (IO.userError "Accepted unreachable joint event")

def closureChecks : Except String Unit := do
  saveScopes
  exitChecks
  erasure
  jointEvents
  jointDiagrams
  jointResiduals
  jointInventory
  kanonRoots
  kanonClosure
  scoreConservation
  airFrameChecks
  completion
  journeys
  eventIdentity
  propositionStrength

end Checks
