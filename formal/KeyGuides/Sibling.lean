import KeyGuides.Replay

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

end KeyGuides.Sibling
