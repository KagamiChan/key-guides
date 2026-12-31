import Checks.Common
import KeyGuides.Episode
import KeyGuides.Recovery
import KeyGuides.Reset
import KeyGuides.SkipCauses
import KeyGuides.Variants

namespace Checks
open KeyGuides KeyGuides.Reduction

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
  -- Omitting the second reverse edge leaves the goal reachable but hides an avoidance.
  let certify := Required.certify merged
  expect "closed and reachable requirements"
    (certify (Required.parents merged) 0 "s+30" path == some #[])
    [(certify back 0 "s+30" path).isSome,
     (certify (Required.parents merged) 0 "s+40" path).isSome]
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
  let plan := certifyPlanWith detour (Required.parents detour) 0 "s+30"
  expect "certified shortest witness"
    (plan path == some #[] && certifyPlanWith rows back 0 "s+30" path == some path)
    [(plan #[("s+10",1)]).isSome, (plan #[("s+10",1),("s+50",0)]).isSome]
  let d ← Guidance.distances rows back (· == 1)
  let ranks := fun ds => Guidance.certified rows (· == 1) (Required.bits ds)
  expect "reachable child requires descending rank" (ranks d)
    [ranks (d.set! 0 0),ranks (d.set! 0 1)]
  expect "skip bypass" (SkipCauses.bypass rows d ("s+10",1))
    [SkipCauses.bypass rows d ("s+10",0), SkipCauses.bypass rows d ("s+10",2)]
  -- Revisit the same row after clearing duplicate bits across a machine word.
  let loop : Graph := ⟨rows.set! 0 ⟨"s+10",#[0,2,1]⟩,#[⟨"s",0,0,0⟩],#[],#[]⟩
  let repeated := List.replicate 64 ("s+10",0)
  expect "the high bit distinguishes the two exits"
    (← SkipCauses.sufficient loop "s+30" (repeated ++ [("s+10",2)]))
    [← SkipCauses.sufficient loop "s+30" (repeated ++ [("s+10",1)])]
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
  -- DREAM returns immediately. Only the second episode reaches the gate.
  let episodes : Compiled := ⟨#[#[⟨1,.returnmenu⟩],#[⟨10,.menu 7 2⟩,
    ⟨20,.test (.bin .eq (.read 7) (.lit 1)) ⟨1,3⟩⟩,⟨30,.returnmenu⟩,⟨40,.returnmenu⟩]],
    #["seen170","seen700"]⟩
  let chapters : Graph := ⟨#[],#[⟨"seen170",0,0,0⟩,⟨"seen700",0,1,0⟩],#[],#[]⟩
  let certify := fun g yes => Condition.certify episodes g true "seen700+20" false
    ⟨.picked "seen700+10" 1,yes⟩
  expect "second AIR episode" (certify chapters true)
    [certify chapters false,certify {chapters with roots := #[⟨"seen163",0,0,0⟩]} true]
  -- Both histories reach the same test. Only the second has a prior clear.
  let histories : Graph := ⟨#[],#[⟨"s",0,0,0⟩,⟨"s",1,0,0⟩],#[],#[]⟩
  let gate := fun expr basis =>
    let vm : Compiled := ⟨#[#[⟨10,.test expr ⟨0,1⟩⟩,⟨20,.returnmenu⟩]],#["s"]⟩
    Condition.certify vm histories false "s+10" false ⟨basis,true⟩
  let flag := Expr.read Kanon.nayuki.register
  let prior := Condition.Basis.not (.not (.priorClear Kanon.nayuki))
  expect "initial clear in a nested gate" (gate flag prior) [gate (.lit 0) prior]
  let absent := Condition.Basis.written "s+1"
  expect "second store fails shared gate" (gate (.lit 0) absent) [gate flag absent]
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
  let first : Condition.Stage := ⟨"a",.null,false,"x","b"⟩
  let second : Condition.Stage := ⟨"b",.null,false,"x","y"⟩
  let steps := [first,second]
  let entries := fun entry => do
    let parts ← Condition.partitions #[("seen700",first),(entry,second)]
    return parts.map fun part => (part.val.getObjValD "scope").getObjValD "entry"
  unless (← entries "seen700") == #[.str "seen700"] &&
      (← entries "seen800") == #[.str "seen700",.str "seen800"] do
    throw "Incorrect AIR partition scope"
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
  let goal : Event.Goal := ⟨a,.tested a.site true,false,["seen230+145892"]⟩
  let emitted := Lean.Json.mkObj goal.monitorFields
  unless (← emitted.getObjVal? "visit") == .str "seen230+145892" &&
      (← emitted.getObjVal? "before") == .bool false do throw "Lost completion visit"
  let hit := Event.answer goal {} pick
  expect "completion visit after trigger"
    (Event.ready goal hit && Event.completed a (Event.consume goal hit (.beforeMenu "seen230+145892")))
    [Event.completed a hit]
  let verify := fun b => Event.check p {goal with pattern := b} 0 {}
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

def nativeChecks : Except String Unit := do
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

def siblingChecks : Except String Unit := do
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

open Lean in
private def plannerChecks : Except String Unit := do
  let roots := (Array.range 4).map fun h => Root.mk "s" h 0 0
  let g : Graph := ⟨rows,roots,#[],#[]⟩
  let bits := fun (hs : List Nat) => (Preconditions.derive false roots (fun r => hs.contains r.history)).isOk
  expect "exact entry delta" (bits [2,3]) [bits [1,2,3],bits [2]]
  let exits := #["s+30","s+40"]
  let split := fun n => Condition.Split.mk ("s+10",0) [⟨[],some n,none,"s+30"⟩] "s+40"
  let validSplit := fun n => Condition.valid {g with scores := #[5,5,5]} [] [split n]
  expect "decision threshold at entry" (validSplit 5) [validSplit 6]
  let route := Json.mkObj [("route",.str "a")]
  let groups := fun a => Commit.groups (Json.mkObj [("routes",Json.mkObj [("a",a)]),
    ("endings",Json.mkObj [("s+30",route),("s+40",route)])]) exits
  let valid ← groups (Json.mkObj [])
  if (groups (Json.mkObj [("parent",.str "a")])).isOk then throw "Accepted cyclic route"
  let plans := fun goals => (Guidance.derive false valid g goals).isOk
  expect "reachable guidance goals" (plans exits) [plans (exits.push "s+50"),plans exits.pop]
  let move := fun (_ : Nat) (pick : Required.Pick) => pick.2
  let t := Monitor.Table.build g 0 move
  let closed := fun table => Monitor.Table.closed g 0 move table (fun _ _ _ => true)
  expect "monitor successor closure" (closed t) [closed (t.set! 2 [0]),closed (t.set! 0 [])]

open Lean in
private def branchChecks : Except String Unit := do
  let src : Array Row := #[
    ⟨⟨"seen050",5⟩,.test (.lit 1) ⟨"seen050",10⟩,10⟩,
    ⟨⟨"seen050",10⟩,.menu 7 2,15⟩,
    ⟨⟨"seen050",20⟩,.test (.bin .eq (.read 7) (.lit 0)) ⟨"seen050",36⟩,25⟩,
    ⟨⟨"seen050",30⟩,.returnmenu,35⟩,⟨⟨"seen050",40⟩,.returnmenu,45⟩]
  let rows : Rows := #[⟨"seen050+10",#[1,2]⟩,⟨"seen050+30",#[]⟩,⟨"seen050+40",#[]⟩]
  let p ← compile src
  let roots := Json.mkObj ((List.range 4).map fun h => (s!"seen050/{h}",toJson 0))
  let decode := fun (rs : Rows) => Graph.decode p false (Json.mkObj [("roots",roots),
    ("rows",toJson rs),("scores",toJson #[0,0,0]),("heard",.arr #[])])
  let g ← decode rows
  let children := fun xs => (decode (rows.set! 0 ⟨"seen050+10",xs⟩)).isOk
  expect "planner graph domain" (g.roots.size == 4) [children #[1,1],children #[1,3]]
  let replay := fun graph => Replay.cover p graph src #["seen050+5:False"] 3
  let seen := (← replay g).val.seen
  let swapped := rows.set! 0 ⟨"seen050+10",#[2,1]⟩
  if (replay {g with rows := swapped}).isOk then throw "Replayed swapped exits"
  let claim := fun j => Condition.certify p g false "seen050+20" false ⟨.picked "seen050+10" j,true⟩
  expect "guard answer" (claim 0) [claim 1]
  let pick := Json.mkObj [("kind",.str "picked"),("menu",.str "seen050+10"),("index",toJson 0)]
  let stage : Condition.Stage := ⟨"seen050+20",pick,true,"seen050+30","seen050+40"⟩
  -- Resolution spends one step on the boundary as well as one on the gate.
  let other : Condition.Stage := ⟨"seen050+5",Json.mkObj [("kind",.str "outcomes")],true,"seen050+10","seen050+10"⟩
  let partition := fun s => Condition.partitions #[("seen050",other),("seen050",s)]
  let _ ← partition stage
  if (partition {stage with no := stage.site}).isOk then throw "Accepted cyclic partition"
  let starts := (Array.range 2).map fun j => (("seen050+10",j),stage.site)
  let conditions := #[("seen050",other),("seen050",stage)]
  let ⟨paths,_⟩ ← Display.derive g conditions starts
  unless paths.size == 2 do throw "Missing display arms"
  if (Display.derive {g with rows := swapped} conditions starts).isOk then
    throw "Displayed reversed destinations"
  let audit := fun s => (Display.audit p g seen false #[("seen050",s)] paths #[] src).isOk
  expect "visible guard cannot collapse" (audit stage) [audit {stage with no := stage.yes}]
  let gated := src.set! 3 ⟨⟨"seen050",30⟩,.menu 8 1,35⟩
  let code ← compile gated
  let graph := {g with rows := rows.set! 1 ⟨"seen050+30",#[2]⟩, roots := #[g.roots[0]!]}
  let entrances ← SkipCauses.choices graph #["seen050+30"]
  let #[rule] := entrances | throw "Missing entrance"
  let merged := graph.rows.modify 0 fun r => {r with children := #[1,1]}
  let alternatives ← SkipCauses.choices {graph with rows := merged} #["seen050+30"]
  unless alternatives.isEmpty do throw "Required an answer when both enter"
  unless rule.must == #[("seen050+10",0)] && rule.bypasses == #[("seen050+10",1)] && rule.enough do
    throw "Wrong entrance policy"
  let truncated := {graph with rows := SkipCauses.truncate graph.rows "seen050+30"}
  let sufficient := fun j => SkipCauses.sufficient truncated "seen050+30" [("seen050+10",j)]
  expect "entrance sufficiency" (← sufficient 0) [← sufficient 1]
  let gates := fun stages => SkipCauses.gates code graph gated #[] 6004 stages entrances
  let cuts ← gates #[("seen050",stage)]
  unless cuts.size == 1 && !(gates #[]).isOk do throw "Missing static gate basis"

def coreChecks : Except String Unit := do
  plannerChecks
  branchChecks
  stepRecovery
  events
  mechanisms
  scopedGuidance
  dispatch
  plans
  carry
  conditions

end Checks
