import KeyGuides.Gallery

namespace KeyGuides.Sibling

structure Window where
  scene : String
  start : Nat
  stop : Nat
  offsets : List Nat
  deriving Lean.FromJson

def windows (build vm table : Lean.Json) : Except String (Array Window) := do
  for key in ["build","sha256"] do
    let pin ← build.getObjVal? key
    unless (← vm.getObjVal? key) == pin && (← table.getObjVal? key) == pin do
      throw "Wrong sibling archive"
  Lean.fromJson? (← table.getObjVal? "windows")

structure Contrast where
  answers : List Nat
  sibling : Nat
  start : Nat
  other : Nat
  stop : Nat
  positive : List Nat
  negative : List Nat
  deriving Lean.FromJson

def unique (a : Contrast) := a.positive.filter fun pc => !a.negative.contains pc

def distinct (w : Window) (a : Contrast) (count : Nat) (first : Option Nat) :=
  w.start == a.start && w.stop == a.stop && w.offsets == a.positive &&
  (unique a).length == count && (unique a).head? == first && count > 0 &&
  decide a.positive.Nodup && a.positive.all (fun pc => a.start ≤ pc && pc < a.stop) &&
  a.negative == a.positive.filter (a.other ≤ ·)

/-- The two raw fetch windows are checked by replay. Only coordinates
strictly before their common tail may contribute to this contrast. -/
theorem sibling_message_span {w a count first} (ok : distinct w a count first = true) :
    unique a = w.offsets.filter (· < a.other) ∧ (unique a).length = count ∧ ∀ pc ∈ unique a,
      a.start ≤ pc ∧ pc < a.stop ∧ pc < a.other ∧ pc ∉ a.negative := by
  simp [distinct] at ok
  refine ⟨?_,ok.1.1.1.1.1.2,fun pc h => ?_⟩
  · rw [ok.1.1.1.1.1.1.2,unique,ok.2]
    apply List.filter_congr
    intro pc mem
    by_cases h : pc < a.other <;> simp [mem,h,Nat.not_le.mpr,Nat.le_of_not_lt]
  obtain ⟨mem,miss⟩ := List.mem_filter.mp h
  have range := ok.1.2 pc mem
  have out : pc ∉ a.negative := by simpa using miss
  exact ⟨range.1,range.2,by simpa [ok.2,mem] using out,out⟩

theorem quiet_zero (n : Int) (h : 0 ≤ n) : n ≤ 0 ↔ ¬ n ≠ 0 := by omega

abbrev Position := Machine Loc

def move (s : Position) (r : Row) (a : Action) : Except String Position :=
  match execute s r.fall r.op a with
  | some t => .ok t
  | none => .error "Illegal sibling action"

def fetch (rows : Array Row) (s : Position) : Except String (Loc × Row) := do
  let some c := s.cursor | throw "Unexpected title"
  let some r := SourceSim.fetch rows c | throw "Missing raw PC"
  return (c,r)

/-- Both arms use the very same saved machine and the same continuation
(zero at each intervening menu). Stop at the first boundary after the test. -/
def window (rows : Array Row) (s : Position) (scene site : String) (wanted : Bool)
    (start stop : Nat) (excluded : List Nat) : Except String Unit := do
  let mut state := s
  let mut hit := false
  let mut found := false
  for _ in [:rows.size] do
    let (c,r) ← fetch rows state
    if c.scene == scene && excluded.any (fun pc => c.pc ≤ pc && pc < r.loc.pc) then
      throw "Sibling reaches a claimed exclusive message"
    if c.scene == scene && c.pc == start then
      unless r.loc.pc ≥ stop && (hit || (!wanted && site != "seen140+302966")) do throw "Bad message interval"
      found := true
    match r.op with
    | .menu .. | .returnmenu =>
      if found then return
      if hit then throw "Crossed first boundary"
      state ← move state r (.choose 0)
    | .test e _ =>
      if r.loc.key == site then
        unless (e.eval state.regs != 0) == wanted do throw "Wrong sibling polarity"
        hit := true
      state ← move state r .advance
    | _ => state ← move state r .advance
  throw "Missing sibling interval"

def check (rows : Array Row) (air : Bool) (site : String) (prior : List Required.Pick)
    (pick : Required.Pick) (a : Contrast) : Except String Unit := do
  if site == "seen140+302966" then
    let loc := fun n => Loc.mk "seen140" n
    unless SourceSim.fetch rows (loc 302966) == some ⟨loc 302966,.test (.bin .le (.read 6006) (.lit 0)) (loc 302998),302990⟩ &&
        SourceSim.fetch rows (loc 302990) == some ⟨loc 302990,.jump (loc 308516),302998⟩ &&
        SourceSim.fetch rows (loc 302998) == SourceSim.fetch rows (loc 308516) &&
        SourceSim.fetch rows (loc 308516) == some ⟨loc 308516,.test (.bin .ne (.read 6006) (.lit 0)) (loc 308548),308540⟩ do
      throw "Broken counter interval"
  let mut s : Position := ⟨some ⟨if air then "seen170" else "seen050",0⟩,[],{}⟩
  let mut answers := a.answers
  let mut progress := 0
  for _ in [:rows.size*2] do
    let (_,r) ← fetch rows s
    match r.op with
    | .returnmenu =>
      unless air && r.loc.key == "seen241+415282" && s.stack.isEmpty do throw "Invalid handoff"
      s := ⟨some ⟨"seen163",0⟩,[],Replay.project s.regs⟩
    | .menu .. =>
      if r.loc.key == pick.1 then
        unless site.startsWith (r.loc.scene ++ "+") do throw "Wrong sibling scene"
        unless answers.isEmpty && progress == prior.length && a.sibling != pick.2 do throw "Wrong prefix"
        window rows (← move s r (.choose pick.2)) r.loc.scene site true a.start a.stop []
        window rows (← move s r (.choose a.sibling)) r.loc.scene site false a.other a.stop (unique a)
        return
      let j::rest := answers | throw "Short prefix"
      answers := rest
      if prior[progress]? == some (r.loc.key,j) then progress := progress+1
      s ← move s r (.choose j)
    | _ => s ← move s r .advance
  throw "Missing sibling menu"

structure Trace where
  state : Position
  spans : List (Loc × Nat) := []
  tests : List (String × Bool) := []
  picks : List Required.Pick := []

/-- Replay up to (but without executing) the named row. Keep the skipped
interval before it, including when the destination is a SELECT. -/
def trace (rows : Array Row) (s : Position) (answers : List Nat) (dest : String) :
    Except String Trace := do
  let mut t : Trace := ⟨s,[],[],[]⟩
  let mut rest := answers
  for _ in [:rows.size] do
    let (c,r) ← fetch rows t.state
    t := {t with spans := (c,r.loc.pc)::t.spans}
    if r.loc.key == dest then
      unless rest.isEmpty do throw "Unused prefix"
      return t
    match r.op with
    | .menu .. =>
      let j::js := rest | throw s!"Missing answer at {r.loc.key}"
      rest := js
      t := {t with state := ← move t.state r (.choose j), picks := (r.loc.key,j)::t.picks}
    | .test e _ =>
      t := {t with state := ← move t.state r .advance, tests := (r.loc.key,e.eval t.state.regs != 0)::t.tests}
    | _ => t := {t with state := ← move t.state r .advance}
  throw "Missing contrast destination"

def fetched (t : Trace) (scene : String) (pc : Nat) :=
  t.spans.any fun (l,stop) => l.scene == scene && l.pc ≤ pc && pc < stop

def difference (a b : Trace) (w : Window) :=
  w.offsets.filter fun pc => fetched a w.scene pc && !fetched b w.scene pc

theorem difference_sound {a b w pc} (h : pc ∈ difference a b w) :
    pc ∈ w.offsets ∧ fetched a w.scene pc = true ∧ fetched b w.scene pc = false := by
  simpa [difference] using h

def loads (cmds : List Gallery.Command) (t : Trace) (id : Nat) :=
  cmds.any fun c => Gallery.image c && c.resource == id && t.spans.any (Gallery.covers c)

def exclusive (cmds : List Gallery.Command) (a b : Trace) (l : Loc) :=
  cmds.any fun c => Gallery.image c && c.scene == l.scene && c.pc == l.pc &&
    a.spans.any (Gallery.covers c) && !loads cmds b c.resource

def observed (ws : Array Window) (t : Trace) (scene : String) (start : Nat) :
    Except String Window := do
  let some w := ws.find? (fun w => w.scene == scene && w.start == start)
    | throw "Missing raw message window"
  unless t.spans.contains (⟨scene,start⟩,w.stop) && decide w.offsets.Nodup &&
      w.offsets.all (fun pc => start ≤ pc && pc < w.stop) do throw "Window outside trace"
  return w

def origin : Position := ⟨some ⟨"seen050",0⟩,[],{}⟩

def bathroom (rows : Array Row) (ws : Array Window) (cmds : List Gallery.Command)
    (answers bypass : List Nat) : Except String Unit := do
  let gate := "seen166+129488"
  let menu := "seen166+129518"
  let join := "seen166+137840"
  let yes ← trace rows origin answers gate
  let no ← trace rows origin bypass gate
  let door ← trace rows yes.state [] menu
  let (_,r) ← fetch rows door.state
  let .menu _ 2 := r.op | throw "Expected bathroom SELECT"
  let inside ← trace rows door.state [0] join
  let back ← trace rows door.state [1] join
  let skip ← trace rows no.state [] join
  let a ← observed ws inside "seen166" 129686
  let b ← observed ws back "seen166" 137374
  let images := cmds.filter fun c => Gallery.image c && c.resource == 1074
  unless yes.picks.contains ("seen120+201484",1) && no.picks.contains ("seen120+201484",0) &&
      door.tests == [(gate,false)] && skip.tests == [(gate,true)] &&
      inside.picks == [(menu,0)] && back.picks == [(menu,1)] &&
      a.offsets.length == 48 && b.offsets.length == 3 &&
      images.map (fun c => (c.scene,c.pc,c.opcode)) == [("seen166",130026,0x37)] &&
      exclusive cmds inside back ⟨"seen166",130026⟩ &&
      !loads cmds door 1074 && !loads cmds skip 1074 do throw "Incorrect bathroom outcomes"

/-- Both arms start at the same saved machine. In particular the council
sibling jumps over the positive test and its messages have lower PCs. -/
def compareTraces (rows : Array Row) (ws : Array Window) (cmds : List Gallery.Command)
    (ayu : Bool) (answers : List Nat) (count : Nat) (first : Option Nat) :
    Except String Unit := do
  let scene := if ayu then "seen090" else "seen198"
  let menu := if ayu then "seen090+224514" else "seen198+220698"
  let site := if ayu then "seen090+224632" else "seen198+220860"
  let fork ← trace rows origin answers menu
  let a ← trace rows fork.state [if ayu then 0 else 1] (if ayu then "seen090+238408" else "seen198+235666")
  let b ← trace rows fork.state [if ayu then 1 else 0] (if ayu then "seen090+253938" else "seen198+235666")
  let w ← observed ws a scene (if ayu then 224696 else 228818)
  let other ← observed ws b scene (if ayu then 249330 else 220892)
  let delta := difference a b w
  unless a.tests.contains (site,true) && !b.tests.contains (site,true) &&
      delta == w.offsets && delta.length == count && delta.head? == first &&
      difference b a other == other.offsets do throw "Wrong message difference"
  if ayu then
    let (_,r) ← fetch rows a.state
    let .menu .. := r.op | throw "Missing follow-up menu"
    unless fork.picks.contains ("seen050+40286",0) && fork.state.regs.read 2 == 0 &&
        b.tests.contains (site,false) do throw "Incorrect unpacking prefix"
  else
    unless !b.tests.contains (site,false) && loads cmds a 10407 && loads cmds b 10407 &&
        !exclusive cmds a b ⟨scene,235122⟩ do throw "Shared council image"

end KeyGuides.Sibling
