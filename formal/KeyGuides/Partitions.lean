import KeyGuides.Condition

namespace KeyGuides.Condition
open Lean Reduction Observation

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

structure Counter (p : Compiled) (g : Graph) (source : Array Row) where
  slot : Slot
  writes : Contributions
  checked : Monitor.checkAll p (counterPlan slot writes (Kanon.counterTests source slot))
    (monitorRoots false g.roots) = true

def histories (p : Compiled) (g : Graph) (air : Bool) (source : Array Row) (nodes : Json) (seen : Replay.Seen) :
    Except String (Array (Counter p g source)) := do
  let mut out := #[]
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
      let ok ← Replay.requireProof (Monitor.checkAll p (counterPlan k writes inv) roots = true)
        s!"Invalid counter {k}"
      out := out.push ⟨k,writes,ok.down⟩
  return out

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
    (id : String) (yes : Bool) (pick : Required.Pick) (fuel : Nat) :
    Option {w : Flip // w.pick = pick ∧ ∃ r ∈ g.roots, r.history = w.history ∧
      r.scene = (if air then "seen170" else "seen050") ∧
      counterfactual p id (state ⟨r.entry,0⟩ [] (if air then {} else Kanon.initial w.history))
        yes w fuel = true} := Id.run do
  for pass in [yes,!yes] do
    let some (history,rev) := sampleAt seen pick.1 id pass | continue
    let some ⟨⟨root,member⟩,found⟩ := (g.roots.attach.find? (fun r =>
      r.val.history == history && r.val.scene == (if air then "seen170" else "seen050"))).attach | continue
    let start := state ⟨root.entry,0⟩ [] (if air then {} else Kanon.initial history)
    let xs := rev.reverse
    for (i,a) in xs.enum do
      if a.1 != pick.1 then continue
      for alt in seen.picks do
        if alt.1 != pick.1 || alt == pick || (a != pick && a != alt) then continue
        let w : Flip := ⟨history,xs.take i,pick,alt.2,xs.drop (i+1)⟩
        if h : counterfactual p id start yes w fuel then
          return some ⟨w,rfl,root,member,by
            have eq := Array.find?_some found
            simpa [w,h,start] using eq⟩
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

def Ordered (steps : List Stage) (outcomes : List String) : Prop :=
  steps ≠ [] ∧ outcomes ≠ [] ∧ (steps.map Stage.site).Nodup ∧ outcomes.Perm (terminals steps) ∧
  ∀ x ∈ steps.enum, (x.1 = 0 ∨ ∃ parent ∈ steps.take x.1, x.2.site ∈ parent.edges) ∧
    ∀ id ∈ x.2.edges, id ∈ outcomes ∨ id ∈ (steps.map Stage.site).drop (x.1+1)

theorem complete_sound {steps outcomes} (h : complete steps outcomes = true) :
    Ordered steps outcomes := by
  simpa [complete,Ordered,and_assoc] using h

def partitionJson (entry : String) (steps : List Stage) (outcomes : List String) :=
  let scope := if entry == "seen163" then
      Json.mkObj [("kind",.str "linked"),("entry",.str entry),("from",.str "seen241+415282")]
    else Json.mkObj [("kind",.str "episode"),("entry",.str entry)]
  Json.mkObj [("scope",scope),("steps",toJson steps),("outcomes",toJson outcomes)]

def Partition (all : Array ScopedStage) (json : Json) : Prop :=
  ∃ entry steps outcomes, json = partitionJson entry steps outcomes ∧ Ordered steps outcomes ∧
    ∀ s ∈ steps, (entry,s) ∈ all

def partitions (all : Array ScopedStage) :
    Except String (Array {json // Partition all json}) := do
  let mut out := #[]
  unless decide (all.toList.map (·.2.site)).Nodup do throw "Duplicate partition checkpoint"
  let mut used : Std.HashSet String := {}
  let indexed := all.attach
  for h : item in all do
    let entry := item.1
    let start := item.2
    if used.contains start.site then continue
    let mut chain : List {s : Stage // (entry,s) ∈ all} := [⟨start,h⟩]
    used := used.insert start.site
    for _ in [:all.size] do
      let some ⟨prev,_⟩ := chain.getLast? | throw "Missing stage"
      if prev.yes == prev.no then break
      let some ⟨(scope,child),member⟩ := indexed.find? (fun x =>
        let s := x.val.2
        x.val.1 == entry && !used.contains s.site && s.yes != s.no &&
        ((prev.yes == s.site && s.edges.contains prev.no) ||
         (prev.no == s.site && s.edges.contains prev.yes))) | break
      let same ← Replay.requireProof (scope = entry) "Mixed partition scope"
      used := used.insert child.site
      chain := chain ++ [⟨child,same.down ▸ member⟩]
    let steps := chain.map Subtype.val
    let outcomes := terminals steps
    let ok ← Replay.requireProof (complete steps outcomes = true) s!"Incomplete partition {start.site}"
    out := out.push ⟨partitionJson entry steps outcomes,entry,steps,outcomes,rfl,
      complete_sound ok.down,by
        intro s hs
        obtain ⟨x,_,rfl⟩ := List.mem_map.mp hs
        exact x.property⟩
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

def impactJson (id : String) (k : Slot) (target : String) :=
  let effect := if k == 6002 then "consume" else if k == 6003 then "award"
    else if id == "seen140+302966" then "trigger" else if id == "seen140+308516" then "contrast" else "branch"
  Json.mkObj [("site",.str id),("register",toJson k),("effect",.str effect),
    ("join",.str target)]

def Impact (p : Compiled) (g : Graph) (json : Json) : Prop :=
  ∃ c line op k n dst join ins writes,
    p.program.fetch c = some ⟨line,.test (.bin op (.read k) (.lit n)) dst⟩ ∧
    p.program.fetch join = some ins ∧ json = impactJson (site p c line) k (site p join ins.line) ∧
    (∀ base s, Kanon.Rejoins p.program join base (state (next c) base s) ∧
      Kanon.Rejoins p.program join base (state dst base s)) ∧
    ∀ e initial ks r xs, (e,initial) ∈ monitorRoots false g.roots →
      History p (state ⟨e,0⟩ [] initial) (state c ks r) xs →
      let value := xs.foldl (contribute writes) 0
      let pass := Expr.eval r (.bin op (.lit value) (.lit n)) != 0
      transition p.program (state c ks r) .advance = some (state (if pass then next c else dst) ks r)

def impact {p : Compiled} {g source} (c : Cursor) (counter : Counter p g source) :
    Except String {json // Impact p g json} := do
  let some ⟨⟨line,.test (.bin op (.read slot) (.lit n)) dst⟩,fetch⟩ := (p.program.fetch c).attach
    | throw "Missing counter arm"
  let k := counter.slot
  let id := site p c line
  let same ← Replay.requireProof (slot = k) "Wrong counter register"
  let some ⟨inv,bound⟩ := ((Kanon.counterTests source k)[id]?).attach | throw "Unbound counter arm"
  let some code := p.program[c.scene]? | throw "Missing counter scene"
  let join ← if k == 6002 then do
      let some ⟨_,.jump d⟩ := p.program.fetch (next c) | throw "Missing cycle bypass"
      pure d
    else do
      let some pc := code.findIdx? (fun i => if k == 6003 then i.op == .ret else
        i.line == (if id == "seen140+302966" then 308516 else if id == "seen140+308516" then 314210 else 324570))
        | throw "Missing counter join"
      pure (Cursor.mk c.scene pc)
  let ok ← Replay.requireProof (Kanon.joins p.program join (next c) [] 32 = true ∧
    Kanon.joins p.program join dst [] 32 = true) s!"Counter arms do not rejoin before input {id}"
  let some ⟨ins,atJoin⟩ := (p.program.fetch join).attach | throw "Missing join"
  return ⟨impactJson id k (site p join ins.line),by
    have f : p.program.fetch c = some ⟨line,.test (.bin op (.read k) (.lit n)) dst⟩ := same.down ▸ fetch
    refine ⟨c,line,op,k,n,dst,join,ins,counter.writes,f,atJoin,rfl,fun base s =>
      ⟨Kanon.joins_sound ok.down.1 base s,Kanon.joins_sound ok.down.2 base s⟩,?_⟩
    intro e initial ks r xs root path
    exact counter_arm (Monitor.checkAll_sound counter.checked root).1 path f bound⟩

def encodeBasis (residual : Bool) (b : Basis) : Except String Json := do
  if residual then return Json.mkObj [("kind",.str "outcomes"),("expression",← expression b)]
  question b

def StageSound (p : Compiled) (g : Graph) (air : Bool) (item : ScopedStage) : Prop :=
  let s := item.2
  ∃ c, ∃ f : Fork p c, ∃ b residual, encodeBasis residual b = .ok s.basis ∧
    s.site = site p c f.line ∧ s.yes = f.target s.yesPass ∧ s.no = f.target (!s.yesPass) ∧
    ∀ e initial ks r m,
      (e,initial) ∈ monitorRoots air (if air then g.roots.filter (·.scene != "seen163") else g.roots) →
      Prefix p (update b) {} (state ⟨e,0⟩ [] initial) (state c ks r) m →
      ks = [] ∧ m.saved.isSome = (item.1 == "seen163") ∧
      ((meaning initial m b).eval r = true ↔ (f.expr.eval r != 0) = s.yesPass)

def makeStage {p g air id} (entry : String) (claim : Claim) (residual : Bool)
    (ok : certify p g air id (entry == "seen163") claim = true) (c : Cursor) (fuel : Nat) :
    Except String {item // StageSound p g air item} := do
  let some f := fork p c fuel | throw s!"Missing outcomes {id}"
  let same ← Replay.requireProof (id = site p c f.line) "Wrong stage coordinate"
  match h : encodeBasis residual claim.basis with
  | .error msg => throw msg
  | .ok basis =>
    return ⟨(entry,⟨id,basis,claim.yes,f.target claim.yes,f.target (!claim.yes)⟩),by
      refine ⟨c,f,claim.basis,residual,h,same.down,rfl,rfl,?_⟩
      intro e initial ks r m root path
      have checked := checkRoots_sound (Bool.and_eq_true_iff.mp ok).2 root
      exact basis_iff_arm (caller := []) (yes := claim.yes) checked path f.fetch
        (by simp [same.down])⟩

abbrev Start := Required.Pick × String

def After (p : Compiled) (a : Start) : Prop :=
  ∃ c, ∀ s, ∃ t, step p (state c [] s) (.choose a.1.2) =
    some (t,[.beforeMenu a.1.1,.answered a.1.1 a.1.2]) ∧ Automatic p t a.2

def answerJson (a : Start) :=
  Json.mkObj [("menu",.str a.1.1),("index",toJson a.1.2),("at",.str a.2)]

def phaseBound (stages : Array ScopedStage) (a : PhaseArm) :=
  stages.toList.any fun (_,s) => s.site == a.stage && s.no == a.firstMenu &&
    (s.basis.getObjVal? "phase" >>= Json.getStr?).toOption ==
      some (if a.search then "secondSearch" else "returnVisit")

structure Result (p : Compiled) (g : Graph) (air : Bool) where
  checkedStages : Array {s // StageSound p g air s}
  answers : Array {a // After p a}
  impacts : Array {j // Impact p g j}
  arms : List PhaseArm
  phases : arms.all (phaseBound (checkedStages.map Subtype.val)) = true
  checked : valid g arms (splits air) = true

def Result.starts {p g air} (r : Result p g air) := r.answers.map (answerJson ·.val)

theorem answers_sound {p g air} (r : Result p g air) {j} (h : j ∈ r.starts) :
    ∃ a, After p a ∧ j = answerJson a := by
  obtain ⟨a,_,rfl⟩ := Array.mem_map.mp h
  exact ⟨a.val,a.property,rfl⟩

def Result.stages {p g air} (r : Result p g air) := r.checkedStages.map Subtype.val
def Result.counters {p g air} (r : Result p g air) := r.impacts.map Subtype.val

theorem derive_sound {p g air} (r : Result p g air) :
    (∀ s ∈ r.stages, StageSound p g air s) ∧ (∀ j ∈ r.counters, Impact p g j) ∧
    valid g r.arms (splits air) = true := by
  refine ⟨?_,?_,r.checked⟩ <;> intro x hx <;>
    obtain ⟨a,_,rfl⟩ := Array.mem_map.mp hx <;> exact a.property

/-- The graph checks the proposed phase on all legal histories. The matching
checkpoint also has a VM proof for its basis, polarity and first successors. -/
theorem phaseArm_sound {p g air i j m a} (r : Result p g air)
    (member : a ∈ r.arms) (path : Monitor.Table.AtRow g {} (remember (watch (splits air))) i m)
    (b : i < g.rows.size) (v : j < g.rows[i].children.size)
    (same : a.pick = (g.rows[i].site,j)) :
    let after := remember (watch (splits air)) m a.pick
    (if a.search then after.second else after.again) = a.later ∧
    (g.rows[g.rows[i].children[j]]!.site = a.firstMenu ↔ a.later = false) ∧
    ∃ item ∈ r.stages, StageSound p g air item ∧ item.2.site = a.stage ∧
      item.2.no = a.firstMenu ∧ (item.2.basis.getObjVal? "phase" >>= Json.getStr?).toOption =
        some (if a.search then "secondSearch" else "returnVisit") := by
  have h := live_phase_arms r.checked path b v member same
  simp only [phaseValid,Bool.and_eq_true,beq_iff_eq] at h
  obtain ⟨item,mem,ok⟩ := List.any_eq_true.mp (List.all_eq_true.mp r.phases a member)
  have hs : item ∈ r.stages := by simpa [Result.stages] using mem
  refine ⟨h.1,by rw [← beq_iff_eq,h.2]; simp,item,hs,(derive_sound r).1 _ hs,?_⟩
  simpa [and_assoc] using ok

theorem partitions_sound {p g air} (r : Result p g air)
    (parts : Array {j // Partition r.stages j}) {j} (h : j ∈ parts.map Subtype.val) :
    ∃ entry steps outcomes, j = partitionJson entry steps outcomes ∧ Ordered steps outcomes ∧
      ∀ s ∈ steps, StageSound p g air (entry,s) := by
  obtain ⟨part,_,rfl⟩ := Array.mem_map.mp h
  obtain ⟨entry,steps,outcomes,eq,ordered,sub⟩ := part.property
  exact ⟨entry,steps,outcomes,eq,ordered,fun s hs => (derive_sound r).1 _ (sub s hs)⟩

def derive (p : Compiled) (g : Graph) (air : Bool) (source : Array Row) (seen : Replay.Seen)
    (nodes : Json) : Except String (Result p g air) := do
  let plans ← histories p g air source nodes seen
  let mut stages : Array {s // StageSound p g air s} := #[]
  let mut residuals := 0
  let mut starts : Array {a // After p a} := #[]
  let mut counters := #[]
  for h : scene in [:p.program.size] do
    let code := p.program[scene]
    for i in [:code.size] do
      let c := Cursor.mk scene i
      let some ⟨ins,fetched⟩ := (p.program.fetch c).attach | throw "Missing instruction"
      let id := site p c ins.line
      match op : ins.op with
      | .menu k n =>
        for hj : j in [:n] do
          if let some ⟨dest,ok⟩ := (dispatch p k j (next c) source.size).attach then
            starts := starts.push ⟨((id,j),dest.val),by
              have f : p.program.fetch c = some ⟨ins.line,.menu k n⟩ := by
                rw [fetched]; cases ins; simp only at op; rw [op]
              exact ⟨c,after_answer f hj.upper (fuel := source.size) (by rw [ok]; rfl)⟩⟩
      | _ => pure ()
      let .test (.bin _ (.read r) _) _ := ins.op | continue
      let .ok node := nodes.getObjVal? id | continue
      unless (← node.getObjVal? "kind") == .str "gate" do continue
      -- This gate is forced on its parent domain. Keep the gate in the
      -- checkpoint sequence without exposing its impossible sibling.
      if !air && id == "seen180+184000" then
        let prior := Basis.picked "seen130+158864" 1
        unless seen.arms.contains (arm id false) && !seen.arms.contains (arm id true) do throw "Missing score prerequisite"
        let ok ← Replay.requireProof (certify p g air id false ⟨prior,false⟩ = true) "Invalid prerequisite"
        stages := stages.push (← makeStage "seen050" ⟨prior,false⟩ false ok.down c source.size)
        continue
      let some a := seen.samples[arm id true]? | continue
      let some b := seen.samples[arm id false]? | continue
      unless a.entry == b.entry do throw s!"Mixed gate entries at {id}"
      let options := if let some (_,n) := Kanon.checkpoints.find? (·.1 == id) then
          #[Claim.mk (.threshold 6005 n) false]
        else candidates air seen id r a b
      let some ⟨claim,ok⟩ := (options.find? (certify p g air id a.linked)).attach | do
        if let some term := residual air r then
          let polarity := id == "seen241+276540"
          let proof ← Replay.requireProof (certify p g air id a.linked ⟨term,polarity⟩ = true)
            s!"Invalid residual {id}"
          stages := stages.push (← makeStage a.entry ⟨term,polarity⟩ true proof.down c source.size)
          residuals := residuals + 1
          continue
        unless !air && [6002,6003,6006].contains r do throw s!"Unproved basis {id}"
        let some plan := plans.find? (·.slot == r) | throw "Missing counter plan"
        counters := counters.push (← impact c plan)
        continue
      stages := stages.push (← makeStage a.entry claim false (Array.find?_some ok) c source.size)
  unless residuals == (if air then 16 else 3) && stages.size == (if air then 210 else 239) &&
      counters.size == (if air then 0 else 19) do
    throw s!"Unexpected condition inventory: {stages.size} stages, counters {counters.size}"
  let allStages := stages.map Subtype.val
  let arms := if air then starts.toList.filterMap fun a => phaseArm allStages g a.val.1 a.val.2 else []
  let phases ← Replay.requireProof (arms.all (phaseBound allStages) = true) "Unbound phase arm"
  let ds := splits air
  let checked ← Replay.requireProof (arms.length = (if air then 15 else 0) ∧ valid g arms ds = true)
    s!"Invalid decision table or phase arm ({arms.length} phase answers)"
  return ⟨stages,starts,counters,arms,phases.down,checked.down.2⟩

end KeyGuides.Condition
