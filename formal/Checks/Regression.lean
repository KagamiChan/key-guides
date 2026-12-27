import KeyGuides.Terminals
import KeyGuides.SkipCauses
import KeyGuides.Partitions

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

private def plans : Except String Unit := do
  let path := #[("s+10",0)]
  let back := Required.parents rows
  let merged := rows.set! 0 ⟨"s+10",#[1,1]⟩
  let both := checkPlanWith merged (Required.parents merged) 0 "s+30" path
  expect "required and avoiding paths" (checkPlanWith rows back 0 "s+30" path path && both #[])
    [both path,checkPlanWith rows back 0 "s+30" path #[]]
  let detour := rows.push ⟨"s+50",#[1,2]⟩
  let detour := detour.set! 0 ⟨"s+10",#[1,3]⟩
  let goal := checkPlanWith detour (Required.parents detour) 0 "s+30"
  expect "shortest path" (goal path #[]) [goal #[("s+10",1),("s+50",0)] #[]]
  let d ← Guidance.distances rows back (· == 1)
  expect "skip bypass" (SkipCauses.bypass rows d ("s+10",1))
    [SkipCauses.bypass rows d ("s+10",0), SkipCauses.bypass rows d ("s+10",2)]
  let a : Guidance.Future := ⟨#["a"],#[0]⟩
  let b : Guidance.Future := ⟨#["b"],#[0]⟩
  let c : Guidance.Future := ⟨#["a"],#[1]⟩
  let valid := Guidance.validEffect
  expect "save fork" (valid a b .ending_fork && valid a c .carry_fork && valid a a .no_exit_change)
    [valid a c .ending_fork,valid a b .carry_fork,valid a c .no_exit_change]

private def carry : Except String Unit := do
  let saved := ([12015,12021,12041,12019,6001] : List Nat).foldl
    (fun (s : Store) k => s.write k 1) {}
  let passed := fun s => (Air.handoff true "seen241+415282").eval s
  let proj := Replay.project saved
  expect "DREAM handoff" (passed proj && proj.read 6001 == 0)
    [passed (proj.write 12019 0),passed (proj.write 12061 1),passed (proj.write 12021 0)]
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
    Condition.check p ⟨basis,{},(∅ : Std.HashMap String (List Cursor × Bool)).insert "s+60" (caller,yes),false⟩ 0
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
    ⟨b,{},(∅ : Std.HashMap String (List Cursor × Bool)).insert "seen230+32" ([],false),false⟩ 0
  expect "return occurrence" (repeated (.phase .returnVisit))
    [repeated (.observed "seen230+32" false),repeated (.phase .secondSearch)]
  let steps : List Condition.Stage := [⟨"a",.null,false,"x","b"⟩,⟨"b",.null,false,"x","y"⟩]
  expect "short circuit" (Condition.complete steps ["x","y"])
    [Condition.complete steps ["x"],Condition.complete steps.tail ["x"],Condition.complete steps.reverse ["x","y"]]

def run : Except String Unit := do
  dispatch
  plans
  carry
  conditions

end Checks
