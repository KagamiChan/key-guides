import Checks.Common
import KeyGuides.Verify

namespace Checks
open KeyGuides KeyGuides.Reduction

/-- Matching the history bit alone used to admit this fabricated bird store. -/
theorem reject_artificial_bird (p : Compiled) (g : Graph) (r : Root) (bird : r.scene = "seen163") :
    ¬ Replay.Entry p g r (({} : Store).write 12019 r.history) := by
  intro h
  have saved := h.2.2
  rw [if_pos bird] at saved
  obtain ⟨_,t,_,_,i,_,_,_,_,_,valid,eq⟩ := saved.1
  have group := ((Air.handoff_spec _ _).mp valid).1 [12015,12016,12017] (by decide)
  obtain ⟨k,hk,one⟩ := Air.group_one_hot group
  have bit := one k hk
  have read := congrArg (fun s : Store => s.read k) eq
  simp only [Store.read_write,Replay.projected] at read
  simp at hk
  simp at bit
  rw [bit] at read
  rcases hk with rfl | rfl | rfl <;> simp [Store.read] at read

private def handoffChecks : Except String Unit := do
  let link := fun source (first last : Nat) =>
    let carry := Lean.Json.mkObj [("source",.str source),("first",Lean.toJson first),("last",Lean.toJson last)]
    let entry := Lean.Json.mkObj [("scene",.str "seen163"),("carry",carry)]
    (Verify.handoff true (Lean.Json.mkObj [("entries",.arr #[entry])])).isOk
  expect "chapter source and exact projection" (link "seen241+415282" 12001 12069)
    [link "seen241+354840" 12001 12069,link "seen241+415282" 12002 12069,link "seen241+415282" 12001 12070]

def certificates : Except String Unit := do
  handoffChecks
  let src := source .eq
  let p ← compile src
  let root : Root := ⟨"s",0,0,0⟩
  let g : Graph := ⟨rows,#[root],#[],#[]⟩
  let idx := Replay.index src
  let some other := idx[Loc.mk "s" 15]? | throw "Missing test fetch"
  let replay := fun index => (Replay.cover p g src #[] 2 index).isOk
  expect "raw replay origin" (replay idx) [replay (idx.insert ⟨"s",0⟩ other)]
  let cmd : Gallery.Command := ⟨"s",15,20,0x37,42,""⟩
  let load := fun scene start stop =>
    (Gallery.missing [42,43] [cmd] [(⟨scene,start⟩,stop)]).toOption.any (·.val == [43])
  expect "whole gallery command" (load "s" 15 20)
    [load "s" 16 20,load "s" 15 19,load "other" 15 20]
  let path : Display.Path := ⟨("s+10",0),#[0],[("s+20",true)],"s+30"⟩
  expect "merged display destination" (Display.pathCheck g path)
    [Display.pathCheck g {path with target := "s+40"},Display.pathCheck g {path with rows := #[0,1]},
     Display.pathCheck g {path with pick := ("s+10",2)}]
  let shared := Display.collapse g "s+30" "s+30"
  expect "live checkpoint collapse" ((Display.checkVisibility false shared).isOk &&
    (Display.checkVisibility true .null).isOk) [(Display.checkVisibility true shared).isOk]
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
