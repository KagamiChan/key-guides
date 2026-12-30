import KeyGuides.Causality

namespace KeyGuides.Display
open Lean Condition

structure Gate where
  site : String
  yesPass : Bool
  pick : Option Required.Pick
  bit : Option Nat
  yes : String
  no : String
  deriving Inhabited

structure Path where
  pick : Required.Pick
  rows : Array Nat
  via : List (String × Bool)
  target : String
  deriving ToJson, Inhabited

abbrev Gates := Std.HashMap String Gate

def follow (gates : Gates) (history : Nat) (picks : List Required.Pick)
    (id : String) : Nat → List (String × Bool) × String
  | 0 => ([],id)
  | n+1 =>
    match gates[id]? with
    | none => ([],id)
    | some s =>
      let yes := s.pick.any picks.contains || s.bit.any history.testBit
      let tail := follow gates history picks (if yes then s.yes else s.no) n
      ((id,yes == s.yesPass)::tail.1,tail.2)

def advance (watch : List Required.Pick) (m : List Required.Pick) (a : Required.Pick) :=
  if watch.contains a && !m.contains a then a::m else m

def agrees (g : Graph) (pick : Required.Pick) (predict : List Required.Pick → String)
    (i : Nat) (m : List Required.Pick) (j : Nat) :=
  (g.rows[i]!.site,j) != pick || predict m == g.rows[g.rows[i]!.children[j]!]!.site

/-- The history projection is closed under every legal answer. Equality
of destinations alone is never used to choose a gate polarity. -/
theorem display_first_iff {g : Graph} {watch t pick predict i m j}
    (ok : Monitor.Table.closed g [] (advance watch) t (agrees g pick predict) = true)
    (path : Monitor.Table.AtRow g [] (advance watch) i m)
    (b : i < g.rows.size) (v : j < g.rows[i].children.size)
    (same : (g.rows[i].site,j) = pick) (dest : String) :
    predict m = dest ↔ g.rows[g.rows[i].children[j]]!.site = dest := by
  have h := Monitor.Table.all_prefixes ok path b v
  simp [agrees,getElem!_pos,b,v,same] at h
  rw [h]

inductive Resolved (gates : Gates) (ends : Std.HashSet String) : String → String → List Gate → Prop where
  | stop {id} (h : ends.contains id = true) : Resolved gates ends id id []
  | merge {id s y ys zs} (h : gates[id]? = some s)
      (left : Resolved gates ends s.yes y ys) (right : Resolved gates ends s.no y zs) :
      Resolved gates ends id y ys
  | branch {id s y z ys zs} (h : gates[id]? = some s) (distinct : y ≠ z)
      (known : (s.pick.isSome || s.bit.isSome) = true)
      (left : Resolved gates ends s.yes y ys) (right : Resolved gates ends s.no z zs) :
      Resolved gates ends id id ({s with yes := y, no := z} :: ys ++ zs)

/-- Reconverging tests disappear before computing the observations to retain. -/
def resolve (gates : Gates) (ends : Std.HashSet String) (id : String) :
    Nat → Option {r : String × List Gate // Resolved gates ends id r.1 r.2}
  | 0 => none
  | n+1 => do
    if h : ends.contains id then return ⟨(id,[]),.stop h⟩
    let some ⟨s,h⟩ := (gates[id]?).attach | none
    let ⟨(y,ys),left⟩ ← resolve gates ends s.yes n
    if eq : s.yes = s.no then return ⟨(y,ys),.merge h left (eq ▸ left)⟩
    let ⟨(z,zs),right⟩ ← resolve gates ends s.no n
    if eq : y = z then return ⟨(y,ys),.merge h left (eq.symm ▸ right)⟩
    else if known : s.pick.isSome || s.bit.isSome then
      return ⟨(id,{s with yes := y, no := z} :: ys ++ zs),.branch h eq known left right⟩
    else none

theorem resolve_sound {gates ends id n r} (h : resolve gates ends id n = some r) :
    Resolved gates ends id r.val.1 r.val.2 ∧
      ∀ s ∈ r.val.2, s.yes ≠ s.no ∧ (s.pick.isSome || s.bit.isSome) = true := by
  obtain ⟨⟨dest,xs⟩,cert⟩ := r
  clear h
  refine ⟨cert,?_⟩
  change ∀ s ∈ xs, _
  change Resolved gates ends id dest xs at cert
  induction cert with
  | stop => simp
  | merge _ _ _ ih _ => exact ih
  | branch _ ne known _ _ l r =>
    intro s hs
    simp only [List.cons_append,List.mem_cons,List.mem_append] at hs
    rcases hs with rfl | a | b
    · exact ⟨ne,known⟩
    · exact l s a
    · exact r s b

def pathCheck (g : Graph) (path : Path) :=
  !path.rows.isEmpty && !path.via.isEmpty && path.rows.toList.all fun i =>
    (g.rows[i]?.bind fun row => do
      guard (row.site == path.pick.1)
      let child ← row.children[path.pick.2]?
      return (← g.rows[child]?).site) == some path.target

def Exact (g : Graph) (path : Path) : Prop :=
  path.rows ≠ #[] ∧ path.via ≠ [] ∧ ∀ i ∈ path.rows.toList,
    ∃ row child dest, g.rows[i]? = some row ∧ row.site = path.pick.1 ∧
      row.children[path.pick.2]? = some child ∧ g.rows[child]? = some dest ∧ dest.site = path.target

theorem pathCheck_sound {g path} (ok : pathCheck g path = true) : Exact g path := by
  obtain ⟨pos,ok⟩ := Bool.and_eq_true_iff.mp ok
  simp at pos
  refine ⟨pos.1,pos.2,fun i hi => ?_⟩
  have h := eq_of_beq (List.all_eq_true.mp ok i hi)
  cases e : g.rows[i]? <;> simp [e,guard] at h
  rename_i row
  split at h <;> simp [failure] at h
  cases c : row.children[path.pick.2]? <;> simp [c] at h
  rename_i child
  cases d : g.rows[child]? <;> simp [d] at h
  exact ⟨row,child,_,rfl,by assumption,c,d,h⟩

def Prediction (g : Graph) (watch : List Required.Pick) (pick : Required.Pick)
    (route : List Required.Pick → List (String × Bool) × String) : Prop :=
  ∀ i m j, Monitor.Table.AtRow g [] (advance watch) i m →
    ∀ b : i < g.rows.size, ∀ v : j < g.rows[i].children.size, (g.rows[i].site,j) = pick →
      (route m).2 = g.rows[g.rows[i].children[j]]!.site

def checkPrediction (g : Graph) (watch : List Required.Pick) (pick : Required.Pick)
    (route : List Required.Pick → List (String × Bool) × String) :
    Except String {t : Monitor.Table (List Required.Pick) // Prediction g watch pick route ∧
      t = Monitor.Table.build g [] (advance watch)} := do
  let t := Monitor.Table.build g [] (advance watch)
  if h : Monitor.Table.closed g [] (advance watch) t (agrees g pick (fun m => (route m).2)) then
    return ⟨t,fun _ _ _ path b v same => (display_first_iff h path b v same _).mpr rfl,rfl⟩
  else throw s!"Inconsistent display for {pick}"

def gatesOf (stages : Array ScopedStage) : Gates :=
  stages.foldl (fun gates (_,s) =>
    let pick := if s.basis.getObjValD "kind" == .str "picked" then s.pick else none
    let axis := [Kanon.mai,Kanon.nayuki].find? fun a => s.basis.getObjValD "axis" == .str a.id
    gates.insert s.site ⟨s.site,s.yesPass,pick,axis.map (·.bit),s.yes,s.no⟩) {}

def boundaries (g : Graph) : Std.HashSet String :=
  g.rows.foldl (fun set r => set.insert r.site) {}

def groups (g : Graph) (steps : List Gate) :=
  if steps.any (·.bit.isSome) then g.roots.map (fun r => #[r]) else #[g.roots]

def observations (steps : List Gate) := (steps.filterMap Gate.pick).eraseDups

def predict (steps : List Gate) (group : Array Root) (pick : Required.Pick) (start : String) :=
  let tree := steps.foldl (fun t s => t.insert s.site s) ({} : Gates)
  fun m => follow tree group[0]!.history (advance (observations steps) m pick) start steps.length

/-- Every merged row retains its own history group and unfiltered gate trace.
Table membership is an overapproximation. Universal prediction uses closure. -/
def Origin (g : Graph) (stages : Array ScopedStage) (starts : Array Start) (pick : Required.Pick)
    (via : List (String × Bool)) (target : String) (i : Nat) : Prop :=
  ∃ id start steps, (pick,id) ∈ starts ∧ Resolved (gatesOf stages) (boundaries g) id start steps ∧
    ∃ group ∈ groups g steps,
      let domain := {g with roots := group}
      let watch := observations steps
      let route := predict steps group pick start
      Prediction domain watch pick route ∧
      ∃ m ∈ (Monitor.Table.build domain [] (advance watch))[i]!, route m = (via,target)

def Explained (g : Graph) (stages : Array ScopedStage) (starts : Array Start) (path : Path) : Prop :=
  Exact g path ∧ ∃ full, path.via.Sublist full ∧
    ∀ i ∈ path.rows, Origin g stages starts path.pick full path.target i

abbrev Recorded (g : Graph) (stages : Array ScopedStage) (starts : Array Start) :=
  {r : Path // ∀ i ∈ r.rows, Origin g stages starts r.pick r.via r.target i}

theorem derive_sound {g stages starts} (r : Recorded g stages starts)
    (keep : String × Bool → Bool)
    (ok : pathCheck g {r.val with via := r.val.via.filter keep} = true) :
    Explained g stages starts {r.val with via := r.val.via.filter keep} :=
  ⟨pathCheck_sound ok,r.val.via,List.filter_sublist _,r.property⟩

def derive (g : Graph) (stages : Array ScopedStage) (starts : Array Start) :
    Except String {paths : Array Path // ∀ path ∈ paths, Explained g stages starts path} := do
  let gates := gatesOf stages
  let ends := boundaries g
  let mut paths : Array (Recorded g stages starts) := #[]
  let mut live : Std.HashSet (String × Bool) := {}
  for ha : a in starts do
    let pick := a.1
    let some ⟨(start,steps),resolved⟩ := resolve gates ends a.2 (gates.size + 1) | continue
    if steps.isEmpty then continue
    let watch := observations steps
    let mut routes : Array (Recorded g stages starts) := #[]
    for hg : group in groups g steps do
      let domain := {g with roots := group}
      let route := predict steps group pick start
      let table ← checkPrediction domain watch pick route
      -- Lean 4.16 retains a stack frame per row when this loop runs in Except.
      let collected : Except String (Std.HashSet (String × Bool) × Array (Recorded g stages starts)) := Id.run do
        let mut live := live
        let mut routes := routes
        for h : i in [:g.rows.size] do
          if g.rows[i].site != pick.1 then continue
          for hm : m in table.val[i]! do
            let via := (route m).1
            let target := (route m).2
            have origin : Origin g stages starts pick via target i :=
              ⟨a.2,start,steps,ha,resolved,group,hg,table.property.1,m,by rw [← table.property.2]; exact hm,rfl⟩
            for arm in via do live := live.insert arm
            if let some k := routes.findIdx? (·.val.via == via) then
              let some ⟨r,prior⟩ := routes[k]? | return .error "Invalid display group"
              if r.rows.contains i then continue
              if eq : pick = r.pick ∧ via = r.via ∧ target = r.target then
                routes := routes.set! k ⟨{r with rows := r.rows.push i},by
                  intro j hj
                  simp at hj
                  rcases hj with old | rfl
                  · exact prior j old
                  · simpa only [eq.1,eq.2.1,eq.2.2] using origin⟩
              else return .error "Mixed display routes"
            else routes := routes.push ⟨⟨pick,#[i],via,target⟩,by simpa using origin⟩
        return .ok (live,routes)
      let (nextLive,nextRoutes) ← collected
      live := nextLive
      routes := nextRoutes
    paths := paths ++ routes
  let keep := fun (id,pass) => live.contains (id,!pass)
  let mut visible : Array {path // Explained g stages starts path} := #[]
  for r in paths do
    let via := r.val.via.filter keep
    if via.isEmpty then continue
    let path := {r.val with via}
    let ok ← Replay.requireProof (pathCheck g path = true) "Invalid merged display path"
    visible := visible.push ⟨path,derive_sound r keep ok.down⟩
  return ⟨visible.map Subtype.val,by
    intro path h
    obtain ⟨x,_,rfl⟩ := Array.mem_map.mp h
    exact x.property⟩

abbrev Dest := Std.HashMap String String

def consistent (dest : Dest) (s : Stage) :=
  let y := dest.getD s.yes s.yes
  let n := dest.getD s.no s.no
  dest[s.site]? == some (if y == n then y else s.site)

def Normal (stages : Array ScopedStage) (dest : Dest) : Prop :=
  ∀ item ∈ stages, let s := item.2
    let y := dest.getD s.yes s.yes
    let n := dest.getD s.no s.no
    dest[s.site]? = some (if y = n then y else s.site)

theorem normalize_sound {stages : Array ScopedStage} {dest}
    (ok : stages.toList.all (fun item => consistent dest item.2) = true) : Normal stages dest := by
  intro item h
  simpa [consistent] using List.all_eq_true.mp ok item (by simpa using h)

/-- Only eliminate a checkpoint when its two normalized destinations
agree. In particular this says nothing about stores or emitted events. -/
def normalize (stages : Array ScopedStage) : Except String {dest // Normal stages dest} := do
  let mut dest := ({} : Std.HashMap String String)
  let mut pending := stages.map Prod.snd
  for _ in [:stages.size] do
    if pending.isEmpty then break
    let mut rest := #[]
    for s in pending do
      if pending.any (fun a => a.site == s.yes || a.site == s.no) then
        rest := rest.push s
      else
        let y := dest.getD s.yes s.yes
        let n := dest.getD s.no s.no
        dest := dest.insert s.site (if y == n then y else s.site)
    pending := rest
  unless pending.isEmpty do throw "Cyclic display checkpoints"
  if h : stages.toList.all (fun item => consistent dest item.2) then
    return ⟨dest,normalize_sound h⟩
  else throw "Inconsistent normalized checkpoint"

def dimension (g : Graph) (target : String) :=
  match g.rows.find? (·.site == target) with
  | some r => if r.children.isEmpty then "ending" else "nextMenu"
  | none => "checkpoint"

def collapse (g : Graph) (yes no : String) : Json :=
  if yes == no then Json.mkObj [("dimension",.str (dimension g yes)),("target",.str yes)]
  else .null

theorem collapse_sound {g yes no claim} (nonempty : claim ≠ Json.null)
    (ok : collapse g yes no = claim) :
    yes = no ∧ claim = Json.mkObj [("dimension",.str (dimension g yes)),("target",.str yes)] := by
  unfold collapse at ok
  split at ok
  · exact ⟨eq_of_beq (by assumption),ok.symm⟩
  · exact False.elim (nonempty ok.symm)

open Reduction Observation

inductive Classification (p : Compiled) (g : Graph) (air : Bool) (s : Stage) :
    String → Option Flip → Prop where
  | localBasis (h : s.pick = none) : Classification p g air s "localEquivalence" none
  | causal {w : Flip} {r : Root} (pick : s.pick = some w.pick) (root : r ∈ g.roots)
      (history : r.history = w.history) (scene : r.scene = if air then "seen170" else "seen050")
      (flips : let start := state ⟨r.entry,0⟩ [] (if air then {} else Kanon.initial w.history)
        w.pick.2 ≠ w.alternative ∧ FiresAfter p s.site start (w.inputs w.pick.2) s.yesPass ∧
        FiresAfter p s.site start (w.inputs w.alternative) (!s.yesPass)) :
      Classification p g air s "independentCausal" (some w)
  | separated {a} (pick : s.pick = some a)
      (stable : ∀ (r : Root) t log b (w : Flip), r ∈ g.roots.toList → r.scene ≠ "seen163" →
        History p (state ⟨r.entry,0⟩ [] (Separator.initialStore air r)) t log → w.pick.1 = a.1 →
        ¬ (FiresAfter p s.site t (w.inputs w.pick.2) b ∧
           FiresAfter p s.site t (w.inputs w.alternative) (!b))) :
      Classification p g air s "nonFlippable" none

def classify (p : Compiled) (g : Graph) (seen : Replay.Seen) (air : Bool) (s : Stage) (fuel : Nat) :
    Except String {result : String × Option Flip // Classification p g air s result.1 result.2} := do
  match pick : s.pick with
  | none => return ⟨("localEquivalence",none),.localBasis pick⟩
  | some a =>
    if let some ⟨w,ok⟩ := witness p g seen air s.site s.yesPass a fuel then
      return ⟨("independentCausal",some w),by
        obtain ⟨same,r,root,history,scene,h⟩ := ok
        exact .causal (same.symm ▸ pick) root history scene (independent_causal h)⟩
    let some ⟨q,same,ok⟩ := Separator.find p g seen air s.site a.1 s.yesPass
      | throw s!"Undecided choice causality at {s.site} for {a.1}"
    return ⟨("nonFlippable",none),.separated pick (fun _ _ _ _ _ root fresh path menu =>
      Separator.no_flip ok root fresh path (menu.trans same.symm))⟩

def auditJson {p c} (air : Bool) (entry : String) (s : Stage) (events : Array Json)
    (strength : String) (causal : Option Flip) (shown : Bool) (shared : Json) (f : Fork p c) :=
  let counters := fun (writes : List Slot) =>
    writes.filter fun k => !air && [6002,6003,6005,6006].contains k
  let triggers := events.filterMap fun e =>
    let t := e.getObjValD "trigger"
    if t.getObjValD "site" == .str s.site then some (t.getObjValD "pass") else none
  Json.mkObj [("site",.str s.site),("linked",toJson (entry == "seen163")),
    ("basis",s.basis.getObjValD "kind"),("pick",toJson s.pick),("yesPass",toJson s.yesPass),
    ("strength",.str strength),
    ("witness",toJson causal),("shown",toJson shown),("collapse",shared),
    ("eventArms",.arr triggers),("passCounters",toJson (counters f.pass.writes)),
    ("failCounters",toJson (counters f.fail.writes))]

def Audited (p : Compiled) (g : Graph) (air : Bool) (stages : Array ScopedStage)
    (paths : Array Path) (events : Array Json) (json : Json) : Prop :=
  ∃ item ∈ stages, ∃ dest : Dest, ∃ strength causal c, ∃ f : Fork p c,
    let s := item.2
    let y := dest.getD s.yes s.yes
    let n := dest.getD s.no s.no
    let shared := collapse g y n
    Normal stages dest ∧ Classification p g air s strength causal ∧
    site p c f.line = s.site ∧
    ((paths.any fun path => path.via.any (·.1 == s.site)) = true → shared = Json.null) ∧
    (shared ≠ Json.null → y = n ∧ shared = Json.mkObj [("dimension",.str (dimension g y)),("target",.str y)]) ∧
    json = auditJson air item.1 s events strength causal
      (paths.any fun path => path.via.any (·.1 == s.site)) shared f

theorem audit_sound {p g air stages paths events}
    (entries : Array {j // Audited p g air stages paths events j}) :
    ∀ j ∈ entries.map Subtype.val, Audited p g air stages paths events j := by
  intro j h
  obtain ⟨a,_,rfl⟩ := Array.mem_map.mp h
  exact a.property

def checkVisibility (shown : Bool) (shared : Json) :
    Except String (PLift (shown = true → shared = Json.null)) :=
  if h : shown then
    match shared with
    | .null => .ok ⟨fun _ => rfl⟩
    | _ => .error "Collapsed live question"
  else .ok ⟨fun yes => (h yes).elim⟩

def audit (p : Compiled) (g : Graph) (seen : Replay.Seen) (air : Bool)
    (stages : Array ScopedStage) (paths : Array Path) (events : Array Json)
    (source : Array Row) : Except String (Array {j // Audited p g air stages paths events j}) := do
  let ⟨dest,normal⟩ ← normalize stages
  let mut out := #[]
  let mut pcs := ({} : Std.HashMap String Cursor)
  for r in source do
    if let .test .. := r.op then pcs := pcs.insert r.loc.key (address source p.scenes r.loc)
  for h : item in stages do
    let s := item.2
    let ⟨(strength,causal),cert⟩ ← classify p g seen air s (source.size * 2)
    let shown := paths.any fun path => path.via.any (·.1 == s.site)
    let shared := collapse g (dest.getD s.yes s.yes) (dest.getD s.no s.no)
    let visible ← checkVisibility shown shared
    let some f := fork p pcs[s.site]! source.size | throw "Missing arm interval"
    let same ← Replay.requireProof (site p pcs[s.site]! f.line = s.site) "Wrong audit interval"
    out := out.push ⟨auditJson air item.1 s events strength causal shown shared f,
      item,h,dest,strength,causal,_,f,normal,cert,same.down,visible.down,
      fun live => collapse_sound live rfl,rfl⟩
  return out

end KeyGuides.Display
