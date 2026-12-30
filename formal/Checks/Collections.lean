import Checks.Common
import KeyGuides.AchievementProtocol
import KeyGuides.DebugAccess
import KeyGuides.Event

namespace Checks
open KeyGuides KeyGuides.Reduction

open Lean in
def eventChecks (p : Compiled) (g : Graph) (seen : Replay.Seen) (windows : Array Sibling.RawWindow)
    (extra : Array Sibling.Window) (rows : Array Row) (cmds : List Gallery.Command)
    (bindings events : Json) : Except String Unit := do
  let derive := Event.derive p g false seen windows extra rows cmds bindings
  let _ ← derive events
  let items ← events.getArr?
  let some i := items.findIdx? (·.getObjValD "id" == .str "second-taiyaki")
    | throw "Missing second taiyaki"
  let change := fun key value => (derive (.arr (items.modify i (·.setObjVal! key value)))).isOk
  if change "pick" (toJson ("seen080+156498",1)) then throw "Accepted reversed event answer"
  let identity ← items[i]!.getObjVal? "identity"
  let serial ← (identity.getObjValD "serial").getNat?
  if change "identity" (identity.setObjVal! "serial" (toJson (serial+1))) then
    throw "Accepted wrong event serial"

def galleryAndFrame : Except String Unit := do
  let calls := (Gallery.taskInventory true).2
  let accepts := fun (entries : List Gallery.TaskCall) =>
    (Gallery.checkTaskCalls calls (Lean.Json.mkObj [("taskCalls",Lean.toJson entries)])).toOption.isSome
  expect "gallery task inventory" (accepts calls)
    [accepts (calls.drop 1),accepts (calls.modify (fun c => {c with task := ""}) 0)]
  let some start := calls.find? (fun c => c.key == 7 && c.args == [1])
    | throw "Missing EventScroll start"
  let covered := fun stop => Gallery.witnessedTasks calls [(⟨start.scene,start.pc⟩,stop)] == [start]
  expect "whole task record" (covered start.after) [covered (start.after-1)]
  let grid := Gallery.expandSlots [[1127,1128,1130]] [-1]
  let cg := Gallery.indices [1127,1128,1129,1130] grid
  let eligible := fun pages => Gallery.airEligible pages cg
  expect "all grouped variants and four AIR pages"
    (eligible 4 (fun _ => true)) [eligible 4 (· == 0),eligible 3 (fun _ => true),eligible 4 (· != 3)]
  for (kind,id,n,pages) in [(Gallery.Collection.kanonGallery,12,141,5),
      (.kanonMusic,13,22,0),(.airGallery,13,123,4),(.airMusic,14,28,0)] do
    let accepts := fun count => Gallery.request kind id count (List.range n)
    expect "complete collection" (accepts pages (fun _ => true))
      [accepts pages (· != n-1),accepts (pages+1) (fun _ => true),
       Gallery.request kind (id+1) pages (List.range n) (fun _ => true),
       Gallery.request kind id pages (List.range (n-1)) (fun _ => true)]
  for (air,n,cgStart,musicStart) in [(true,12,37,291),(false,1,25,279)] do
    let bytes := Array.mkArray (musicStart+125) (0 : UInt8)
    let bytes := (bytes.set! 4 (UInt8.ofNat n)).set! (8+n) (if air then 1 else 0)
    let bytes := (bytes.set! (cgStart-4) 250).set! (musicStart-4) 125
    let bytes := ((bytes.set! 8 1).set! cgStart 128).set! musicStart 2
    let read := Gallery.decodeBanks air true
    expect "decoded bank bounds" ((read bytes).any fun b =>
      Gallery.bit b.flags 0 && Gallery.bit b.cg 7 && !Gallery.bit b.cg 0 && Gallery.bit b.music 1)
      [(read bytes.pop).isSome,(read (bytes.extract 0 (cgStart+249))).isSome,
       (read (bytes.set! (musicStart-3) 1)).isSome]
  let program : Program := #[#[⟨0,.menu 7 2⟩,⟨1,.set 8 (.bin .add (.lit 1) (.read 9))⟩,
    ⟨2,.test (.read 24007) ⟨0,3⟩⟩]]
  let check := Persistence.Opcode.check program [7,8,9,24007]
  expect "planner setter collision" (check [26003])
    ([7,8,9,24007].map fun k => check [k])
  expect "End roll +8 state guards" (Gallery.callback995 50 && Gallery.callbackKanon 101)
    [Gallery.callback995 101,Gallery.callbackKanon 100]
  let type2 := fun (id : UInt16) => if id == 1142 then 142 else if id == 1162 then 162 else 0
  let cg995 := fun gate word => Gallery.cg995 true gate word type2
  expect "995 bit 141 and gate reset"
    (cg995 0 0 142 == (true,0) && cg995 1 0 142 == (false,0) &&
      Gallery.cg995 false 1 0 type2 142 == (false,1))
    [(cg995 0 1162 162).1,(cg995 1 0 142).1,(cg995 0 0 141).1]
  let write := Gallery.writesTarget
  expect "Sampled task writes"
    (write 25 (.roll900 0) && write 26 .roll995Initial && write 26 (.roll995Dispatch 102) &&
      write 162 (.eventScroll type2) && write 21 (.kanonEndRoll 100))
    [write 25 (.roll900 (-1)),write 26 (.roll995Dispatch 101),
     write 161 (.eventScroll type2),write 21 (.kanonEndRoll 101)]

open TaskOutcomes TaskLifecycle in
def outcomeChecks (air : Bool) (d : DirectCollections.Data) (cs : List Gallery.TaskCall)
    (spans : DirectCollections.Spans) (raw : String) : Except String Unit := do
  let e : TaskOutcomes.Evidence ← Lean.Json.parse raw >>= Lean.fromJson?
  let check := fun data sites trace text evidence =>
    (TaskOutcomes.verify air data sites trace text evidence).isOk
  let accept := fun a => check d cs spans (TaskOutcomes.canonical a) a
  let some c := cs.head? | throw "No task anchors"
  let corrupt := fun (sites : Sites) => sites.modify (fun (site,value) => (site,value+1)) 0
  expect "Task acquisition evidence" (check d cs spans (raw.replace "\n" "\r\n") e)
    [check d cs spans (raw ++ " ") e,accept {e with rows := corrupt e.rows},
     accept {e with calls := e.calls.modify (fun (r,v) => (r+1,v)) 0},
     accept {e with operands := corrupt e.operands},accept {e with loads := corrupt e.loads},
     accept {e with limits := e.limits.set 1 20},accept {e with guards := corrupt e.guards},
     accept {e with switch := e.switch.set 4 (e.switch[3]?.getD 0)},
     check d ({c with pc := c.pc+1} :: cs.tail) spans raw e,
     check d cs (spans.filter fun span => !c.covers span) raw e,
     check {d with tracks := d.tracks.reverse} cs spans raw e]
  for row in e.rows do
    if accept {e with rows := e.rows.erase row} then throw "Accepted missing task resource"
  let blank : DirectCollections.State := ⟨fun _ => false,fun _ => false,{},fun _ => false,0⟩
  let x : Tables := ⟨0,fun id => DirectCollections.lookup d id.toNat,1000⟩
  let ready : Tick := {ready := true}
  let skip : Tick := {ready := true, signals := {input := {mask := true}}}
  let full : Tick := {ready := true, fadeLevel := 255}
  let run := fun (call : Gallery.TaskCall) (p : Run) => outcomes air call p x blank
  let endAt := fun call ticks => workerAfter air call (initial air call) ticks
  if air then
    let wrong := d.reverse.map fun r =>
      if r.base == 1001 then {r with indices := r.indices.set 141 142} else r
    if check {d with reverse := wrong} cs spans raw e then throw "Accepted type 2 result 143"
    let some roll := cs.find? (·.key == 3) | throw "Missing 995"
    let some scroll := cs.find? (·.key == 7) | throw "Missing scroll"
    let early : Run := {ticks := [skip,skip], first := 25}
    let complete : Run := {ticks := List.replicate 12 ready}
    let cancelled : Run := {ticks := [skip,skip,skip,skip,skip]}
    let gate := {blank with gate := 1}
    let blocked := outcomes air roll cancelled x gate
    let redirected := outcomes air roll complete {x with aliasWord := 1162} blank
    let event := outcomes air scroll {ticks := [skip]} {x with aliasWord := 1142} gate
    expect "995 terminal paths"
      (endAt roll complete.ticks == .draining false && endAt roll cancelled.ticks == .draining true)
      [endAt roll early.ticks == .draining true,endAt roll (List.replicate 4 skip) == .draining true]
    expect "Scroll and 995 gates"
      (event.cg 161 && event.gate == 1 && (run scroll {}).cg 161 &&
       blocked.gate == 0 && redirected.cg 161 && (run roll complete).cg 141 &&
       (run roll cancelled).cg 141 && (run roll cancelled).music 25 &&
       (run roll {}).music 25 && (run roll {cancelled with first := 25}).music 25 &&
       (run roll {cancelled with mode := 1,audioReturned := false}).cg 141)
      [blocked.cg 141,redirected.cg 141,event.cg 141,(run roll early).music 25,
       (run roll early).cg 141,(run roll {complete with audioReturned := false}).cg 141,
       (outcomes air roll complete {x with limit := 141} blank).cg 141,
       (outcomes air roll complete {x with type2 := fun _ => 143} blank).cg 141,
       (outcomes air scroll complete {x with limit := 161} blank).cg 161,
       (run scroll {scheduled := false}).cg 161,(run roll {entry := {inhibit := true}}).music 25,
       cs.any fun a => a.key == 7 && a.args != [1] && (run a {entry := {object := true}}).cg 161]
    for a in cs.filter (·.key == 4) do
      let music := fun p => (run a p).music 24
      expect "900 terminal paths"
        (endAt a [skip,skip] == .draining true && endAt a (List.replicate 83 ready) == .draining false)
        [endAt a [skip] == .draining true]
      expect "900 signed prologue"
        (music {ticks := [ready,skip]} && music {ticks := List.replicate 83 ready} &&
          music {first := 24} && music {mode := 1,audioReturned := false})
        [music {signed900 := -1},music {first := 24,second := 24},
         music {first := 24,mode := 1},music {first := 24,audioReturned := false},music {scheduled := false}]
  else
    for a in cs do
      let music := fun p => (run a p).music 20
      let prelude := if a.args == [0] then 0 else 101
      expect "Kanon fade and tail"
        (endAt a [skip,skip] == .roll ⟨.kanon,prelude⟩ &&
         endAt a [skip,skip,full] == .roll ⟨.tail,0⟩ &&
         endAt a [full,ready,skip] == .roll ⟨.tail,2⟩ &&
         endAt a (List.replicate 7 ready) == .draining false)
        [endAt a [skip] == .roll ⟨.tail,0⟩]
      expect "Kanon initial arm before skip"
        (music {ticks := [skip,skip,full,skip]} && music {ticks := List.replicate 7 ready} &&
         music {ticks := [ready],mode := 1,audioReturned := false})
        [music {ticks := [full,ready]},music {ticks := [ready],first := 20},
         music {ticks := [ready],scheduled := false},music {ticks := [{}]}]

open TaskLifecycle in
def taskChecks (air : Bool) (raw : String) (gallery : List Gallery.TaskCall) : Except String Unit := do
  let a : Inventory ← Lean.Json.parse raw >>= Lean.fromJson?
  let accept := fun x => (TaskLifecycle.verify air (canonical x) gallery x).isOk
  let change := fun f => accept {a with calls := a.calls.map f}
  let missing := fun k => accept {a with calls := a.calls.eraseP (·.key == k)}
  let roll := if air then 4 else 12
  expect "Task dispatch and signed guards"
    (TaskLifecycle.verify air ((canonical a).replace "\n" "\r\n") gallery a).isOk
    [(TaskLifecycle.verify air (raw ++ " ") gallery a).isOk,
     (TaskLifecycle.verify air raw gallery.tail a).isOk,
     accept {a with calls := a.calls.tail}, missing roll, missing (if air then 7 else 2),
     accept {a with dispatch := a.dispatch+1},
     accept {a with handlers := a.handlers.map fun h => h.set 3 (h[3]?.getD 0 + 1)},
     accept {a with tails := a.tails.reverse},
     accept {a with stores := a.stores.map fun (i,v) => (i,if v < 0 then 4294967295 else v)},
     accept {a with signed := [a.signed.headD 0,0xddc,0x72]},
     accept {a with signed := a.signed.set 1 0xdd8},
     change fun c => {c with key := 0},
     change fun c => if c.key == (if air then 6 else 2) then
       {c with pc := c.pc + 2, after := c.after + 2} else c,
     change fun c => {c with opcode := 0x7c},
     change fun c => if c.key == roll && c.args == (if air then [2] else [1,4000]) then
       {c with args := if air then [0] else [1,3999]} else c,
     change fun c => if c.key == (if air then 7 else 12) && c.args == [0] then
       {c with args := [1]} else c]
  let some c := gallery.head? | throw "Missing task anchor"
  let stall : Entry := {poll := Persistence.Retry.taskPoll}
  let dispatch := enter air c.key c.args
  let busyResult := dispatch {stall with poll := {stall.poll with d34 := 0}}
  expect "Occupied task return"
    (dispatch stall == .retry && nextPC c (dispatch stall) == c.pc &&
      busyResult == .occupied && nextPC c busyResult == c.after && dispatch {} == .start)
    [dispatch {poll := {}} == .start, dispatch {poll := {task := true, mode := 1}} == .start,
     suspend air c.key stall busyResult, dispatch stall == .start]
  let event := fun n obj => enter true 7 [n] {object := obj}
  expect "Scroll controls" (event 1 false == .start && event 2 true == .update &&
    event 0 true == .cleanup) [event 2 false == .update,event 3 true == .start,event 0 false == .start]
  let moji := fun args p => enter false 2 args {poll := p}
  let ready : Persistence.Retry.Poll := {task := true}
  expect "Moji control paths" (moji [1,0] ready == .start && moji [] ready == .cleanup &&
    moji [-1] {ready with d34 := 2} == .retry && moji [-1] ready == .update)
    [moji [] {ready with d34 := 2} == .retry, moji [1,0] {ready with entryReady := false} == .start]
  let finish : Tick := {atFinalWait := true, ready := true}
  let inputWait : Tick := {atFinalWait := true, input92ef0 := true}
  expect "Worker return versus scheduler stop"
    (kanonWorker 2 finish == .draining false && kanonWorker 7 inputWait == .draining true &&
     kanonWorker 13 {finish with stopped := true} == .draining true)
    [kanonWorker 2 inputWait == .draining true, kanonWorker 6 finish == .draining false,
     kanonWorker 13 finish == .draining false]
  let force : Signals := {forced := true}
  expect "Worker and callback scope" (auxiliaryCallback true 6 force == .stop &&
    auxiliaryCallback true 7 {ownerReady := true,input := {mask := true}} == .broadcast &&
    tick air c {cleanupDone := true} (.draining true) == .idle)
    [auxiliaryCallback false 2 force == .stop, auxiliaryCallback true 7 force == .stop,
     tick air c {} .queued == .running, tick air c {} (.draining false) == .idle]
  let skip := fun phase s => step ⟨phase,s⟩ {mask := true} false
  expect "Roll schedule"
    (skip .air900 1 == .cancel && skip .air900 0 == .wait &&
     stateAfter ⟨.air900,1⟩ (skip .air900 1) == -1 &&
     advance ⟨.air900,-1⟩ == .release && advance ⟨.air900,81⟩ == .finish &&
     skip .air995 50 == .cancel && skip .kanon 101 == .fade &&
     skip .tail 1 == .advance ⟨.tail,2⟩ &&
     (kanonStart 0 4000).1.state == 102 && kanonStart 1 4000 == (⟨.kanon,100⟩,4000))
    [skip .air900 (-1) == .cancel, skip .air995 51 == .cancel, skip .air995 102 == .cancel,
     resumeRoll ⟨.kanon,101⟩ {fadeLevel := 255} == .idle,
     skipAfterBroadcast {ownerReady := true,input := {mask := true},reg26013 := 1},
     step ⟨.kanon,101⟩ {mask := true,childBlocked := true} false == .fade,
     skip .kanon 100 == .fade, skip .kanon 102 == .fade, skip .tail 2 == .advance ⟨.tail,2⟩,
     step ⟨.air900,1⟩ {mask := true, fadeBusy := true} false == .cancel,
     (kanonStart 0 4000).2 == 4000, advance ⟨.air900,1⟩ == .advance ⟨.air900,2⟩]

open AchievementProtocol in
def achievementChecks (air : Bool) (rows : Array Row) (vm native : Lean.Json)
    (e : Eligibility.Report) (raw : String) : Except String Unit := do
  let check := AchievementProtocol.verify air rows vm native e
  let verified ← check raw
  let r := verified.val
  let changed := fun x => (check (render x)).isOk
  let some (scene,pc,k) := r.markers.head? | throw "Missing story marker"
  let some (site,key) := r.collections.head? | throw "Missing gallery request"
  expect "Achievement evidence" (check ((render r).replace "\n" "\r\n")).isOk
    [(check (raw ++ " ")).isOk, changed {r with markers := r.markers.tail},
     changed {r with markers := (scene,pc+1,k) :: r.markers.tail},
     changed {r with markers := (scene,pc,0) :: r.markers.tail},
     changed {r with collections := r.collections.tail},
     changed {r with collections := (site,key-1) :: r.collections.tail},
     changed {r with ready := 0}, changed {r with output := 0}, changed {r with stride := 0},
     changed {r with count := limit air}, changed {r with first := 0}, changed {r with completion := 1},
     changed {r with setter := r.setter+1}, changed {r with handler := 0}, changed {r with loop := 0},
     changed {r with callers := 0 :: r.callers},
     (AchievementProtocol.verify air rows vm native {e with checks := e.checks.tail} raw).isOk,
     (AchievementProtocol.verify air rows (vm.setObjVal! "markers" .null) native e raw).isOk,
     (AchievementProtocol.verify air rows vm (native.setObjVal! "trophies" .null) e raw).isOk]
  let cold : AchievementProtocol.State := ⟨false,fun _ => false⟩
  let ready := callback air true 1 cold accepting
  let n := if air then 14 else 13
  let all := (List.range' 1 n).map (fun i => Call.get i true (some true))
  let complete := [Call.set 1 true,.store true] ++ all ++ [.set 0 true,.store true]
  let repeatRun := run air ready.state [(1,accepting),(1,accepting)]
  expect "Stats callback and repeats"
    ((Call.set 0 true).keyName == some "ACHIEVEMENT_000" &&
     (Call.get n true none).keyName == some (if air then "ACHIEVEMENT_014" else "ACHIEVEMENT_013") &&
     ready.calls == Call.get 0 true (some true) :: all &&
     repeatRun.map Result.calls == [complete,complete] &&
     (request air cold accepting 1).calls.isEmpty &&
     (request air ready.state accepting (-1)).calls == complete.drop 2 &&
     (request air ready.state accepting (n+1 : Nat)).calls == complete.drop 2)
    [(callback air false 1 cold accepting).state.ready,(callback air true 2 cold accepting).state.ready,
     (request air cold accepting 1).state.bytes 1]
  let bad : Replies := ⟨fun _ => (false,none),fun _ => false,fun _ => false⟩
  let stale := request air ready.state bad 1
  let empty := request air {cold with ready := true} bad 1
  expect "Ignored API returns and retained bytes"
    (stale.calls == [Call.set 1 false,.store false] ++
      (List.range' 1 n).map (fun i => Call.get i false none) ++ [.set 0 false,.store false] &&
     empty.calls == [.set 1 false,.store false,.get 1 false none])
    [empty.state.bytes 1,empty.calls.contains (.set 0 false)]
  let firstReply := {bad with get := fun j => (false,some (j != 2))}
  let retryCalls := (run air ready.state [(1,firstReply),(1,bad),(1,accepting)]).map Result.calls
  expect "Requery after a partial failure"
    (retryCalls == [[.set 1 false,.store false,.get 1 false (some true),.get 2 false (some false)],
      [.set 1 false,.store false,.get 1 false none,.get 2 false none],complete])
    [(request air ready.state firstReply 1).state.bytes 2]
  for i in [1,3,n] do
    let replies := {accepting with get := fun j => (true,some (j < i))}
    let stop := request air ready.state replies 1
    expect "First false output"
      (stop.calls == [Call.set 1 true,.store true] ++ all.take (i-1) ++ [.get i true (some false)] &&
       stop.state.bytes 0 && (i == n || stop.state.bytes (i+1)))
      [stop.state.bytes i,stop.calls.contains (.set 0 true)]

open DebugAccess in
def debugChecks (air : Bool) (rows : Array Row) (p : Compiled) (g : Graph)
    (e : Lean.Json) (eligibility raw : String) : Except String Unit := do
  let src ← Eligibility.readSource e
  let r ← Eligibility.verify air src eligibility
  let check := DebugAccess.verify air rows p g src r
  let a := (← check raw).val
  let forged := fun x => (check (Admission.render (x : Evidence))).isOk
  let change := fun i f => forged {a with blocks := a.blocks.modify f i}
  let control := fun i f => forged {a with flow := a.flow.modify f i}
  let start := if air then 1 else 0
  let swapped := (a.flow.modify (fun xs => xs.set 4 2) (start+9)).modify
    (fun xs => xs.set 4 1) (start+12)
  let transfer := fun op => (DebugAccess.verify air
    (rows.modify 0 (fun row => {row with op})) p g src r raw).isOk
  expect "Debug evidence and admission" (check (raw.replace "\r\n" "\n" |>.replace "\n" "\r\n")).isOk
    [(check (raw ++ " ")).isOk,forged {a with key := a.key+1},
     forged {a with guards := a.guards.set 3 121},forged {a with loads := a.loads.reverse},
     forged {a with counter := a.counter+4},forged {a with zeros := a.zeros.tail},
     forged {a with ones := a.zeros},forged {a with stores := a.stores.tail},
     change 0 List.tail, change 1 (fun xs => xs.set 1 1001),
     change 2 List.tail, change 3 (fun xs => xs.set 0 100002),
     control (start+1) (fun xs => xs.set 3 22002),
     forged {a with flow := swapped},
     control (start+10) (fun xs => xs.set 3 0),
     transfer (.jump ⟨"_varset",0⟩),transfer (.call ⟨"_task",0⟩)]
  let press := fun gate key msg => keyStep gate 0 ⟨msg,key⟩
  expect "F11 gate and override comparisons"
    (press 1 122 256 == 1 && keyStep 3 3 ⟨256,122⟩ == 0 &&
     exactOne 1 && nonzero 1 && nonzero 2)
    [exactOne 0,nonzero 0,exactOne 2,press 2 122 256 != 0,press 1 121 256 != 0,
     press 1 122 260 != 0]
  let s : DirectCollections.State := ⟨(· == 1),(· == 0),{},fun _ => false,1⟩
  let play := fun menu input => DebugAccess.run air src.data a menu input s
  expect "Independent varset exits"
    ((play .cg 3).cg 1 && (play .music 3).music 0 && (play .cg 2).cg 2 &&
      (play .music 2).music 1 && (play .cg 2).gate == 0 &&
      (play .flags 3).assign30003 == (if air then some 1 else none))
    [(play .cg 1).cg 1,(play .music 1).music 0,(play .cg 2).cg 0,
     (play .cg 3).cg 2,(play .music 3).music 1,(play .flags 3).flags.isSome]

open Eligibility in
def eligibilityChecks (air : Bool) (e : Lean.Json) (raw : String) : Except String Unit := do
  let src ← readSource e
  let r : Report ← Lean.Json.parse raw >>= Lean.fromJson?
  let accept := fun text => (Eligibility.verify air src text).isOk
  let changed := fun x => accept (Eligibility.render x)
  let some page := r.pages.head? | throw "Missing page"
  let some group := r.groups.head? | throw "Missing group"
  let some flags := r.flags.head? | throw "Missing flags"
  let mutate := fun row col =>
    let check := r.checks[row]?.getD []
    changed {r with checks := r.checks.set row (check.set col 0)}
  let other := {src with data := {src.data with grid := src.data.grid.tail}}
  expect "Native eligibility bindings" (accept raw && accept ((Eligibility.render r).replace "\n" "\r\n"))
    [accept (raw ++ " "),changed {r with pages := r.pages.dropLast},
     changed {r with pages := r.pages.set 0 (page.set 0 0)},
     changed {r with groups := r.groups.set 0 group.tail},
     changed {r with flags := r.flags.set 0 (flags.set 0 (-1))},
     changed {r with counts := r.counts.set 0 1},changed {r with total := r.total+1},
     changed {r with rows := r.rows.set 1 0},changed {r with rows := r.rows.set 1 (-1)},
     changed {r with gate := r.gate.tail},changed {r with music := r.music.set 9 0},
     mutate 0 0,mutate 0 1,mutate 1 2,mutate 1 10,mutate 0 11,mutate 1 12,
     (Eligibility.verify air other raw).isOk]
  let allBits := fun _ : Nat => true
  let noBits := fun _ : Nat => false
  let pages := cgRows r src.data.cg.length
  let gallery := galleryTask air pages
  let opened := ({} : Store).write 12079 1
  let some second := flags[1]? | throw "Missing second variant"
  let omitted := fun i => i != second.toNat
  let invalid := cgRows {r with flags := r.flags.set 0 (flags.set 0 (-1))} src.data.cg.length
  expect "Gallery variants and page gate"
    (gallery opened 0 allBits && gallery {} 1 allBits && gallery {} 2 allBits == !air &&
     group.length > 1 && missingRows pages.flatten omitted == 1 &&
     missingRows invalid.flatten allBits == 1 &&
     (if air then (pages.take 3).flatten.length == 95 && full (pages.take 3).flatten allBits else true))
    [gallery opened 0 omitted,gallery {} 1 omitted,galleryTask air invalid opened 1 allBits,
     air && gallery {} 0 allBits]
  let sample := fun current => tracks [0,0,-1,100002] current 100000 2
  let task := musicTask (tracks r.rows 0 100000 src.data.count)
  expect "Music row selection and percentage"
    (sample 100001 == [some 0,some 1] && sample 0 == [none,some 1] &&
     task 0 allBits && task 1 noBits && task 0 (· != 23) &&
     [123,141,28,27,22].map (fun n => percentage n 1) ==
       [some 99,some 99,some 96,some 96,some 95] && percentage 0 0 == none)
    [musicTask (sample 100003) 0 allBits,musicTask (sample 100001) 0 (· != 0),
     task 2 noBits,task 0 (· != 20),air && task 0 (· != 27)]

open JointCollections in
def jointCollectionChecks {rows : Array Row} (idx : Replay.Index rows) (p : Compiled)
    (g : Graph) (x : Input) (globalSpans : DirectCollections.Spans) : Except String Unit := do
  let plan := tapes x.air
  let check := fun input o title ts => (JointCollections.verify idx p g input o title ts).isOk
  let normal := check x 0 (!x.air)
  let some late := plan[5]? | throw "Missing SUMMER or Sayuri"
  -- All the moved calls still have real, globally reachable coordinates.
  -- Neither the early seen241 exit nor seen259 occurs on these tapes.
  let moved := x.calls.map fun c =>
    if x.air then
      if c.key == 7 then {c with scene := "seen241", pc := 277034, after := 277044} else c
    else {c with scene := "seen259", pc := 88, after := 98}
  unless moved.all (fun c => globalSpans.any c.covers) do throw "Missing global control span"
  expect "Joint collection journey" (normal plan)
    [normal plan.dropLast, normal (late :: plan.eraseIdx 5),
     normal (plan.modify (fun t => {t with answers := "9" ++ t.answers.drop 1}) 0),
     check x 1 (!x.air) plan, check {x with calls := moved} 0 (!x.air) plan]
  if x.air then
    if normal (plan.take 5) || normal (plan.eraseIdx 5) then throw "Accepted missing SUMMER"
  else
    -- Without title playback this exact sequence lacks only 100012.
    let story : Tape := ⟨3,"1100001001001111101100101001000011101101001100010100110111"⟩
    expect "Kanon story alternative to title playback"
      (check x 0 false (plan ++ [story])) [check x 0 false plan]

open DirectCollections in
def collectionChecks (air : Bool) (d : DirectCollections.Data) (spans : Spans) (raw : String) :
    Except String Unit := do
  let accept := fun data text => (DirectCollections.verify air data spans text).isOk
  let reencode := fun data => accept data (DirectCollections.canonical air data (titleSites air))
  let some id := (ids d true).head? | throw "Missing direct CG"
  let drop := fun key => {d with cmds := d.cmds.filter (·.resource != key)}
  let corrupt := d.reverse.map fun r =>
    if r.base ≤ id && id-r.base < r.indices.length then
      {r with indices := r.indices.set (id-r.base) (-1)}
    else r
  let wrong := d.cmds.map fun c => if c.resource == id then {c with opcode := 0x6b} else c
  let unpinned := d.cmds.map fun c => if anchor air c then {c with pc := c.pc+1} else c
  expect "Direct inventory and reachable command bindings" (accept d raw)
    [accept d (raw ++ " "),reencode (drop id),reencode (drop 100001),
     reencode {d with cmds := wrong},accept {d with cmds := unpinned} raw,
     accept {d with reverse := corrupt} raw,accept {d with count := d.count-1} raw,
     accept d (DirectCollections.canonical air d (if air then titleSites false else []))]
  let some c := d.cmds.find? (·.resource == id) | throw "Missing image command"
  let some m := d.cmds.find? (anchor air) | throw "Missing direct track"
  let s : DirectCollections.State := ⟨fun i => i == 3,fun i => i == 4,{},fun _ => false,0⟩
  let x : Image := {type2 := fun k => if k == id then 2 else 3,limit := 3}
  let showImage := fun a => display air c a s
  let suppressed := display air c x {s with gate := 1}
  let retry := display air c {x with poll := {busy := true}} {s with gate := 1}
  let redirect := {x with aliasOf := fun _ => 7}
  expect "CG commit, retry, suppression and alias"
    ((showImage x).cg 1 && suppressed.gate == 0 && suppressed.cg 3 &&
     retry.gate == 1 && (showImage redirect).cg 2 &&
     (showImage {redirect with poll := {mode := 1,busy := true}}).cg 1)
    [suppressed.cg 1,(showImage {x with limit := 1}).cg 1,
     (showImage {x with type2 := fun _ => 0}).cg 1,(showImage redirect).cg 1,
     (showImage {x with poll := {busy := true}}).cg 1,
     (showImage {x with poll := {found := false}}).cg 1,
     (showImage {x with poll := {secondary := 8,secondaryFound := false}}).cg 1]
  let i := m.resource-100001
  let hear := fun a => (play m a s).music i
  expect "Track playback eligibility and title bounds"
    (hear {limit := i+1} && (title 12 s).music 11 && (title 11 s).music 4)
    [hear {limit := i},hear {limit := 22,mode := 5,reg26033 := 1},
     hear {limit := 22,current := m.resource,playing := true},(title 11 s).music 11,
     (play {m with opcode := 0x37} {limit := 22} s).music i]

end Checks
