import KeyGuides.Air
import KeyGuides.Kanon
import KeyGuides.SourceSim

namespace KeyGuides
open Lean Reduction

structure Root where
  scene : String
  history : Nat
  entry : Nat
  row : Nat
  deriving Inhabited, ToJson

structure Graph where
  rows : Rows
  roots : Array Root
  scores : Array Int
  heard : Array Nat
  deriving ToJson

def Graph.decode (p : Compiled) (air : Bool) (j : Json) : Except String Graph := do
  let rows : Rows ← fromJson? (← j.getObjVal? "rows")
  let scores : Array Int ← fromJson? (← j.getObjVal? "scores")
  let heard : Array Nat ← fromJson? (← j.getObjVal? "heard")
  let starts ← j.getObjVal? "roots"
  let expected := if air then
    [("seen170",0),("seen700",0),("seen800",0),("seen163",0),("seen163",1)]
    else (List.range 4).map ("seen050",·)
  unless (← starts.getObj?).size == expected.length do throw "Wrong root inventory"
  let mut roots := #[]
  for (scene,h) in expected do
    let some entry := p.scenes.findIdx? (· == scene) | throw s!"Unknown entry {scene}"
    let row ← (← starts.getObjVal? s!"{scene}/{h}").getNat?
    unless row < rows.size do throw "Invalid root"
    roots := roots.push (Root.mk scene h entry row)
  unless scores.size == (if air then 0 else rows.size) &&
      heard.all (fun i => air && rows[i]?.any (·.site == "seen241+415282")) &&
      rows.all (fun r => r.children.all (· < rows.size)) do throw "Invalid planner rows"
  let d := Required.levels rows.size (rows[·]!.children) (roots.map (·.row)) rows.size
  unless d.all (· != 0) do throw "Orphan planner row"
  return ⟨rows,roots,scores,heard⟩

namespace Dispatch

def copySites (i : Nat) : Loc × Loc :=
  (⟨"seen241",414302 + i*14⟩,⟨"seen163",32 + i*18⟩)

def copyBlocks (rows : Array Row) : Bool :=
  (List.range 69).all fun i =>
    let (save,load) := copySites i
    SourceSim.fetch rows save == some ⟨save,.set (12001+i) (.read (1+i)),save.pc+14⟩ &&
    SourceSim.fetch rows load == some ⟨load,.set (1+i) (.read (12001+i)),load.pc+18⟩

/-- Both continuations of every test are checked under complementary conditions.
Each menu descends into every child at the same caller stack. -/
def certify (p : Compiled) (g : Graph) (air : Bool) (missing : Array String)
    (nodes : Json) (source : Array Row) : Except String Unit := do
  let metrics ← if air then pure unrestricted else Kanon.measurements p source g.scores
  let deny := Guard.index missing.toList
  if !air then
    let mut gainsBySite : Std.HashMap String (Array Int) := {}
    for h : i in [:g.rows.size] do
      let r := g.rows[i]
      if r.children.isEmpty then continue
      let gains ← match gainsBySite[r.site]? with
        | some gains => pure gains
        | none =>
          let options ← (← (← nodes.getObjVal? r.site).getObjVal? "options").getArr?
          let gains ← options.mapM fun opt => (opt.getObjVal? "score" >>= Json.getInt?)
          gainsBySite := gainsBySite.insert r.site gains
          pure gains
      unless Kanon.scoreEdges g.rows g.scores i gains do throw s!"Score edge at {r.site}"
  let rankTable := Reduction.ranks p g.rows
  for r in g.roots do
    let valid := if !air then
        Kanon.validateWith rankTable p metrics g.scores g.rows r.entry r.row r.history deny
      else if r.scene == "seen163" then Air.bird p deny g.rows r.entry r.row r.history
      else
        let safe := Guard.protect deny (atExit g.rows unrestricted Air.completion)
        let post := Air.chain p g.rows safe g.roots[3]!.entry g.roots[3]!.row g.roots[4]!.row g.heard
        Reduction.checkWith rankTable p g.rows r.entry r.row {} (Guard.protect deny post)
    unless valid do throw s!"VM partition rejected at {r.scene}/{r.history}"

/-- Automatic steps stop at the first menu or chapter exit. -/
inductive Boundary (p : Compiled) (rows : Rows) (i : Nat) : State → Prop where
  | done {c} {ks : List Cursor} {s line op} (fetch : p.program.fetch c = some ⟨line,op⟩)
      (shape : match op with
        | .menu _ n => rows[i]?.any (fun r =>
          r.site == site p c line && r.children.size == n)
        | .returnmenu => ks.isEmpty && rows[i]?.any (fun r =>
          r.site == site p c line && r.children.isEmpty)
        | _ => false) :
      Boundary p rows i (state c ks s)
  | more {s t} (move : transition p.program s .advance = some t)
      (live : t.cursor ≠ none) (tail : Boundary p rows i t) : Boundary p rows i s

theorem first {p rows post q s} (m : Matches p rows post q s) :
    Boundary p rows q.2.2 (state q.1 q.2.1 s) := by
  induction m with
  | exit f e b name leaf => exact .done f (by simpa [e,b,name] using leaf)
  | menu f b name n => exact .done f (by simp [b,name,n])
  | advance move _ _ ih => exact .more move (by simp [state]) ih

end Dispatch
end KeyGuides
