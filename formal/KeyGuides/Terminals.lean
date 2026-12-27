import KeyGuides.Persistence

namespace KeyGuides.Terminals
open Lean Reduction

def markerAt (markers : Array (Loc × Nat)) (loc : Loc) : Option Nat :=
  (markers.find? fun (m,_) => m.scene == loc.scene && m.pc + 14 == loc.pc).map Prod.snd

theorem marker_owner {markers loc n} (h : markerAt markers loc = some n) :
    ∃ m, (m,n) ∈ markers ∧ m.scene = loc.scene ∧ m.pc + 14 = loc.pc := by
  unfold markerAt at h
  generalize f : markers.find? _ = a at h
  cases a with
  | none => contradiction
  | some pair =>
    obtain ⟨m,v⟩ := pair
    change some v = some n at h
    cases h
    exact ⟨m,Array.mem_of_find?_eq_some f, by simpa [beq_iff_eq] using Array.find?_some f⟩

/-- The retained EXIT opcode is a one-step title return with no implicit re-entry. -/
theorem title_bound {p : Program} {c line} (f : p.fetch c = some ⟨line,.returnmenu⟩)
    (s : Store) :
    transition p (state c [] s) .advance = some ⟨none,[],s⟩ ∧
    ∀ a, transition p ⟨none,[],s⟩ a = none := by
  simp [transition,state,f,execute,guard]

def exact (expected actual : Array String) :=
  decide (expected.toList.Perm actual.toList)

def markerInventory (ids : List Nat) (n : Nat) :=
  decide (ids.Perm ((List.range n).map (·+1)))

def verify (air : Bool) (vm nodes audit : Json) (source : Array Row) (g : Graph) :
    Except String (Array String × Json × Array String) := do
  let mut markers := #[]
  for item in ← (← vm.getObjVal? "markers").getArr? do
    let #[s,i,n] ← item.getArr? | throw "Invalid marker"
    markers := markers.push (Loc.mk (← s.getStr?) (← i.getNat?),← n.getNat?)
  let n ← (← (← vm.getObjVal? "opcodes").getObjVal? "0x17a").getNat?
  unless markerInventory (markers.toList.map Prod.snd) n do
    throw "Invalid marker inventory"
  let tails := markers.map fun (m,k) =>
    Json.arr #[toJson m.scene,toJson m.pc,toJson k,toJson (m.pc+14)]
  unless (← audit.getObjVal? "markers") == .arr tails do throw "Raw marker tail mismatch"
  let mut exits := #[]
  let mut info := #[]
  let mut absent := #[]
  let mut options := 0
  let mut menus := 0
  let mut owned := 0
  let live := Guard.index (g.rows.toList.map (·.site))
  let program ← (← vm.getObjVal? "program").getArr?
  for r in source, raw in program do
    let id := r.loc.key
    match r.op with
    | .menu _ width =>
      if live.contains id then
        menus := menus + 1
        options := options + width
      else absent := absent.push id
    | .returnmenu =>
      let node ← nodes.getObjVal? id
      let exitId ← raw.getArrVal? 3 >>= Json.getNat?
      unless (← node.getObjVal? "exitId") == toJson exitId do throw s!"Exit operand mismatch {id}"
      let marker : Option Nat ← fromJson? (node.getObjValD "marker")
      unless marker == markerAt markers r.loc && live.contains id do throw s!"Exit mismatch {id}"
      if marker.isSome then
        let w := Loc.mk r.loc.scene (r.loc.pc - 14)
        unless Persistence.cut source w r.loc.pc && SourceSim.fetch source w == some r do
          throw s!"Unproved marker path at {id}"
        owned := owned + 1
      let clear := ((Persistence.clears air).find? (·.2 == id)).map Prod.fst
      exits := exits.push id
      info := info.push <| Json.mkObj [("site",toJson id),("markerOnAllPaths",toJson marker),
        ("clear",toJson clear),("exitId",toJson exitId)]
    | _ => pure ()
  let closure ← vm.getObjVal? "with_carry"
  let known := (← (← closure.getObjVal? "exits").getObj?).fold (fun a k _ => k :: a) []
  unless owned == n && exact exits known.toArray &&
      (← closure.getObjVal? "missing_exits") == .arr #[] &&
      (← closure.getObjVal? "menus") == toJson menus &&
      (← closure.getObjVal? "options") == toJson options &&
      (← closure.getObjVal? "missing_menus") == toJson absent do throw "Incorrect physical inventory"
  return (exits,.arr info,absent)

/-- A menu missing from the checked quotient cannot occur in any VM prefix. -/
theorem unreachable {p : Compiled} {rows post q s u c k n line}
    (m : Matches p rows post q s)
    (absent : ∀ r ∈ rows, r.site ≠ site p c line)
    (reach : Reachable p.program (state q.1 q.2.1 s) u)
    (pos : u.cursor = some c) (f : p.program.fetch c = some ⟨line,.menu k n⟩) : False := by
  have live : Guard.Live p rows post u := by
    clear pos
    induction reach with
    | refl => exact .inr ⟨_,_,_,_,rfl,m⟩
    | step _ run ih => exact Guard.closed run ih
  rcases live with idle | ⟨x,stack,t,i,rfl,ok⟩
  · simp [idle] at pos
  cases Option.some.inj pos
  cases ok with
  | exit h => simp [f] at h
  | advance step => simp [transition,state,f,execute] at step
  | menu h b name =>
    simp [f] at h
    exact absent _ (Array.getElem_mem b) (by rw [name,← h.1])

end KeyGuides.Terminals
