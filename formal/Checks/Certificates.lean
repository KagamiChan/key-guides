import Checks.Common
import KeyGuides.Display
import KeyGuides.Gallery

namespace Checks
open KeyGuides KeyGuides.Reduction

def certificates : Except String Unit := do
  let src := source .eq
  let p ← compile src
  let root : Root := ⟨"s",0,0,0⟩
  let g : Graph := ⟨rows,#[root],#[],#[]⟩
  let idx := Replay.index src
  let some other := idx[Loc.mk "s" 15]? | throw "Missing test fetch"
  let replay := fun index => (Replay.cover p g src #[] 2 index).isOk
  expect "raw replay origin" (replay idx) [replay (idx.insert ⟨"s",0⟩ other)]
  let bird := {root with scene := "seen163", history := 1}
  expect "linked replay history" (Replay.initial bird (({} : Store).write 12019 1))
    [Replay.initial bird {},Replay.initial root (({} : Store).write 12019 1)]
  let cmd : Gallery.Command := ⟨"s",15,20,0x37,42,""⟩
  let load := fun scene start stop =>
    (Gallery.missing [42,43] [cmd] [(⟨scene,start⟩,stop)]).toOption.any (·.val == [43])
  expect "whole gallery command" (load "s" 15 20)
    [load "s" 16 20,load "s" 15 19,load "other" 15 20]
  let path : Display.Path := ⟨("s+10",0),#[0],[("s+20",true)],"s+30"⟩
  expect "merged display destination" (Display.pathCheck g path)
    [Display.pathCheck g {path with target := "s+40"},Display.pathCheck g {path with rows := #[0,1]},
     Display.pathCheck g {path with pick := ("s+10",2)}]
  let stage : Condition.Stage := ⟨"a",.null,true,"x","x"⟩
  expect "duplicate partition owner" (Condition.partitions #[("s",stage)]).isOk
    [(Condition.partitions #[("s",stage),("other",stage)]).isOk]
  let normalize := fun s => (Display.normalize #[("s",stage),("s",s)]).isOk
  expect "conflicting collapse" (normalize {stage with site := "b"})
    [normalize {stage with no := "y"},normalize {stage with site := "x"}]
  let basis := Lean.Json.mkObj [("kind",.str "picked"),("menu",.str "s+10"),("index",Lean.toJson 1)]
  let gate := {stage with yes := "s+40", no := "s+30", basis}
  let predict := fun s => Display.derive g #[("s",s)] #[(path.pick,"a"),(("s+10",1),"a")]
  expect "gate prediction" ((predict gate).toOption.any (·.val.size == 2))
    [(predict {gate with yes := gate.no, no := gate.yes}).isOk]
  let phase := {stage with basis := Lean.Json.mkObj [("phase",.str "secondSearch")]}
  let arm : Condition.PhaseArm := ⟨path.pick,"a",true,false,"x"⟩
  let bound := Condition.phaseBound #[("s",phase)]
  expect "phase checkpoint" (bound arm)
    [bound {arm with stage := "b"},bound {arm with firstMenu := "y"},bound {arm with search := false}]

end Checks
