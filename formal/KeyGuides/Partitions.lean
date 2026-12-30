import KeyGuides.Condition

namespace KeyGuides.Condition
open Lean Reduction

structure Claim where
  basis : Basis
  yes : Bool

def candidates (air : Bool) (seen : Replay.Seen) (id : String) (r : Slot) (a b : Replay.Sample) :
    Array Claim := Id.run do
  if air && r == 69 then return #[⟨.phase .returnVisit,id != "seen230+32"⟩]
  if air && r == 93 then return #[⟨.phase .secondSearch,true⟩]
  if !air then
    for axis in [Kanon.nayuki,Kanon.mai] do
      if r == axis.register then return #[⟨.priorClear axis,false⟩]
  if r ≥ 100 && !(r == 6006 && id.startsWith "seen198+") then return #[]
  let mut out := #[]
  for (yes,pos,neg) in [(false,b,a),(true,a,b)] do
    for h : i in [:seen.picks.size] do
      if pos.every.testBit i && !neg.somePick.testBit i then
        let (menu,j) := seen.picks[i]
        out := out.push ⟨.picked menu j,yes⟩
        if a.linked then out := out.push ⟨.carried menu j,yes⟩
  return out

def Basis.readsInitial : Basis → Bool
  | .priorClear _ => true
  | .not b => b.readsInitial
  | .all a b | .any a b => a.readsInitial || b.readsInitial
  | .picked .. | .written .. | .visited .. | .observed .. | .carried .. | .threshold .. | .phase .. => false

private theorem independent (b : Basis) (h : b.readsInitial = false) (s : Store)
    (m : Memory) (yes no : Formula) :
    decideBasis {} m yes no b = decideBasis s m yes no b := by
  induction b generalizing yes no with
  | priorClear => contradiction
  | not b ih => exact ih h no yes
  | all a b ia ib | any a b ia ib =>
    simp [Basis.readsInitial] at h
    simp only [decideBasis,ia h.1,ib h.2]
  | phase which => cases which <;> rfl
  | _ => rfl

def checkRoots (p : Compiled) (q : Query) (roots : List (Nat × Store)) :=
  if q.basis.readsInitial then
    roots.all fun (e,s) => check p {q with initial := s} e
  else Monitor.checkAll p (spec {q with initial := {}}).toPlan roots

theorem checkRoots_sound {p : Compiled} {q : Query} {roots e s}
    (ok : checkRoots p q roots = true) (root : (e,s) ∈ roots) :
    check p {q with initial := s} e = true := by
  unfold checkRoots at ok
  split at ok
  · exact List.all_eq_true.mp ok _ root
  · rename_i h
    have free := Bool.eq_false_iff.mpr h
    have req : requirement {q with initial := {}} = requirement {q with initial := s} := by
      funext m ks id pass
      simp only [requirement,meaning]
      split
      · rfl
      · split
        · rfl
        · apply independent
          split <;> exact free
    have passed := (Monitor.checkAll_sound ok root).1
    simp only [spec,req] at passed
    exact passed

def monitorRoots (air : Bool) (roots : Array Root) : List (Nat × Store) :=
  roots.toList.map fun r => (r.entry,if air then {} else Kanon.initial r.history)

def certify (p : Compiled) (g : Graph) (air : Bool) (id : String) (linkedScope : Bool)
    (claim : Claim) : Bool :=
  let tests := ({} : Std.HashMap String (List Cursor × Bool)).insert id ([],claim.yes)
  -- Monitor.calculate enters seen163 through the DREAM handoff.
  let roots := if air then g.roots.filter (·.scene != "seen163") else g.roots
  !roots.isEmpty && checkRoots p ⟨claim.basis,{},tests,linkedScope,none,{}⟩ (monitorRoots air roots)

/-- Attribute direct gains to the indexed answer, including converging
answers. Keep conditional gains at their actual write. The graph proposes
the attribution; counter_history checks it against the VM on every path. -/
def contributions (nodes : Json) (seen : Replay.Seen) (k : Slot) (writes : Kanon.Ledger) :
    Except String Contributions := do
  let mut out : Contributions := {}
  let mut remaining := writes
  if k == 6002 then
    for (menu,j) in seen.picks do
      let options ← (← nodes.getObjVal? menu).getObjVal? "options" >>= Json.getArr?
      let some option := options[j]? | throw "Missing counter answer"
      let mut id ← option.getObjVal? "target" >>= Json.getStr?
      for _ in [:2] do
        if let some (.add d) := writes[id]? then
          if d > 0 then
            out := out.insert (.answered menu j) (.add d)
            remaining := remaining.erase id
          break
        let node ← nodes.getObjVal? id
        if node.getObjValD "kind" != .str "set" then break
        id ← node.getObjVal? "target" >>= Json.getStr?
    unless out.size == 18 do throw s!"Unexpected direct contributions {out.size}"
  for (id,change) in remaining.toList do out := out.insert (.wrote id) change
  return out

def histories (p : Compiled) (g : Graph) (air : Bool) (source : Array Row) (nodes : Json) (seen : Replay.Seen) : Except String Unit := do
  if air then
    let root := g.roots[0]!
    for (menu,base) in Air.savedPicks do
      for j in [:3] do
        unless check p ⟨.picked menu j,{},{},false,some (base+j),{}⟩ root.entry do
          throw s!"Invalid saved pick {menu}/{j}"
    unless check p ⟨.picked Air.heardPick.1 Air.heardPick.2,{},{},false,some 12019,{}⟩ root.entry do
      throw "Invalid heard class"
  else
    let roots := monitorRoots false g.roots
    for k in [6002,6003,6006] do
      let inv := Kanon.counterTests source k
      unless inv.size == (if k == 6002 then 12 else if k == 6003 then 6 else 15) do
        throw s!"Missing counter tests {k}"
      let writes ← contributions nodes seen k (← Kanon.ledger source k)
      unless Monitor.checkAll p (counterPlan k writes inv) roots do
        throw s!"Invalid counter {k}"

def question : Basis → Except String Json
  | .picked id i => pure <| Json.mkObj [("kind",.str "picked"),("menu",.str id),("index",toJson i)]
  | .carried id i => pure <| Json.mkObj [("kind",.str "carried"),("menu",.str id),("index",toJson i)]
  | .priorClear a => pure <| Json.mkObj [("kind",.str "priorClear"),("axis",.str a.id)]
  | .threshold 6005 n => pure <| Json.mkObj [("kind",.str "threshold"),("minimum",toJson n)]
  | .phase f => pure <| Json.mkObj [("kind",.str "phase"),
      ("phase",.str (if f == .secondSearch then "secondSearch" else "returnVisit"))]
  | _ => throw "No reader template for this basis"


structure Stage where
  site : String
  basis : Json
  yesPass : Bool
  yes : String
  no : String
  deriving ToJson

/-- The first history reaching an arm can skip the very menu under study. -/
def sampleAt (seen : Replay.Seen) (menu id : String) (pass : Bool) :
    Option (Nat × List Required.Pick) := do
  let key := arm id pass
  let first ← seen.examples[key]?
  if first.2.any (·.1 == menu) then return first
  (seen.alternatives[key]?.getD []).reverse.find? fun path => path.2.any (·.1 == menu)

/-- Re-run both alternatives on the pinned VM. Search failure is inconclusive. -/
def witness (p : Compiled) (g : Graph) (seen : Replay.Seen) (air : Bool)
    (id : String) (yes : Bool) (pick : Required.Pick) (fuel : Nat) : Option Flip := Id.run do
  for pass in [yes,!yes] do
    let some (history,rev) := sampleAt seen pick.1 id pass | continue
    let some root := g.roots.find? (fun r => r.history == history && r.scene ==
      (if air then "seen170" else "seen050")) | continue
    let start := state ⟨root.entry,0⟩ [] (if air then {} else Kanon.initial history)
    let xs := rev.reverse
    for (i,a) in xs.enum do
      if a.1 != pick.1 then continue
      for alt in seen.picks do
        if alt.1 != pick.1 || alt == pick || (a != pick && a != alt) then continue
        let w : Flip := ⟨history,xs.take i,pick,alt.2,xs.drop (i+1)⟩
        if counterfactual p id start yes w fuel then return some w
  return none

def Stage.pick (s : Stage) : Option Required.Pick := do
  let kind := s.basis.getObjValD "kind"
  guard (kind == .str "picked" || kind == .str "carried")
  return (← (s.basis.getObjValD "menu").getStr?.toOption,← (s.basis.getObjValD "index").getNat?.toOption)

def Stage.edges (s : Stage) := [s.yes,s.no]

def terminals (steps : List Stage) :=
  (steps.flatMap Stage.edges).eraseDups.filter fun id => !steps.any (·.site == id)

/-- Stages form an ordered decision DAG. Each non-root has a previous
parent, and every edge ends at a later check or a declared outcome. -/
def complete (steps : List Stage) (outcomes : List String) : Bool :=
  let sites := steps.map Stage.site
  !sites.isEmpty && !outcomes.isEmpty && decide sites.Nodup &&
    decide (outcomes.Perm (terminals steps)) &&
    steps.enum.all fun (i,s) =>
      (i == 0 || (steps.take i).any (·.edges.contains s.site)) &&
      s.edges.all fun id => outcomes.contains id || (sites.drop (i+1)).contains id

abbrev ScopedStage := String × Stage

def partitions (all : Array ScopedStage) : Except String (Array Json) := do
  let mut out := #[]
  let mut used : Std.HashSet String := {}
  for (entry,start) in all do
    if used.contains start.site then continue
    let mut steps := [start]
    used := used.insert start.site
    -- A short circuit has a common early result and a next test on the other edge.
    for _ in [:all.size] do
      let some prev := steps.getLast? | throw "Missing stage"
      if prev.yes == prev.no then break
      let some (_,child) := all.find? (fun (scope,s) =>
        scope == entry && !used.contains s.site && s.yes != s.no &&
        ((prev.yes == s.site && s.edges.contains prev.no) ||
         (prev.no == s.site && s.edges.contains prev.yes))) | break
      used := used.insert child.site
      steps := steps ++ [child]
    let outcomes := terminals steps
    unless complete steps outcomes do throw s!"Incomplete partition {start.site}"
    let scope := if entry == "seen163" then
        Json.mkObj [("kind",.str "linked"),("entry",.str entry),("from",.str "seen241+415282")]
      else Json.mkObj [("kind",.str "episode"),("entry",.str entry)]
    out := out.push <| Json.mkObj [("scope",scope),("steps",toJson steps),("outcomes",toJson outcomes)]
  return out

/-- Follow the common checkpoint through reconverging phase tests until
the early arm actually stops at a menu. Later tests remain in the VM. -/
def phaseArm (stages : Array ScopedStage) (g : Graph) (a : Required.Pick)
    (start : String) : Option PhaseArm := Id.run do
  let mut cursor := start
  for _ in [:stages.size] do
    let some (_,s) := stages.find? (·.2.site == cursor) | break
    let phase := (s.basis.getObjVal? "phase" >>= Lean.Json.getStr?).toOption
    if let some kind := phase then
      if g.rows.any (fun r => r.site == s.no && !r.children.isEmpty) then
        let search := kind == "secondSearch"
        let later := if search then Monitor.second a.1 else Monitor.again a.1 a.2
        return some ⟨a,s.site,search,later,s.no⟩
    else if s.yes != s.no then break
    cursor := s.no
  return none

def impact (p : Compiled) (c : Cursor) (id : String) (k : Slot) : Except String Json := do
  let some ⟨_,.test _ dst⟩ := p.program.fetch c | throw "Missing counter arm"
  let some code := p.program[c.scene]? | throw "Missing counter scene"
  let join ← if k == 6002 then do
      let some ⟨_,.jump d⟩ := p.program.fetch (next c) | throw "Missing cycle bypass"
      pure d
    else do
      let some pc := code.findIdx? (fun i => if k == 6003 then i.op == .ret else
        i.line == (if id == "seen140+302966" then 308516 else if id == "seen140+308516" then 314210 else 324570))
        | throw "Missing counter join"
      pure (Cursor.mk c.scene pc)
  unless Kanon.joins p.program join (next c) [] 32 && Kanon.joins p.program join dst [] 32 do
    throw s!"Counter arms do not rejoin before input {id}"
  let some ins := p.program.fetch join | throw "Missing join"
  let effect := if k == 6002 then "consume" else if k == 6003 then "award"
    else if id == "seen140+302966" then "trigger" else if id == "seen140+308516" then "contrast" else "branch"
  return Json.mkObj [("site",.str id),("register",toJson k),("effect",.str effect),
    ("join",.str (site p join ins.line))]

def derive (p : Compiled) (g : Graph) (air : Bool) (source : Array Row) (seen : Replay.Seen)
    (nodes : Json) : Except String (Array ScopedStage × Array Json × Array Json × List PhaseArm × List Split) := do
  histories p g air source nodes seen
  let mut stages := #[]
  let mut residuals := 0
  let mut starts := #[]
  let mut counters := #[]
  for h : scene in [:p.program.size] do
    let code := p.program[scene]
    for i in [:code.size] do
      let c := Cursor.mk scene i
      let some ins := p.program.fetch c | throw "Missing instruction"
      let id := site p c ins.line
      if let .menu k n := ins.op then
        for j in [:n] do
          if let some dest := dispatch p k j (next c) source.size then
            starts := starts.push ((id,j),dest.val)
      let .test (.bin _ (.read r) _) _ := ins.op | continue
      let .ok node := nodes.getObjVal? id | continue
      unless (← node.getObjVal? "kind") == .str "gate" do continue
      -- This gate is forced on its parent domain. Keep the gate in the
      -- checkpoint sequence without exposing its impossible sibling.
      if !air && id == "seen180+184000" then
        let prior := Basis.picked "seen130+158864" 1
        unless seen.arms.contains (arm id false) && !seen.arms.contains (arm id true) &&
            certify p g false id false ⟨prior,false⟩ do throw "Missing score prerequisite"
        let some f := fork p c source.size | throw "Missing prerequisite target"
        stages := stages.push ("seen050",⟨id,← question prior,false,f.target false,f.target true⟩)
        continue
      let some a := seen.samples[arm id true]? | continue
      let some b := seen.samples[arm id false]? | continue
      unless a.entry == b.entry do throw s!"Mixed gate entries at {id}"
      let options := if let some (_,n) := Kanon.checkpoints.find? (·.1 == id) then
          #[Claim.mk (.threshold 6005 n) false]
        else candidates air seen id r a b
      let some claim := options.find? (certify p g air id a.linked) | do
        if let some term := residual air r then
          let polarity := id == "seen241+276540"
          unless certify p g air id a.linked ⟨term,polarity⟩ do throw s!"Invalid residual {id}"
          let some f := fork p c source.size | throw s!"Missing outcomes {id}"
          stages := stages.push (a.entry,⟨id,Json.mkObj [("kind",.str "outcomes"),("expression",← expression term)],
            polarity,f.target polarity,f.target (!polarity)⟩)
          residuals := residuals + 1
          continue
        unless !air && [6002,6003,6006].contains r do throw s!"Unproved basis {id}"
        counters := counters.push (← impact p c id r)
        continue
      let basis ← question claim.basis
      let some f := fork p c source.size | throw s!"No first outcome for {id}"
      let stage : Stage := ⟨id,basis,claim.yes,f.target claim.yes,f.target (!claim.yes)⟩
      stages := stages.push (a.entry,stage)
  unless residuals == (if air then 16 else 3) && stages.size == (if air then 210 else 239) &&
      counters.size == (if air then 0 else 19) do
    throw s!"Unexpected condition inventory: {stages.size} stages, counters {counters}"
  let arms := if air then starts.toList.filterMap fun (a,id) => phaseArm stages g a id else []
  let ds := splits air
  unless arms.length == (if air then 15 else 0) && valid g arms ds do
    throw s!"Invalid decision table or phase arm ({arms.length} phase answers)"
  let answers := starts.map fun ((id,j),dest) =>
    Json.mkObj [("menu",.str id),("index",toJson j),("at",.str dest)]
  return (stages, answers, counters, arms, ds)

end KeyGuides.Condition
