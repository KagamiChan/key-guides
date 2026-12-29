import KeyGuides.AchievementProtocol
import KeyGuides.ExitOperands
import KeyGuides.Reset
import KeyGuides.SecondaryFlags
import KeyGuides.Variants
import KeyGuides.DebugAccess
import KeyGuides.RetryProgress
import KeyGuides.TaskOutcomes
import KeyGuides.AirCompletion
import KeyGuides.Score
import KeyGuides.JointReport
import KeyGuides.Callbacks
import KeyGuides.Admission
import KeyGuides.Opaque
import KeyGuides.Recovery
import KeyGuides.Unlock
import KeyGuides.SkipCauses
import KeyGuides.Published
import KeyGuides.Episode
import KeyGuides.Erasure
import KeyGuides.KanonClosure

namespace Checks
open KeyGuides KeyGuides.Reduction

private def expect (name : String) (positive : Bool) (invalid : List Bool) : Except String Unit := do
  unless positive do throw s!"Rejected valid {name}"
  if invalid.contains true then throw s!"Accepted corrupted {name}"

private def source (cmp : Bin) : Array Row := #[
  ⟨⟨"s",10⟩,.menu 6004 2,15⟩,
  ⟨⟨"s",20⟩,.test (.bin cmp (.read 6004) (.lit 0)) ⟨"s",36⟩,25⟩,
  ⟨⟨"s",30⟩,.returnmenu,35⟩,
  ⟨⟨"s",40⟩,.returnmenu,45⟩]

private def rows : Rows := #[⟨"s+10",#[1,2]⟩,⟨"s+30",#[]⟩,⟨"s+40",#[]⟩]

private def dispatch : Except String Unit := do
  let src := source .eq
  let p ← compile src
  let swapped ← compile (source .ne)
  expect "source simulation" (SourceSim.check src p) [SourceSim.check src swapped]
  let dropped := rows.set! 0 ⟨"s+10",#[1]⟩
  expect "dispatch" (check p rows 0 0 {})
    [check swapped rows 0 0 {}, check p dropped 0 0 {},
     check p (rows.set! 0 ⟨"s+10",#[1,1]⟩) 0 0 {},
     check p rows 0 0 {} (Guard.protect (Guard.index ["s+20:False"]) unrestricted)]
  let both := ["s+20:True","s+20:False"]
  expect "guard partition" (Guard.inventory src both #[] 2)
    [Guard.inventory src both.tail #[] 1, Guard.inventory src both.tail #["s+20:False"] 1]
  let exits := #["s+30","s+40"]
  expect "exit coverage" (Terminals.exact exits exits)
    [Terminals.exact exits #["s+30"], Terminals.exact exits #["s+40","s+40"]]
  expect "marker inventory" (Terminals.markerInventory [2,1] 2) [Terminals.markerInventory [1,1] 2]
  let owner := fun pc => Terminals.markerAt #[(⟨"s",pc⟩,1)] ⟨"s",30⟩ == some 1
  expect "marker ownership" (owner 16) [owner 15,owner 17]
  let gate := Cursor.mk 0 1
  let cut : SkipCauses.Region := {⟨0,2⟩}
  expect "gate entrance" (SkipCauses.closed p.program [] (some (gate,true)) cut)
    [SkipCauses.closed p.program [] (some (gate,false)) cut]
  -- Both runs take the same gate arm. A later choice can still miss s+30.
  let q : Compiled := ⟨#[#[⟨0,.test (.lit 1) ⟨0,4⟩⟩,⟨10,.menu 6004 2⟩,
    ⟨20,.test (.read 6004) ⟨0,4⟩⟩,⟨30,.returnmenu⟩,⟨40,.returnmenu⟩]],#["s"]⟩
  let bypass := SkipCauses.exitsWithout q.program ⟨0,3⟩ (state ⟨0,0⟩ [] {})
  expect "complete gate bypass" (bypass [.advance,.choose 0,.advance,.advance])
    [bypass [.advance,.choose 1,.advance,.advance], bypass [.advance,.choose 0,.advance],
     bypass [.choose 0], bypass [.advance,.choose 2]]
  let chain := fun op =>
    let code : Compiled := ⟨#[#[⟨0,.set 1 (.lit 1)⟩,⟨10,op⟩,⟨20,.menu 6004 2⟩,
      ⟨30,.test (.read 1) ⟨0,2⟩⟩]],#["s"]⟩
    SkipCauses.destination code ⟨0,0⟩ 3
  expect "gate destination" (chain (.jump ⟨0,3⟩) == some (⟨0,3⟩,"s+30") &&
      SkipCauses.destination q ⟨0,1⟩ 1 == some (⟨0,1⟩,"s+10"))
    [(chain (.call ⟨0,3⟩)).isSome,(chain .ret).isSome,(chain .returnmenu).isSome,
     (chain .stop).isSome,(SkipCauses.destination q ⟨0,1⟩ 0).isSome]

private def plans : Except String Unit := do
  let path := #[("s+10",0)]
  let back := Required.parents rows
  let merged := rows.set! 0 ⟨"s+10",#[1,1]⟩
  let both := checkPlanWith merged (Required.parents merged) 0 "s+30" path
  expect "required and avoiding paths" (checkPlanWith rows back 0 "s+30" path path && both #[])
    [both path,checkPlanWith rows back 0 "s+30" path #[]]
  let detour := rows.push ⟨"s+50",#[1,2]⟩
  let detour := detour.set! 0 ⟨"s+10",#[1,3]⟩
  let t := Episode.derive detour
  let claim := fun lo hi =>
    let root := {t.get 0 with lo, hi}
    Episode.checked detour {t with get := fun i => if i == 0 then root else t.get i}
  expect "exact episode lengths" (Episode.checked detour t && Episode.exactRange t 0 1 2)
    [claim 2 2, claim 1 1, claim 0 2, claim 1 3]
  let repeatSite := detour.set! 3 ⟨"s+10",#[1,2]⟩
  expect "physical menu revisited in another row"
    (follows repeatSite "s+30" 0 [("s+10",1),("s+10",0)])
    [Episode.checked repeatSite (Episode.derive repeatSite)]
  let revisit := (detour.push ⟨"s+10",#[1,2]⟩).set! 3 ⟨"s+50",#[4,2]⟩
  let u := Episode.derive revisit
  -- Keep the intermediate menu's own bit but hide the later visit from the root.
  let middle := {u.get 3 with sites := 2 ^ u.bit "s+50"}
  expect "physical menu revisited after an intervening menu"
    (follows revisit "s+30" 0 [("s+10",1),("s+50",0),("s+10",0)])
    [Episode.checked revisit u,
     Episode.checked revisit {u with get := fun i => if i == 3 then middle else u.get i}]
  let child := {t.get 3 with sites := 0}
  expect "menu includes its own site" (Episode.checked detour t)
    [Episode.checked detour {t with get := fun i => if i == 3 then child else t.get i}]
  let leaf : Rows := #[⟨"s+30",#[]⟩]
  let acceptsLeaf := fun lo hi => Episode.checked leaf ⟨fun _ => {lo,hi}, fun _ => 0⟩
  expect "leaf has zero bounds" (acceptsLeaf 0 0) [acceptsLeaf 1 0, acceptsLeaf 0 1, acceptsLeaf 1 1]
  let goal := checkPlanWith detour (Required.parents detour) 0 "s+30"
  expect "shortest path" (goal path #[]) [goal #[("s+10",1),("s+50",0)] #[]]
  let d ← Guidance.distances rows back (· == 1)
  expect "skip bypass" (SkipCauses.bypass rows d ("s+10",1))
    [SkipCauses.bypass rows d ("s+10",0), SkipCauses.bypass rows d ("s+10",2)]
  let a : Guidance.Future := ⟨#["a"],#[0]⟩
  let b : Guidance.Future := ⟨#["b"],#[0]⟩
  let c : Guidance.Future := ⟨#["a"],#[1]⟩
  let valid := fun answers result => Guidance.changes answers == result
  expect "independent save dimensions" (valid #[a,b,c] ⟨true,true⟩ && valid #[a,a] ⟨false,false⟩)
    [valid #[a,b,c] ⟨true,false⟩,valid #[a,c] ⟨true,true⟩,valid #[a,b] ⟨false,false⟩]

private def carry : Except String Unit := do
  let saved := ([12015,12021,12041,12019,6001] : List Nat).foldl
    (fun (s : Store) k => s.write k 1) {}
  let passed := fun s => (Air.handoff true "seen241+415282").eval s
  let proj := Replay.project saved
  expect "DREAM handoff" (passed proj && proj.read 6001 == 0)
    [passed (proj.write 12019 0),passed (proj.write 12061 1),passed (proj.write 12021 0),
     passed (proj.write 12016 1)]
  let result := Kanon.completion 2 "seen401+340446"
  expect "clear persistence" (result.eval (Kanon.initial 3))
    [result.eval (Kanon.initial 1),result.eval (Kanon.initial 2)]
  let effects := Kanon.scoreEdges rows #[5,7,4] 0
  let score := Kanon.scorePost rows #[5,7,4] unrestricted 1 "s+30"
  expect "signed score" (effects #[2,-1] && score.eval (({} : Store).write 6005 7))
    [effects #[2,1],score.eval (({} : Store).write 6005 6)]

private def conditions : Except String Unit := do
  -- The first menu can skip the second. Skipping leaves the flag zero.
  let p : Compiled := ⟨#[#[
    ⟨10,.menu 7 2⟩, ⟨20,.test (.bin .eq (.read 7) (.lit 1)) ⟨0,5⟩⟩, ⟨30,.menu 8 2⟩,
    ⟨40,.jump ⟨0,4⟩⟩, ⟨50,.set 1 (.bin .eq (.read 8) (.lit 0))⟩,
    ⟨60,.test (.bin .ne (.read 1) (.lit 1)) ⟨0,6⟩⟩, ⟨70,.returnmenu⟩]],#["s"]⟩
  let verify := fun basis yes caller =>
    Condition.check p ⟨basis,{},(∅ : Std.HashMap String (List Cursor × Bool)).insert "s+60" (caller,yes),false,none,{}⟩ 0
  -- Both arms exist, but only one passes through the intervening menu.
  let coupled : Compiled := ⟨#[#[⟨10,.menu 7 2⟩,⟨20,.test (.read 7) ⟨0,3⟩⟩,
    ⟨30,.menu 8 2⟩,⟨40,.test (.read 7) ⟨0,4⟩⟩,⟨50,.returnmenu⟩]],#["s"]⟩
  let roots : Graph := ⟨#[],#[⟨"s",0,0,0⟩],#[],#[]⟩
  let sep : Condition.Separator := ⟨"s+10","s+30",true⟩
  let start := state ⟨0,0⟩ [] {}
  let flip := fun later => Condition.counterfactual coupled "s+40" start true
    ⟨0,[],("s+10",1),0,later⟩ 6
  expect "coupled suffix" (sep.check coupled roots true "s+40")
    [flip [],flip [("s+30",0)],sep.check coupled roots true "s+20"]
  -- With the first answer fixed, changing the second cannot flip s+40.
  expect "same arm" (Condition.counterfactual p "s+60" start false
    ⟨0,[("s+10",1)],("s+30",0),1,[]⟩ 8)
    [Condition.counterfactual coupled "s+40" start true ⟨0,[("s+10",1)],("s+30",0),1,[]⟩ 8]
  let picked := Condition.Basis.picked "s+30" 0
  expect "scoped polarity, caller and skipped menu" (verify picked false [] && verify (.not picked) true [])
    [verify picked true [],verify picked false [⟨0,1⟩],verify (.picked "s+30" 1) true []]
  let arrival := fun id => (Condition.dispatch p 7 1 ⟨0,1⟩ 10).any (·.val == id)
  expect "first input" (arrival "s+30") [arrival "s+60",arrival "s+70"]
  let phase : Compiled := ⟨#[#[
    ⟨32,.test (.bin .ne (.read 69) (.lit 1)) ⟨0,5⟩⟩,
    ⟨317108,.menu 7 2⟩, ⟨317120,.test (.bin .eq (.read 7) (.lit 0)) ⟨0,5⟩⟩,
    ⟨321924,.set 69 (.lit 1)⟩, ⟨321930,.jump ⟨0,0⟩⟩, ⟨322000,.returnmenu⟩]],#["seen230"]⟩
  let repeated := fun b => Condition.check phase
    ⟨b,{},(∅ : Std.HashMap String (List Cursor × Bool)).insert "seen230+32" ([],false),false,none,{}⟩ 0
  expect "return occurrence" (repeated (.phase .returnVisit))
    [repeated (.observed "seen230+32" false),repeated (.phase .secondSearch)]
  let steps : List Condition.Stage := [⟨"a",.null,false,"x","b"⟩,⟨"b",.null,false,"x","y"⟩]
  expect "short circuit" (Condition.complete steps ["x","y"])
    [Condition.complete steps ["x"],Condition.complete steps.tail ["x"],Condition.complete steps.reverse ["x","y"]]

private def mechanisms : Except String Unit := do
  let p : Compiled := ⟨#[#[⟨1,.set 6002 (.bin .add (.read 6002) (.lit 2))⟩,
    ⟨2,.test (.bin .le (.read 6002) (.lit 2)) ⟨0,2⟩⟩,⟨3,.returnmenu⟩]],#["s"]⟩
  let inv := ({} : Std.HashMap String Formula).insert "s+2" (Kanon.bounded 6002 5)
  let verify := fun writes => Monitor.check p (Condition.counterSpec {} 6002 writes inv) 0
  expect "missing contribution" (verify (({} : Condition.Contributions).insert (.wrote "s+1") (.add 2))) [verify {}]
  let capped := fun n => (Kanon.bounded 6003 6).eval (({} : Store).write 6003 n)
  expect "award saturation" (capped (Kanon.Change.apply 6 .award)) [capped 7]
  let early := (({} : Store).write 7 1).write 6006 1
  let late := early.write 6006 0
  expect "scratch phases" ((Kanon.scratch false).eval early && (Kanon.scratch true).eval late)
    [(Kanon.scratch true).eval early,(Kanon.scratch false).eval late]
  let some basis := Condition.residual true 66 | throw "Missing AIR formula"
  let air : Compiled := ⟨#[#[⟨276816,.set 66 (.lit 1)⟩,
    ⟨300000,.test (.bin .ne (.read 66) (.lit 1)) ⟨0,2⟩⟩,⟨300010,.returnmenu⟩]],#["seen241"]⟩
  let accepts := fun b => Condition.check air ⟨b,{},
    ({} : Std.HashMap String (List Cursor × Bool)).insert "seen241+300000" ([],false),false,none,{}⟩ 0
  expect "AIR write provenance" (accepts basis)
    [accepts (.any (.written "seen241+276570") (.written "seen241+276610"))]
  let quiet : Event.Candidate := ⟨"quiet-prank-week","seen140+302966",true,
    [("a",0),("b",0),("c",0)],("d",0),none,none,false,none,0,none⟩
  let valid := fun a => (Event.quietCondition a).isSome
  expect "quiet counter trigger" (valid quiet)
    [valid {quiet with polarity := false},valid {quiet with site := "seen140+308516"},valid {quiet with prior := quiet.prior.tail}]

private def scopedGuidance : Except String Unit := do
  let one := ({} : Store).write 29 1
  expect "four-input scratch epoch" ((Kanon.scratch false).eval one)
    [(Kanon.scratch false [7,12,19,29,31]).eval one]
  let later := ((one.write 7 1).write 6004 0)
  expect "scratch reset" ((Kanon.scratch true).eval later)
    [(Kanon.scratch true).eval (later.write 6006 1)]
  for (_,minimum) in Kanon.checkpoints do
    let s := ({} : Store).write 6005 minimum
    let test := fun n => (Kanon.scoreTest minimum n false).eval s
    expect "score at first passing value" (test minimum) [test (minimum+1)]
  let link := Air.validLink "seen241+415282"
  expect "conditional bird link" (link "seen163") [link "seen700"]
  let oneHot := (Air.oneHot [12015,12016,12017]).eval
  let saved := ({} : Store).write 12015 1
  expect "exclusive save" (oneHot saved) [oneHot (saved.write 12016 1)]
  let before := #["common","kano","minagi"]
  let locks := fun goal => Commit.locks before #[goal] #["kano"]
  expect "scoped commitment" (locks "kano") [locks "minagi",Commit.locks #["kano"] #["kano"] #["kano"]]
  let ayu : Guidance.Future := ⟨#["ayu"],#[]⟩
  let other : Guidance.Future := ⟨#["other"],#[]⟩
  expect "same score, different siblings" (Guidance.changes #[ayu,other]).exits
    [(Guidance.changes #[other,other]).exits]

private def events : Except String Unit := do
  -- The next menu is visited on every complete path, strictly after the arm.
  let p : Compiled := ⟨#[#[
    ⟨144176,.menu 7 2⟩,⟨144368,.test (.bin .eq (.read 7) (.lit 0)) ⟨0,2⟩⟩,
    ⟨145892,.menu 8 2⟩,⟨150000,.returnmenu⟩]],#["seen230"]⟩
  let pick := ("seen230+144176",0)
  let a : Event.Candidate := ⟨"straw-prank","seen230+144368",true,[],pick,none,some "seen230+145892",false,none,1,some 144432⟩
  let verify := fun b => Event.check p ⟨b,.tested a.site true,false,["seen230+145892"]⟩ 0 {}
  expect "first-hit visit and earlier exclusion" (verify a)
    [verify {a with before := true},verify {a with exclude := some pick}]
  let direct := fun trigger => Event.check p ⟨a,trigger,false,["seen230+145892"]⟩ 0 {}
  expect "physical pick distinct from a later visit" (direct (.answered pick.1 pick.2))
    [direct (.beforeMenu "seen230+145892")]
  -- A second execution after the prerequisite cannot rescue an early hit.
  let repeated : Compiled := ⟨#[#[
    ⟨10,.menu 8 1⟩,⟨20,.test (.lit 1) ⟨0,2⟩⟩,
    ⟨32,.test (.bin .ne (.read 69) (.lit 1)) ⟨0,6⟩⟩,
    ⟨317108,.menu 7 1⟩,⟨321930,.set 69 (.lit 1)⟩,⟨321940,.jump ⟨0,1⟩⟩,
    ⟨322000,.returnmenu⟩]],#["seen230"]⟩
  let b := {a with pick := ("seen230+10",0),visit := none}
  let second := fun x => Event.check repeated
    ⟨x,.tested "seen230+20" true,false,["seen230+317108","seen230+322000"]⟩ 0 {}
  expect "second-trigger substitution" (second b) [second {b with pick := ("seen230+317108",0)}]
  let linked : Compiled := ⟨#[#[
    ⟨102110,.menu 12001 3⟩,⟨102120,.jump ⟨1,0⟩⟩],#[⟨415282,.returnmenu⟩],#[
    ⟨280266,.test (.bin .eq (.read 12001) (.lit 0)) ⟨2,1⟩⟩,⟨315372,.menu 7 2⟩,⟨315400,.returnmenu⟩]],
    #["seen190","seen241","seen163"]⟩
  let storage := fun j root => Event.check linked
    ⟨{b with pick := ("seen190+102110",j),visit := some "seen163+315372"},.tested "seen163+280266" true,true,["seen163+315372"]⟩ root {}
  expect "merged storage choices and direct entry" (storage 0 0) [storage 1 0,storage 2 0,storage 0 2]

private def stepRecovery : Except String Unit := do
  for (menu,goal,good,bad) in [("seen501+330448","seen501+483426",1,0),
      ("seen166+37308","seen401+340446",0,1)] do
    let graph : Rows := #[⟨menu,#[1,2]⟩,⟨if good == 0 then goal else "other",#[]⟩,
      ⟨if good == 1 then goal else "other",#[]⟩]
    let d ← Guidance.distances graph (Required.parents graph) (Commit.target graph goal)
    let rank := Required.bits d
    let live := StepPlan.survivors graph[0]!.children rank
    expect s!"Local necessity at {menu}" (StepPlan.forced live good && StepPlan.checked graph rank (fun _ => good))
      [StepPlan.sample live bad,StepPlan.sample live good,decide (bad ∈ live ↔ good ∈ live),
       StepPlan.checked graph rank (fun _ => bad)]
  let visit := Condition.PhaseArm.mk ("seen230+317108",0) "seen230+32" false true "seen230+11592"
  let search := Condition.PhaseArm.mk ("seen501+330448",1) "seen501+305370" true true "seen501+305410"
  let early := {search with pick := ("seen501+292662",2), later := false}
  let allowed := fun (a : Condition.PhaseArm) => Condition.phaseValid a (Condition.remember [] {} a.pick)
  expect "Post-answer phase" (allowed visit "seen444+22870" && allowed search "seen501+483426" &&
    allowed early early.firstMenu) [allowed visit visit.firstMenu,allowed search search.firstMenu,
      allowed early "seen501+483426"]
  let sayuri := Preconditions.exact [([],false),([0],false),([1],true),([0,1],true)]
  expect "Sayuri requires Mai" (sayuri [1]) [sayuri [],sayuri [0],sayuri [0,1]]
  let chain : Rows := #[⟨"start",#[1,3]⟩,⟨"fork",#[3,2]⟩,⟨"late",#[4,4]⟩,⟨"win",#[]⟩,⟨"lose",#[]⟩]
  let d ← Guidance.distances chain (Required.parents chain) (Commit.target chain "win")
  let live := Recovery.exits chain (Required.bits d)
  let some turns := Recovery.trace chain 0 [("start",0),("fork",1),("late",0)] | throw "Bad trace"
  let first := turns.find? (Recovery.lost live)
  let latest := Recovery.change live (fun _ => true) turns
  let save := Recovery.reload live (fun t => t.row != 1) turns
  expect "First loss, last chance and resumable save"
    (first == some ⟨1,1⟩ && latest == first && save == some ⟨0,0⟩ && Recovery.alternate live ⟨0,0⟩ == some 1)
    [first == some ⟨0,0⟩,first == some ⟨2,0⟩,save == latest,save == some ⟨2,0⟩,
     (Recovery.reload live (fun t => t.row == 2) turns).isSome]
  let retained : Recovery.Live := fun t => if t.row == 0 then [0] else []
  expect "Reload with unchanged first answer" (Recovery.reload retained (fun _ => true) turns == some ⟨0,0⟩)
    [(Recovery.change retained (fun _ => true) turns).isSome]
  let join := Recovery.resumeRows chain 0 [] "fork" [[("start",0)]] [("fork",1)]
  expect "Observed suffix" (join (some "late") == [2]) [!(join (some "win")).isEmpty]
  let some firstRule := (Condition.splits false).head? | throw "Missing priority"
  let both : Condition.MemoryAtMenu := {picks := [("seen140+171428",0),("seen130+158864",1)]}
  let reversed := {firstRule with cases := firstRule.cases.reverse}
  expect "First match at fifteen points" (firstRule.result both 15 == "seen160+192752")
    [reversed.result both 15 == "seen160+192752"]
  let some split := (Condition.splits false).getLast? | throw "Missing score split"
  let s : Condition.MemoryAtMenu := {picks := [("seen130+158864",1)]}
  let withLater := {s with picks := ("seen160+213314",1)::s.picks}
  expect "Deferred score split" (split.result s 19 == "seen410+16002" &&
    split.result withLater 19 == "seen180+229770")
    [split.result s 18 == "seen410+16002",split.result withLater 19 == "seen410+16002"]

private def galleryAndFrame : Except String Unit := do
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

open Persistence.Opaque in
private def opaqueChecks : Except String Unit := do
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


open Persistence.Retry in
private def retryChecks (air : Bool) : Except String Unit := do
  let a := inventory air
  let mkVM := fun (rs : List (String × Nat)) =>
    Lean.Json.mkObj [("assumed_inert",Lean.Json.mkObj (rs.map fun (k,n) => (k,Lean.toJson n)))]
  let vm := mkVM (records a)
  let raw := canonical a
  let change := fun op => (verify air (mkVM ((records a).map fun (k,n) =>
    (k,if k == op then n+1 else n))) raw a).isOk
  let altered := fun b => (verify air vm (canonical b) b).isOk
  let dropSite := a.fs.map fun f => if f.name == "0x24" then { f with sites := f.sites.tail } else f
  let badTotal := raw.replace (toString (total a)) (toString (total a + 1))
  expect "Retry evidence" (verify air vm (raw.replace "\n" "\r\n") a).isOk
    [change "0x324",change "0x318",change "0x7c",change "0x37",change "0x137",
     (verify air vm (raw ++ " ") a).isOk,(verify air vm badTotal a).isOk,
     altered { a with fs := a.fs.dropLast },altered { a with fs := dropSite },
     altered { a with reset := [(1,if air then 15 else 32)] },
     altered { a with short := a.short.map fun x => (if air then 9 else 8,x.2) },
     altered { a with long := [(1,if air then 9 else 10)] }]
  let released := fun (s : Schedule) (i : Nat) => (finishBy s i).isOk
  let counter := fun (p : Poll) => released (frozen air [.counter] p) 0
  expect "Signed counter decrement" (counter {counterPoll with counter := 2} &&
      counter {counterPoll with main := false} && counter {counterPoll with selector := 1} &&
      counter {counterPoll with counter := -2147483648})
    [counter counterPoll,counter {counterPoll with counter := 1},counter {bypass := true}]
  let special : Poll := {busy := true, operand := if air then 9 else 8}
  let display := fun p => released (frozen air displayGates p) 0
  expect "Display exemption still needs both lookups" (display special)
    [display {special with found := false},display {special with secondary := 1, secondaryFound := false}]
  let task := fun p => released (frozen air [.dispatch] p) 0
  expect "Task completion gate" (task {taskPoll with d98 := true, dad := true, taskReady := true})
    [task {taskPoll with d98 := true, taskReady := true},task {taskPoll with dad := true, taskReady := true}]
  let polls := fun i => ({busy := i < 2,found := i != 2} : Poll)
  let s : Schedule := ⟨air,displayGates,polls⟩
  expect "Simultaneous release after display and lookup retries" (released s 3)
    [released s 1,released s 2,released (frozen air [.dispatch] taskPoll) 3]

private def resetChecks (air : Bool) : Except String Unit := do
  let a := Reset.inventory air
  let rows := (Reset.targets air).toArray
  let raw := Reset.canonical air a
  let accept := fun rs text evidence => (Reset.verify air rs text evidence).isOk
  let forged := fun evidence => accept rows (Reset.canonical air evidence) evidence
  let clearSystem : Reset.Fill := ⟨0x177e,250,6⟩
  expect "Episode bank fills" (accept rows (raw.replace "\n" "\r\n") a)
    [accept rows (raw ++ " ") a,forged {a with fills := clearSystem :: a.fills},
     forged {a with fills := a.fills.filter (·.offset != 0x1684)}]
  for r in rows do
    let replace := fun row => accept (rows.map fun x => if x.loc = r.loc then row else x) raw a
    let op := match r.op with
      | .set k (.lit n) => Op.set k (.lit (1-n))
      | .test _ d => .test (.bin .eq (.read 98) (.lit 0)) d
      | _ => .stop
    expect r.loc.key (accept rows raw a)
      [replace {r with loc := {r.loc with pc := r.loc.pc+1}},replace {r with op}]
  if air then
    let extra : Row := ⟨⟨"seen170",0⟩,.set 98 (.lit 1),10⟩
    let pause := a.second.map fun r =>
      if r.pc == 355744 then {r with code := 804,args := []} else r
    expect "Read-only guard and uninterrupted writes" (accept rows raw a)
      [accept (rows.push extra) raw a,forged {a with second := pause}]
  else
    let unlocked := a.first.map fun r =>
      if r.pc == 340330 then {r with args := [26019,0]} else r
    let bypass : Row := ⟨⟨"seen050",0⟩,.jump ⟨"seen401",340340⟩,10⟩
    expect "End roll menu gate" (accept rows raw a)
      [forged {a with first := unlocked},forged {a with second := a.second.drop 1},
       accept (rows.push bypass) raw a]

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

private def nativeChecks : Except String Unit := do
  let p : Compiled := ⟨#[#[⟨10,.test (.read 24003) ⟨0,2⟩⟩,⟨20,.jump ⟨0,3⟩⟩,
    ⟨30,.jump ⟨0,3⟩⟩,⟨40,.returnmenu⟩]],#["s"]⟩
  let joins := fun id => Persistence.callbackJoin p (({} : Persistence.Triggers).insert id) ⟨0,0⟩ 10 ⟨0,2⟩ == some ⟨0,3⟩
  expect "Events only at the retained join" (joins "s+40") [joins "s+10",joins "s+20",joins "s+30"]
  expect "Callback copied into an expression" (Persistence.ordinary (.read 1))
    [Persistence.ordinary (.read 24003),Persistence.ordinary (.bin .add (.lit 1) (.read 24007))]
  for air in [true,false] do
    resetChecks air
    retryChecks air
  let calls := (Gallery.taskInventory true).2
  let cg := List.range' 1001 162
  let check := fun entries ids => Gallery.taskStates true entries ids (List.range' 100001 28)
  expect "Task starts and system indices" (check calls cg)
    [check (calls.filter (fun c => c.task != "task::EventScroll" || c.args != [1])) cg,
     check calls cg.reverse,check calls cg.dropLast]
  let kanon := Gallery.taskStates false (Gallery.taskInventory false).2 []
  expect "Kanon dispatch music" (kanon (List.range' 100001 22)) [kanon (List.range' 100001 20)]

private def nativeSlices : Except String Unit := do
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

open Variants in
def variantChecks (air : Bool) (p : Compiled) (g : Graph) (audit : Array Lean.Json)
    (assignments : Lean.Json) (tasks : TaskLifecycle.Inventory) (raw : String) : Except String Unit := do
  let a : Variants.Inventory ← Lean.Json.parse raw >>= Lean.fromJson?
  let accept := fun text => (Variants.verify air p.program audit assignments tasks text).isOk
  let forged := fun x => accept (Admission.render (x : Variants.Inventory))
  let r :: rest := a.rows | throw "Missing collapse"
  let replace := fun x => forged {a with rows := x :: rest}
  let text := Admission.render a
  expect "variant evidence" (accept raw && accept (text.replace "\n" "\r\n"))
    [accept (text ++ " "),forged {a with rows := rest},replace {r with target := r.site},
     replace {r with events := [true]},replace {r with fail := r.accept},
     replace {r with fail := {r.fail with sha256 := r.accept.sha256}},
     forged {a with sites := a.sites.set 1 0},forged {a with operands := a.operands.set 1 0}]
  let some mixed := a.rows.find? (fun s => hasPair s 1 true && hasPair s 1 false)
    | throw "Missing mixed output"
  expect "equal destination, different raw records"
    (Display.collapse g mixed.target mixed.target != .null && hasPair mixed 0 false)
    [hasPair mixed 0 true,Variants.disjoint mixed]
  if air then
    let u : UI := {current := 65001}
    let s := selector 65001
    let set := fun (k i : Nat) => if i == k then 1 else s i
    expect "AIR restoration and selector"
      ((Variants.dispatch s u).clears == [0x2f7824] &&
       (Variants.dispatch s {u with later := 1}).clears == [0x2f7824,0x2f7848] &&
       (Variants.dispatch s {}).request != (Variants.dispatch (selector 0) {}).request)
      [(Variants.dispatch (set 101) u).selected.isSome,(Variants.dispatch (set 26021) {}).request.isSome,
       (Variants.dispatch s {u with main := false}).clears != [],
       forged {a with operands := a.operands.set 2 8001},forged {a with operands := a.operands.set 3 8002},
       forged {a with writes := a.writes.drop 1}]
  else
    let some silent := a.rows.find? (·.site == "seen140+302894") | throw "Missing empty join"
    expect "Moji269 selection and mode"
      (hasPair silent 1 true && moji 1 {} == (some 1,0,true) &&
       moji 2 {suppression := 1} == (some 2,0,false))
      [hasPair silent 1 false,moji 1 {previous := 0} == moji 1 {},
       moji 1 {running := false} == moji 1 {},(moji 1 {ready := false}).1.isSome,
       forged {a with moji := a.moji.set 0 (.arr #[.str "event269",Lean.toJson 42,Lean.toJson [1]])}]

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

private def admissionChecks : Except String Unit := do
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

private def callbackChecks : Except String Unit := do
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
     [check audit required.reverse,check audit ("steamGrant" :: required),
      check (audit.setObjVal! "grants" (.arr #[toJson (1,"ACHIEVEMENT_001")])) required])

private def persistence : Except String Unit := do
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

def run : Except String Unit := do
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
  let span : Sibling.Contrast := ⟨[],0,10,30,50,[10,20,30],[30]⟩
  let valid := Sibling.distinct ⟨"s",10,50,[10,20,30]⟩
  expect "Shared message tail" (valid span 2 (some 10))
    [valid span 3 (some 10),valid {span with negative := []} 3 (some 10),
     valid {span with positive := [10,30]} 1 (some 10)]
  let menu : Row := ⟨⟨"seen050",0⟩,.menu 6004 2,10⟩
  let code := #[menu,⟨⟨"seen050",10⟩,.test (.bin .eq (.read 6004) (.lit 1)) ⟨"seen050",30⟩,20⟩,
    ⟨⟨"seen050",40⟩,.returnmenu,50⟩]
  let check := fun prior j => (Sibling.check code false "seen050+10" prior ("seen050+0",1)
    {span with start := 20,sibling := j,stop := 40}).isOk
  expect "Selectable sibling" (check [] 0) [check [] 2,check [] 1,check [("absent",0)] 0]
  galleryAndFrame
  opaqueChecks
  nativeChecks
  nativeSlices
  admissionChecks
  callbackChecks
  persistence
  stepRecovery
  events
  mechanisms
  scopedGuidance
  dispatch
  plans
  carry
  conditions

end Checks
