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

/-- Resolve only acyclic, fully explainable subtrees. Reconverging
tests disappear before we compute the set of observations to retain. -/
def resolve (gates : Gates) (boundaries : Std.HashSet String) (id : String) :
    Nat → Option (String × List Gate)
  | 0 => none
  | n+1 => do
    if boundaries.contains id then return (id,[])
    let s ← gates[id]?
    if s.yes == s.no then return ← resolve gates boundaries s.yes n
    let (y,ys) ← resolve gates boundaries s.yes n
    let (z,zs) ← resolve gates boundaries s.no n
    if y == z then return (y,ys)
    guard (s.pick.isSome || s.bit.isSome)
    return (id,{s with yes := y, no := z} :: ys ++ zs)

def derive (g : Graph) (conditions starts : Array Json) : Except String (Array Path) := do
  let mut gates : Gates := {}
  for p in conditions do
    for s in ← (← p.getObjVal? "steps").getArr? do
      let b ← s.getObjVal? "basis"
      let kind ← b.getObjVal? "kind"
      let pick ← if kind == .str "picked" then do
          pure (some (← (← b.getObjVal? "menu").getStr?, ← (← b.getObjVal? "index").getNat?))
        else pure none
      let axis := [Kanon.mai,Kanon.nayuki].find? fun a => b.getObjValD "axis" == .str a.id
      let id ← (← s.getObjVal? "site").getStr?
      gates := gates.insert id ⟨id,← (← s.getObjVal? "yesPass").getBool?,pick,axis.map (·.bit),
        ← (← s.getObjVal? "yes").getStr?,← (← s.getObjVal? "no").getStr?⟩
  let boundaries := g.rows.foldl (fun set r => set.insert r.site) ({} : Std.HashSet String)
  let mut paths : Array Path := #[]
  let mut live : Std.HashSet (String × Bool) := {}
  for a in starts do
    let id ← (← a.getObjVal? "at").getStr?
    let some (start,steps@(_::_)) := resolve gates boundaries id gates.size | continue
    let pick := (← (← a.getObjVal? "menu").getStr?,← (← a.getObjVal? "index").getNat?)
    let watch := (steps.filterMap Gate.pick).eraseDups
    let tree := steps.foldl (fun t s => t.insert s.site s) ({} : Gates)
    let roots := if steps.any (·.bit.isSome) then g.roots.map (fun r => #[r]) else #[g.roots]
    let mut routes : Array Path := #[]
    for group in roots do
      let domain := {g with roots := group}
      let move := advance watch
      let table := Monitor.Table.build domain [] move
      let route := fun m => follow tree group[0]!.history (move m pick) start steps.length
      unless Monitor.Table.closed domain [] move table (agrees domain pick (fun m => (route m).2)) do
        throw s!"Inconsistent display for {pick}"
      -- Lean 4.16 retains a stack frame per row when this loop runs in Except.
      let (nextLive,nextRoutes) := Id.run do
        let mut live := live
        let mut routes := routes
        for h : i in [:g.rows.size] do
          if g.rows[i].site != pick.1 then continue
          for m in table[i]! do
            let (via,target) := route m
            for arm in via do live := live.insert arm
            if let some k := routes.findIdx? (·.via == via) then
              routes := routes.modify k fun r =>
                if r.rows.contains i then r else {r with rows := r.rows.push i}
            else routes := routes.push ⟨pick,#[i],via,target⟩
        return (live,routes)
      live := nextLive
      routes := nextRoutes
    paths := paths ++ routes
  return paths.filterMap fun path =>
    let via := path.via.filter fun (id,pass) => live.contains (id,!pass)
    if via.isEmpty then none else some {path with via}

/-- Only eliminate a checkpoint when its two normalized destinations
agree. In particular this says nothing about stores or emitted events. -/
def normalize (stages : Array ScopedStage) : Except String (Std.HashMap String String) := do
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
  return dest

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

def audit (p : Compiled) (g : Graph) (seen : Replay.Seen) (air : Bool)
    (stages : Array ScopedStage) (paths : Array Path) (events : Array Json)
    (source : Array Row) : Except String (Array Json) := do
  let dest ← normalize stages
  let mut out := #[]
  let mut pcs := ({} : Std.HashMap String Cursor)
  for r in source do
    if let .test .. := r.op then pcs := pcs.insert r.loc.key (address source p.scenes r.loc)
  for (entry,s) in stages do
    let pick := s.pick
    let causal := pick.bind fun a => witness p g seen air s.site s.yesPass a (source.size * 2)
    let strength ← match pick,causal with
      | none,_ => pure "localEquivalence"
      | some _,some _ => pure "independentCausal"
      | some (menu,_),none => do
        unless (Separator.find p g seen air s.site menu s.yesPass).isSome do
          throw s!"Undecided choice causality at {s.site} for {menu}"
        pure "nonFlippable"
    let shown := paths.any fun path => path.via.any (·.1 == s.site)
    let shared := collapse g (dest.getD s.yes s.yes) (dest.getD s.no s.no)
    if shown && shared != .null then throw "Collapsed live question"
    let some f := fork p pcs[s.site]! source.size | throw "Missing arm interval"
    let counters := fun (writes : List Slot) =>
      writes.filter fun k => !air && [6002,6003,6005,6006].contains k
    let triggers := events.filterMap fun e =>
      let t := e.getObjValD "trigger"
      if t.getObjValD "site" == .str s.site then some (t.getObjValD "pass") else none
    out := out.push <| Json.mkObj [("site",.str s.site),("linked",toJson (entry == "seen163")),
      ("basis",s.basis.getObjValD "kind"),("pick",toJson pick),("yesPass",toJson s.yesPass),
      ("strength",.str strength),
      ("witness",toJson causal),("shown",toJson shown),("collapse",shared),
      ("eventArms",.arr triggers),("passCounters",toJson (counters f.pass.writes)),
      ("failCounters",toJson (counters f.fail.writes))]
  return out

end KeyGuides.Display
