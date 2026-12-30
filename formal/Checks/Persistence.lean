import Checks.Common
import KeyGuides.Callbacks
import KeyGuides.Opaque
import KeyGuides.Published.Check
import KeyGuides.Unlock

namespace Checks
open KeyGuides KeyGuides.Reduction

open Persistence.Opaque in
def opaqueChecks : Except String Unit := do
  let counts := fun (ks : List (String × Nat)) =>
    Lean.Json.mkObj (ks.map fun (op,n) => (op,Lean.toJson n))
  let ctl : Control := ⟨20,[5],true,true,true,1⟩
  let s : Persistence.Opaque.State :=
    { ctl with regs := fun i => if i == 12001 then 7 else 0
               strings := fun _ => 0
               scene := 31
               shared := fun _ => 0 }
  for air in [true,false] do
    let ks := kinds air
    let row := if air then [1,0,201] else [1,0,201,202,203]
    let e : Evidence := ⟨counts ks,List.replicate (if air then 96 else 89) row,3,
      List.replicate 2 (if air then 0x25b8 else 0x2590),if air then 11966 else 0,
      if air then [26021,101,8002,8001,8001] else [],if air then [8002,8002] else [],
      if air then some childSites else none⟩
    let valid := check air e.counts
    let extra := counts (("0x79",1)::ks)
    let missing := counts ks.dropLast
    let wrong := counts (("0x10b",1)::ks.filter (·.1 != "0x10b"))
    let planner := if air then Persistence.Opcode.AIR.planner else Persistence.Opcode.Kanon.planner
    let retained := planner.filter fun i => !(Persistence.Opcode.reserved air).contains i
    let program : Program := #[(retained.map fun i => ⟨0,.menu i 2⟩).toArray]
    let verified := fun skipped evidence =>
      (Persistence.Opaque.verify program air (Lean.Json.mkObj [("assumed_inert",skipped)]) evidence).isOk
    expect "Opaque verifier" (verified e.counts e)
      [verified extra e,verified missing e,verified wrong e,verified e.counts {e with bound := 2}]
    expect "VM skipped inventory" (check air e.counts e)
      [check air extra e,check air missing e,check air wrong e]
    let badRows := if air then [[2,0,201],[1,0,200],[1,0,212],[1,2,201]]
      else [[2,0,201,202,203],[1,0,198,199,200],[1,0,202,203,204],
            [1,0,201,203,203],[1,0,201,202,204],[1,0,303,304,305],[1,2,201,202,203]]
    expect "Indexed inventory" (valid e)
      (badRows.map fun r => valid {e with indexed := r :: e.indexed.tail})
    expect "Opaque coverage" (valid e)
      [valid {e with counts := missing},valid {e with counts := extra},
       check air extra {e with counts := extra},
       valid {e with counts := wrong},
       valid {e with bound := 0},valid {e with bases := [0x150,0x150]},
       valid {e with indexed := e.indexed.tail},
       valid {e with child := if air then none else some childSites},
       valid {e with pairs := e.pairs + 1},valid {e with reads := [26021,101,8002]},
       valid {e with clears := [8002,12001]}]
    let n := if air then 12 else 16
    let a : Persistence.Opaque.Action := ⟨"0x10b",n,false,0,row,[],{ctl with pc := 20+n},s.shared,false⟩
    let accept := accepts air e s
    let absent := if air then [1,0,202] else [1,0,204,205,206]
    expect "Indexed action operands" (accept a && indexedOK air absent)
      (accept {a with row := absent} :: accept {a with size := n-1} ::
        badRows.map fun r => accepts air {e with indexed := r :: e.indexed.tail} s {a with row := r})
    expect "Indexed destination and PC" (accept a)
      [accept {a with writes := [(2,1)]},accept {a with writes := [(12001,1)]},
       accept {a with row := [12001,0,201]},accept {a with op := "0x79",row := []},
       accept {a with flags := {a.flags with pc := 99}},
       accept {a with flags := {a.flags with stack := []}}]
    let stored := fun state action =>
      let out := run air state action 3
      out.strings 3 == 201 && out.regs 12001 == 7 &&
        (if air then out.strings 2 == 31 else out.strings 4 == 202 && out.strings 5 == 203)
    let shifted := {a with row := 2 :: row.tail}
    expect "Separate string storage" (stored s a && (run air s shifted 3).strings 6 ==
        (if air then 0 else 201) && (!air || (run air s shifted 3).strings 4 == 31))
      [stored s shifted,stored s {a with row := absent},
       if air then stored {s with scene := 0} a else stored s {a with row := [1,0,201,202,204]}]
    let reset := {a with op := "0x134",row := [],operand := -1,globals := fun _ => 1}
    expect "Callback reset without direct retry" (accept reset &&
        (run air s reset 0).shared (.callback 24007) == 1)
      [accept {reset with size := 3,flags := {ctl with pc := 24}},accept {reset with operand := 1},accept {reset with row := row},
       (run air s reset 0).shared (.music 0) == 1]
    expect "Shared effects" (permits "0x17a" (.request 1) && permits "0x324" (.readBit 1) &&
        permits "0x17b" (.music 0) && permits "0x7c" (.cg 1) && permits "0x137" (.task 1) &&
        permits "0x37" (.cg 1) && permits "0x137" (.cg 1))
      [permits "0x10b" (.music 1),permits "0x37" (.request 1)]
    let wait := {a with
      op := "0x318",row := [],retry := true,
      flags := {ctl with active := false,mode := 2}}
    expect "Retry effects" (accept wait)
      [accept {wait with op := "0x134",operand := -1},accept {wait with flags := ctl},
       accept {wait with flags := {wait.flags with pc := 20+n}},
       accept {wait with flags := {wait.flags with mode := 1}},
       accept {wait with flags := {wait.flags with active := true}}]
    if air then
      expect "AIR out-of-inventory retry" (retryable true "0x79" 998)
        [retryable false "0x79" 998,retryable true "0x79" 999]
      let sites := fun c => valid {e with child := some c}
      expect "Private copy direction and shared setters" (sites childSites)
        [sites {childSites with copyBases := [7,13]},sites {childSites with copyBases := [7,7]},
         sites {childSites with offsets := [0x150,0x158,0x150,0x150]},
         sites {childSites with copyBytes := 0},sites {childSites with setters := [0x15b550]},
         sites {childSites with objects := childSites.objects.tail}]
      let ui := {a with op := "0x89",size := 4,flags := {ctl with pc := 24},row := [],writes := [(8002,0)]}
      let gated := {s with regs := fun i => if i == 26021 then 1 else s.regs i}
      let effect := {ui with writes := [],globals := fun _ => 1}
      expect "Conditional shared effects" (accepts air e gated effect &&
          (run air gated effect 0).shared (.cg 1) == 0)
        [(run air s effect 0).shared (.cg 1) == 0]
      expect "Conditional UI clear" (accept ui)
        [accept {ui with writes := [(1,0)]},accept {ui with writes := [(8002,1)]},
         accept {ui with size := 6,flags := {ctl with pc := 26}},accepts air e gated ui]
      let roll := {ui with
        op := "0x37c",endRoll995 := true,writes := [(26003,1)],
        flags := {ui.flags with active := false,pending := false}}
      expect "EndRoll995 flags" (accept roll)
        [accept {roll with flags := ui.flags},accept {roll with writes := []}]
  let m : Machine := ⟨s,none⟩
  let clear := fun (c : Persistence.Opaque.State) => {c with regs := fun _ => 0}
  let first := nested m [clear,markRead 4] false
  let second := nested first [] true
  let observed := fun (x y : Machine) =>
    x.parent.regs 12001 == 7 && x.parent.shared (.readBit 4) == 1 &&
    (x.buffer.map (·.regs 12001)) == some 0 &&
    (y.buffer.map (·.regs 12001)) == some 7 && y.parent.shared (.readBit 4) == 1
  expect "Child isolation, shared setter and fresh copy" (observed first second)
    [observed {first with parent := clear first.parent} second,
     observed {first with buffer := some first.parent} second,
     observed (nested m [clear] false) second,
     observed first {second with buffer := none},observed first first]

def callbackChecks : Except String Unit := do
  for air in [true,false] do
    let sites := Persistence.callbacks air
    let mut rows : Array Row := #[]
    for x in sites do
      let dest := Loc.mk x.scene x.joinPC
      rows := rows.push x.row
      for pc in [x.pc+24,x.target] do
        rows := rows.push ⟨⟨x.scene,pc⟩,.jump dest,pc+4⟩
      unless sites.any (·.row.loc == dest) do
        rows := rows.push ⟨dest,.stop,x.joinPC+4⟩
    let p ← compile rows
    let raw := Callbacks.evidence air
    let accepts := fun rs code j => (Callbacks.verify air rs code #[] j).isOk
    let some last := sites.getLast? | throw "No callback fixture"
    -- Earlier joins may be the next TEST, which cannot carry a trigger.
    let observed := fun event => (Callbacks.verify air rows p #[event] raw).isOk
    let atSite := fun (loc : Loc) => observed (Lean.Json.mkObj [
      ("trigger",Lean.Json.mkObj [("site",.str loc.key)])])
    expect "callback trigger visibility" (atSite ⟨last.scene,last.joinPC⟩)
      [atSite last.row.loc,atSite ⟨last.scene,last.pc+24⟩,atSite ⟨last.scene,last.target⟩,
       observed (.mkObj [("trigger",.mkObj [("site",.null)])])]
    -- Keep both jumps and the TEST target intact, relocating only their shared stop.
    let shifted := rows.modify (rows.size-1) fun r =>
      {r with loc := ⟨last.scene,last.joinPC+1⟩}
    expect "callback join PC" (accepts rows p raw) [accepts rows (← compile shifted) raw]
    let some x := sites.head? | throw "No callback fixture"
    let extra := fun op => compile (rows.push ⟨⟨"extra",0⟩,op,4⟩)
    expect "system slots outside TEST" (accepts rows (← extra (.set 1 (.lit 0))) raw)
      [accepts rows (← extra (.set x.slot (.lit 0))) raw,
       accepts rows (← extra (.set 1 (.read x.slot))) raw,
       accepts rows (← extra (.menu x.slot 2)) raw]
    let wrong := fun cmp pc => rows.setIfInBounds 0 {x.row with
      op := .test (.bin cmp (.read x.slot) (.lit 0)) ⟨x.scene,pc⟩}
    let cmp := wrong .eq x.target
    -- Both destinations still join. Only the raw or relocated edge differs.
    let edge := wrong .ne (x.pc+24)
    expect "callback source and compiled edges" (accepts rows p raw)
      [accepts cmp p raw, accepts rows (← compile cmp) raw,
       accepts edge p raw, accepts rows (← compile edge) raw,
       accepts (rows.eraseIdxIfInBounds 0) p raw,
       accepts rows (← compile (rows.eraseIdxIfInBounds 0)) raw]
    let fields := Callbacks.evidenceFields air
    let replace := fun key value => accepts rows p (Callbacks.renderEvidence
      (fields.map fun (k,v) => (k,if k == key then value else v)))
    let dropFirst := fun key => do
      let entries ← ((Lean.Json.mkObj fields).getObjValD key).getArr?
      return replace key (.arr (entries.extract 1 entries.size))
    expect "callback record and writer inventories" (accepts rows p raw)
      [← dropFirst "preceding",← dropFirst "tests",← dropFirst "operands134",
       ← dropFirst "stores",← dropFirst "calls",← dropFirst "reads",
       accepts rows p (Callbacks.renderEvidence (fields ++ [("forced",.bool true)]))]
    unless air do
      let flipped := rows.map fun r => if r.loc == last.row.loc then
        {r with op := .test (.bin .ne (.read 24006) (.lit 0)) ⟨last.scene,last.target⟩}
        else r
      expect "Kanon music equality" (accepts rows p raw)
        [accepts flipped p raw,accepts rows (← compile flipped) raw]
      expect "audio activation and request" (accepts rows p raw)
        [← dropFirst "audioStores",← dropFirst "tracks",← dropFirst "audioLayout",
         replace "stores" (Lean.toJson ((Callbacks.stores false).erase 0x357515))]

open Lean in
private def persistenceBoundary : Except String Unit := do
  -- Minimal Kanon inventory with both required clear writes and exits.
  let code : Array Row := #[
    ⟨⟨"seen401",340340⟩,.set 12001 (.lit 1),340446⟩,⟨⟨"seen401",340446⟩,.returnmenu,340452⟩,
    ⟨⟨"seen288",385812⟩,.set 12002 (.lit 1),385918⟩,⟨⟨"seen288",385918⟩,.returnmenu,385924⟩]
  let vm := Json.mkObj [("sha256",toJson "test"),("build",toJson 1)]
  let audit := ["roots","incomingCallsOrTransfers","literalKeys","tests","copies","grants"].foldl
    (fun j k => j.setObjVal! k (.arr #[])) vm
  let audit := audit.setObjVal! "writes" (.arr #[
    .arr #[toJson "seen401+340340",toJson 12001,toJson 1],
    .arr #[toJson "seen288+385812",toJson 12002,toJson 1]])
  let check := fun (j : Json) (tags : List String) =>
    (Persistence.verify false vm (j.setObjVal! "gaps" (toJson tags)) code ⟨#[],#[],#[],#[]⟩).isOk
  let required := ["nativeRefinement","diskPersistence","reloadPrecedence","steamGrant"]
  let extra := ["titleAdmission","nativeReset","opaqueOpcodeEffects","galleryMusicCompletion","unknown"]
  expect "external persistence boundaries" (check audit required)
    (extra.map (fun tag => check audit (required ++ [tag])) ++
     required.map (fun tag => check audit (required.erase tag)) ++
     [check (audit.setObjVal! "writes" (.arr #[])) required,
      check audit required.reverse,check audit ("steamGrant" :: required),
      check (audit.setObjVal! "grants" (.arr #[toJson (1,"ACHIEVEMENT_001")])) required])

open Lean in
private def savePoints : Except String Unit := do
  let p ← compile (source .eq)
  let graph : Graph := ⟨rows,#[⟨"s",0,0,0⟩],#[],#[]⟩
  let futures : Array Guidance.Future := #[⟨#["s+30","s+40"],#[]⟩,⟨#["s+30"],#[]⟩,⟨#["s+40"],#[]⟩]
  let derive := Saves.derive p graph false #[] futures #[]
  let scope := Json.mkObj [("kind",.str "episode"),("entry",.str "s")]
  let target := Json.mkObj [("kind",.str "exit"),("id",.str "s+30")]
  let base := [("at",Json.str "s+10"),("scope",scope),("timing",.str "beforeAnswer")]
  let resume := Json.mkObj (base ++ [("kind",.str "resume"),("goal",target)])
  let compare := fun axis goals => Json.mkObj (base ++ [("kind",.str "compare"),
    ("dimension",.str axis),("goals",.arr goals)])
  let one := fun intent => derive (Json.mkObj [("save",intent)])
  let saves ← one resume
  let expected := Json.mkObj [("kind",.str "resume"),("menu",.str "s+10"),
    ("rows",toJson #[0]),("exits",toJson #["s+30"])]
  expect "save intent" (saves == #[expected] && (one (compare "exits" #[target])).isOk)
    [(one (resume.setObjVal! "timing" (.str "afterAnswer"))).isOk,
     (one (resume.setObjVal! "goal" (target.setObjVal! "id" (.str "absent")))).isOk,
     (one (resume.setObjVal! "scope" (scope.setObjVal! "entry" (.str "other")))).isOk,
     (derive (Json.mkObj [("first",resume),("second",resume)])).isOk,
     (one (compare "carry" #[])).isOk,(one (compare "carry" #[target])).isOk,
     (one (compare "events" #[target])).isOk,(one (compare "exits" #[target,target])).isOk]
  let facts := Json.mkObj [("saves",.arr saves)]
  let check := fun save ids =>
    let fork := Json.mkObj [("fact",Json.mkObj [("kind",.str "fork")]),
      ("scope",Json.mkObj [("kind",.str "rows"),("rows",toJson (ids : Array Nat))])]
    let menu := Json.mkObj [("details",.arr #[fork])]
    (Published.checkSaves facts (Json.mkObj [("saves",.arr #[save])]) (Std.HashMap.empty.insert "s+10" menu)).isOk
  expect "resume scope" (check expected #[0])
    [check expected #[1],check (expected.setObjVal! "exits" (toJson #["s+40"])) #[0]]

private def clearJourneys : Except String Unit := do
  let roots := (Array.range 4).map fun h => Root.mk "seen050" h 0 0
  let g : Graph := ⟨#[⟨"seen050+0",#[1,2,3]⟩,⟨Kanon.mai.exit,#[]⟩,
    ⟨Kanon.nayuki.exit,#[]⟩,⟨Kanon.sayuri,#[]⟩],roots,#[0,0,0,0],#[]⟩
  let program := fun value => Compiled.mk #[
    #[⟨0,.menu 7 3⟩,⟨10,.test (.read 7) ⟨1,0⟩⟩,
      ⟨20,.test (.bin .ne (.read 7) (.lit 1)) ⟨2,0⟩⟩,⟨30,.jump ⟨3,0⟩⟩],
    #[⟨385812,.set 12002 (.lit value)⟩,⟨385918,.returnmenu⟩],
    #[⟨340340,.set 12001 (.lit 1)⟩,⟨340446,.returnmenu⟩],
    #[⟨235764,.returnmenu⟩]] #["seen050","seen288","seen401","seen248"]
  let p := program 1
  let lost := program 0
  expect "exit write inventory" (Persistence.inventory p g false) [Persistence.inventory lost g false]
  let journeys := fun code graph => (Unlock.checkJourneys code graph false).isOk
  expect "cross-run clear and re-entry" (journeys p g)
    [journeys lost g,journeys p {g with roots := roots.swapIfInBounds 1 2}]
  -- MultiRun.check enumerates fixed clear slots. Its graph supplies only exit names.
  Unlock.MultiRun.check false g
  let rule := fun k => Unlock.MultiRun.clearRule false ⟨Kanon.mai.exit,false⟩ k 1
  expect "only persistent slots can carry clears" (rule 12002) [rule 6002]

open Lean in
private def terminalChecks : Except String Unit := do
  let exit := Json.mkObj [("exitId",toJson 2),("marker",.null)]
  let nodes := Json.mkObj [("s+30",exit)]
  let closure := Json.mkObj [("exits",Json.mkObj [("s+30",.null)]),("missing_exits",.arr #[]),
    ("menus",toJson 0),("options",toJson 0),("missing_menus",.arr #[])]
  let audit := Json.mkObj [("markers",.arr #[])]
  let vm := Json.mkObj [("markers",.arr #[]),("opcodes",Json.mkObj [("0x17a",toJson 0)]),
    ("program",.arr #[.arr #[.str "s",toJson 30,.str "exit",toJson 2]]),("with_carry",closure)]
  let g : Graph := ⟨#[⟨"s+30",#[]⟩],#[⟨"s",0,0,0⟩],#[0],#[]⟩
  let check := fun ns => (Terminals.verify false vm ns audit #[⟨⟨"s",30⟩,.returnmenu,35⟩] g).isOk
  let change := fun key => check (nodes.setObjVal! "s+30" (exit.setObjVal! key (toJson 1)))
  expect "EXIT operand and marker binding" (check nodes) [change "exitId",change "marker"]

private def titleDispatch : Except String Unit := do
  let p : Compiled := ⟨#[#[⟨0,.test (.read 12019) ⟨0,2⟩⟩,⟨10,.returnmenu⟩,
    ⟨20,.returnmenu⟩]],#["seen163"]⟩
  let leaves : Rows := #[⟨"seen163+20",#[]⟩,⟨"seen163+10",#[]⟩]
  let roots := (Array.range 2).map fun h => Root.mk "seen163" h 0 h
  let dispatch := fun rs => (Dispatch.certify p ⟨leaves,rs,#[],#[]⟩ true #[] .null #[]).isOk
  expect "bird history dispatch" (dispatch roots)
    [dispatch (roots.modify 1 fun r => {r with row := 0})]
  let saved := [12015,12021,12041,12019].foldl (fun (s : Store) k => s.write k 1) {}
  let chain := fun on => (Air.chain p leaves unrestricted 0 0 on #[0] 0 "seen241+415282").eval saved
  expect "heard DREAM selects bird continuation" (chain 1) [chain 0]
  let deny := fun pass => Air.bird p (Guard.index [arm "seen163+0" pass]) leaves 0 1 1
  expect "bird guard exclusion" (deny false) [deny true]
  let tests := (Array.range 6).map fun i =>
    Instr.mk i (.test (.bin .ne (.read 6003) (.lit i)) ⟨0,7+2*i⟩)
  let awards := (Array.range 6).flatMap fun i =>
    #[Instr.mk (7+2*i) (.set 6003 (.lit (i+1))),⟨8+2*i,.ret⟩]
  let routine := tests.push ⟨6,.ret⟩ ++ awards
  let measured := fun code => (Kanon.measurements ⟨#[code],#["seen500"]⟩ #[] #[]).isOk
  expect "counter reaches saturation" (measured routine)
    [measured (routine.set! 17 ⟨17,.set 6003 (.lit 5)⟩)]
  let q : Compiled := ⟨#[#[⟨235764,.returnmenu⟩]],#["seen248"]⟩
  let sayuri := fun h score => Kanon.validate q unrestricted #[score] #[⟨Kanon.sayuri,#[]⟩] 0 0 h {}
  expect "Sayuri entry and initial score" (sayuri 2 0) [sayuri 0 0,sayuri 2 1]

private def copyChecks : Except String Unit := do
  let slots := Array.range 69
  let saves := slots.map fun i =>
    let loc := (Dispatch.copySites i).1
    Row.mk loc (.set (12001+i) (.read (1+i))) (loc.pc+14)
  let loads := slots.map fun i =>
    let loc := (Dispatch.copySites i).2
    Row.mk loc (.set (1+i) (.read (12001+i))) (loc.pc+18)
  let code := loads ++ saves
  expect "DREAM copy correspondence" (Dispatch.copyBlocks code)
    [Dispatch.copyBlocks code.pop,
     -- Load index 18 expects .set 19 (.read 12019). Read the next slot instead.
     Dispatch.copyBlocks (code.modify 18 fun r => {r with op := .set 19 (.read 12020)})]

def persistence : Except String Unit := do
  savePoints
  terminalChecks
  titleDispatch
  clearJourneys
  copyChecks
  let bank : Persistence.SystemBank := ⟨2,1⟩
  expect "clear order on failed system read"
    ((bank.startupLoad false).live == 0 && bank.secondLoad false == bank)
    [bank.startupLoad false == bank.secondLoad false,bank.directMerge == bank.startupLoad true]
  let pending := (bank.startupLoad true).midPlay 2
  let cold := pending.flush.crashRestart
  expect "crash before and after snapshot"
    (pending.crashRestart.live == 1 && cold.live == 2 && cold.disk == 2)
    [pending.crashRestart.live == 2,pending.directMerge.flush.crashRestart == cold]
  let reload := fun (f : Persistence.SystemBank × BitVec 8 → BitVec 8 → Persistence.SystemBank × BitVec 8) =>
    let loaded := f (cold,0) 1
    loaded == (cold,1) && loaded.1.flush.crashRestart == cold
  expect "old slot cannot erase a new unlock or revive a clear" (reload Persistence.reloadScenarioSlot)
    [reload (fun p old => (p.1.midPlay old,old)),
     reload (fun p old => (p.1.midPlay (Persistence.mergeByte p.1.live old),old))]
  let w : Row := ⟨⟨"s",20⟩,.set 12002 (.lit 1),30⟩
  let endLoc := Loc.mk "s" 44
  let exit : Row := ⟨endLoc,.returnmenu,52⟩
  let code := fun dst => #[Row.mk ⟨"s",0⟩ (.test (.read 1) ⟨"s",dst⟩) 10,w,exit]
  let claims := fun dst => Persistence.clearWrite (code dst) endLoc w 12002
  expect "early title bypasses the clear" (claims 20) [claims 44,claims 30]
  let marked := fun dst => Persistence.cut (code dst) ⟨"s",30⟩ 44
  expect "jump into marker tail" (marked 30) [marked 38,marked 44]
  let call : Row := ⟨⟨"s",0⟩,.call ⟨"other",0⟩,38⟩
  expect "saved return bypasses marker" (Persistence.cut #[w,exit] ⟨"s",30⟩ 44)
    [Persistence.cut #[call,exit] ⟨"s",30⟩ 44]
  let saved := [12015,12021,12041,12019].foldl (fun (s : Store) k => s.write k 1) {}
  let projected := Replay.project saved
  let sameRecord := fun s t => Unlock.linked "seen241+415282" s t true
  expect "exact DREAM record" (sameRecord (some saved) projected)
    [sameRecord none projected,sameRecord (some saved) (projected.write 12019 0),
     sameRecord (some saved) (projected.write 12061 1),sameRecord (some saved) (projected.write 12069 1),
     Unlock.linked "seen241+354840" (some saved) projected true,
     Unlock.linked "seen241+415282" (some saved) projected false,
     sameRecord (some {}) (Replay.project {})]
  let kept := fun s => Unlock.restart s == Kanon.initial 2
  expect "missing Mai clear or unrelated history" (kept ((Kanon.initial 2).write 6005 19))
    [kept (Kanon.initial 0),kept (Kanon.initial 1)]
  let silent := fun op =>
    Persistence.common #[#[⟨0,op⟩,⟨1,.returnmenu⟩]] ⟨0,0⟩ ⟨0,1⟩ == some ⟨0,1⟩
  expect "System arms rejoin before writing" (silent (.jump ⟨0,1⟩))
    [silent (.jump ⟨0,0⟩),silent (.set 10 (.lit 1))]
  let tail := Persistence.expectedWrites true "seen420+355798"
  expect "Last write after repeated clear" (Persistence.applyWrites 12077 0 tail == 1)
    [Persistence.applyWrites 12077 0 tail.dropLast == 1,Persistence.applyWrites 12077 1 [] == 0]
  let safe := Persistence.literalOnly true
  expect "Unlogged writes to clear slots" (safe (.set 12015 (.read 15)) && safe (.set 12077 (.lit 0)))
    [safe (.set 12077 (.read 15)),safe (.menu 12077 2),Persistence.literalOnly false (.set 12001 (.read 1))]
  persistenceBoundary

end Checks
