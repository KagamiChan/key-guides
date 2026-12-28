import KeyGuides.Replay

namespace KeyGuides.Persistence
open Lean Reduction

/-- A fetch traverses the skipped records up to and including its retained instruction.
Keep the raw PC until after the observation. Relocation loses jumps into this gap. -/
structure Span where
  start : Loc
  row : Row

def Span.visits (x : Span) (w : Loc) : Prop :=
  x.start.scene = w.scene ∧ x.start.pc ≤ w.pc ∧ w.pc ≤ x.row.loc.pc

inductive Trace (rows : Array Row) : Machine Loc → List Span → Prop where
  | entry (scene : String) (s : Store) : Trace rows ⟨some ⟨scene,0⟩,[],s⟩ []
  | step {c stack s r a t xs}
      (before : Trace rows ⟨some c,stack,s⟩ xs)
      (fetch : SourceSim.fetch rows c = some r)
      (move : execute (Machine.mk (some c) stack s) r.fall r.op a = some t) :
      Trace rows t (⟨c,r⟩ :: xs)

/-- Exclude all entrances strictly after a record through the terminal,
including calls and saved return addresses. Fallthrough from inside is legal. -/
def outside (w : Loc) (endPC : Nat) (l : Loc) :=
  l.scene != w.scene || l.pc ≤ w.pc || endPC < l.pc

def cut (rows : Array Row) (w : Loc) (endPC : Nat) :=
  w.pc ≤ endPC && rows.all fun r =>
    (outside w endPC r.fall || (r.loc.scene == w.scene && w.pc ≤ r.loc.pc && r.loc.pc ≤ endPC)) &&
    match r.op with
    | .test _ d | .call d | .jump d => outside w endPC d
    | _ => true

private def Safe (w : Loc) (n : Nat) (s : Machine Loc) :=
  (∀ c ∈ s.cursor, outside w n c = true) ∧ ∀ c ∈ s.stack, outside w n c = true

private theorem safe_move {w n c stack s a t} {r : Row}
    (ok : Safe w n ⟨some c,stack,s⟩)
    (fall : outside w n r.fall = true)
    (dst : (match r.op with
      | .test _ d | .call d | .jump d => outside w n d
      | _ => true) = true)
    (move : execute (Machine.mk (some c) stack s) r.fall r.op a = some t) :
    Safe w n t := by
  obtain ⟨l,op,after⟩ := r
  cases op <;> cases a <;> simp [execute,guard] at move dst
  all_goals try split at move
  all_goals try subst t
  all_goals try cases stack
  all_goals simp_all [Safe,execute,guard,failure]
  all_goals subst t; simp_all [Safe]

private theorem avoids {rows w n t xs} (checked : cut rows w n = true)
    (path : Trace rows t xs) (miss : ∀ x ∈ xs, ¬ x.visits w) : Safe w n t := by
  induction path with
  | entry => simp [Safe,outside]
  | @step c stack s r a t xs before fetch move ih =>
    have ok := ih fun x h => miss x (by simp [h])
    have hc := ok.1 c (by simp)
    have mem := List.mem_filter.mp (List.mem_of_find?_eq_some fetch)
    have h := Array.all_eq_true_iff_forall_mem.mp (Bool.and_eq_true_iff.mp checked).2 r
      (Array.mem_toList.mp mem.1)
    obtain ⟨fall,dst⟩ := Bool.and_eq_true_iff.mp h
    apply safe_move ok _ dst move
    rcases Bool.or_eq_true_iff.mp fall with good | inside
    · exact good
    exfalso
    apply miss ⟨c,r⟩ (by simp)
    have scene := eq_of_beq mem.2
    have le : c.pc ≤ r.loc.pc := by simpa using List.find?_some fetch
    simp [outside,← scene] at hc
    simp at inside
    exact ⟨scene.symm.trans inside.1.1,by change c.pc ≤ w.pc; simp [inside.1.1] at hc; omega,inside.1.2⟩

/-- A path ending with an executed EXIT must have traversed the marked byte
offset. This does not assign a Steamworks effect to that record. -/
theorem marker_on_all_paths {rows w n c stack s xs r}
    (checked : cut rows w n = true)
    (path : Trace rows ⟨some c,stack,s⟩ xs)
    (fetch : SourceSim.fetch rows c = some r)
    (atExit : r.loc = ⟨w.scene,n⟩) :
    ∃ x ∈ (Span.mk c r :: xs), x.visits w := by
  by_cases h : ∃ x ∈ xs, x.visits w
  · obtain ⟨x,hx,v⟩ := h
    exact ⟨x,by simp [hx],v⟩
  have ok := (avoids checked path fun x hx v => h ⟨x,hx,v⟩).1 c (by simp)
  have scene := eq_of_beq (List.mem_filter.mp (List.mem_of_find?_eq_some fetch)).2
  have le : c.pc ≤ r.loc.pc := by simpa using List.find?_some fetch
  simp [atExit] at scene le
  simp [outside,← scene] at ok
  have bound := (Bool.and_eq_true_iff.mp checked).1
  simp at bound
  exact ⟨⟨c,r⟩,by simp,scene.symm,by change c.pc ≤ w.pc; omega,by simpa [atExit] using bound⟩

private theorem same_fetch {xs : List Row} {a b : Nat} {r t : Row}
    (f : xs.find? (a ≤ ·.loc.pc) = some r)
    (g : xs.find? (b ≤ ·.loc.pc) = some t) (ab : a ≤ b) (br : b ≤ r.loc.pc) : r = t := by
  induction xs with
  | nil => contradiction
  | cons x xs ih =>
    by_cases h : a ≤ x.loc.pc
    · simp [List.find?,h] at f
      subst x
      simpa [List.find?,br] using g
    · exact ih (by simpa [List.find?,h] using f)
        (by simpa [List.find?,show ¬ b ≤ x.loc.pc by omega] using g)

/-- At a retained site, traversal means actual execution, even if the
register already held the same value on entry. -/
theorem retained_visit {rows xs t w write}
    (path : Trace rows t xs) (binding : SourceSim.fetch rows w = some write)
    (hit : ∃ x ∈ xs, x.visits w) : ∃ x ∈ xs, x.row = write := by
  induction path with
  | entry => simp at hit
  | @step c stack s r a t xs before fetch move ih =>
    obtain ⟨x,hx,v⟩ := hit
    rcases List.mem_cons.mp hx with rfl | rest
    · refine ⟨⟨c,r⟩,by simp,?_⟩
      have scene : c.scene = w.scene := v.1
      unfold SourceSim.fetch at fetch binding
      rw [scene] at fetch
      exact same_fetch fetch binding v.2.1 v.2.2
    · obtain ⟨y,m,e⟩ := ih ⟨x,rest,v⟩
      exact ⟨y,by simp [m],e⟩

def clearWrite (rows : Array Row) (exit : Loc) (r : Row) (k : Slot) :=
  r.loc.scene == exit.scene && r.loc.pc < exit.pc && r.op == .set k (.lit 1) &&
  SourceSim.fetch rows r.loc == some r && cut rows r.loc exit.pc

theorem clear_write {rows exit r k c stack s xs last}
    (checked : clearWrite rows exit r k = true)
    (path : Trace rows ⟨some c,stack,s⟩ xs)
    (fetch : SourceSim.fetch rows c = some last) (loc : last.loc = exit) :
    r.op = .set k (.lit 1) ∧ ∃ x ∈ xs, x.row = r := by
  simp [clearWrite] at checked
  obtain ⟨⟨⟨⟨scene,lt⟩,op⟩,binding⟩,ok⟩ := checked
  refine ⟨op,?_⟩
  have hit := marker_on_all_paths ok path fetch (by rw [scene,loc])
  apply retained_visit path binding
  obtain ⟨y,hy,visit⟩ := hit
  rcases List.mem_cons.mp hy with rfl | mem
  · have sc : c.scene = r.loc.scene := visit.1
    unfold SourceSim.fetch at fetch binding
    rw [sc] at fetch
    have e := same_fetch fetch binding visit.2.1 visit.2.2
    rw [← e,loc] at lt
    omega
  exact ⟨y,mem,visit⟩

def clears (air : Bool) :=
  if air then Air.clears else [Kanon.nayuki,Kanon.mai].map fun a => (a.register,a.exit)

def noGrants (claims : Json) := claims == .arr #[]

/-- One decoded varS1, CG or music byte in the pinned AIR and Kanon merge
loops. The model assumes corresponding live and incoming byte positions. -/
def mergeByte (live incoming : BitVec 8) := live ||| incoming

theorem merge_preserves (live incoming : BitVec 8) (i : Fin 8)
    (set : live.getLsbD i = true) : (mergeByte live incoming).getLsbD i = true := by
  simp [mergeByte,set]

theorem merge_after_clear_iff (live incoming : BitVec 8) (i : Fin 8) :
    (mergeByte (live &&& ~~~(BitVec.twoPow 8 i.val)) incoming).getLsbD i = true ↔
      incoming.getLsbD i = true := by
  simp [mergeByte,BitVec.getLsbD_twoPow,i.isLt]

/-- Pointwise model for any corresponding varS1, CG or music byte.
    Only completed system snapshots are represented on disk. -/
structure SystemBank where
  live : BitVec 8
  disk : BitVec 8
  deriving DecidableEq

namespace SystemBank

def directMerge (s : SystemBank) : SystemBank :=
  { s with live := mergeByte s.live s.disk }

-- A failed read includes missing and rejected files. Only startup clears first.
def secondLoad (s : SystemBank) (readOK : Bool) : SystemBank :=
  if readOK then directMerge { s with live := 0 } else s

def startupLoad (s : SystemBank) (readOK : Bool) : SystemBank :=
  let cleared := { s with live := 0 }
  if readOK then cleared.directMerge else cleared

def midPlay (s : SystemBank) (value : BitVec 8) : SystemBank := { s with live := value }

/-- One completed save or ending snapshot, excluding interrupted writes. -/
def flush (s : SystemBank) : SystemBank := { s with disk := s.live }

def crashRestart (s : SystemBank) : SystemBank := s.startupLoad true

theorem load_orders (s : SystemBank) :
    s.startupLoad true = s.secondLoad true ∧ (s.startupLoad true).live = s.disk ∧
    (s.startupLoad false).live = 0 ∧ s.secondLoad false = s := by
  simp [startupLoad,secondLoad,directMerge,mergeByte]

theorem unflushed_lost (s : SystemBank) (value : BitVec 8) :
    (s.midPlay value).crashRestart = ⟨s.disk,s.disk⟩ := by
  simp [crashRestart,startupLoad,directMerge,mergeByte,midPlay]

theorem flushed_survives (s : SystemBank) (value : BitVec 8) :
    (s.midPlay value).flush.crashRestart = ⟨value,value⟩ := by
  simp [crashRestart,startupLoad,directMerge,mergeByte,flush,midPlay]

theorem flushed_clear (s : SystemBank) (i : Fin 8) :
    ((s.midPlay (s.live &&& ~~~(BitVec.twoPow 8 i.val))).flush.crashRestart.live).getLsbD i = false := by
  rw [flushed_survives]
  simp [BitVec.getLsbD_twoPow,i.isLt]

end SystemBank

/-- Scenario contents are separate from both copies of the system banks. -/
def reloadScenarioSlot {α : Type} (current : SystemBank × α) (slot : α) : SystemBank × α :=
  (current.1,slot)

theorem reload_preserves {α : Type} (s : SystemBank) (current slot : α) :
    (reloadScenarioSlot (s,current) slot).1 = s ∧
    (reloadScenarioSlot (s,current) slot).1.flush.crashRestart = ⟨s.live,s.live⟩ := by
  exact ⟨rfl,s.flushed_survives s.live⟩

-- Unicorn checks the load orders. Steam observations support completed
-- snapshots and old-slot retention on sampled histories. Their correspondence
-- to native execution, title admission and external effects remains conditional.
def gaps := #["titleAdmission","nativeReset","diskPersistence","reloadPrecedence",
  "opaqueOpcodeEffects","steamGrant","galleryMusicCompletion"]

/-- Cross-check the independently scanned records against retained instructions.
Auxiliary scripts have no story entries and are never promoted to roots. -/
def verify (air : Bool) (vm audit : Json) (rows : Array Row) (g : Graph) :
    Except String Unit := do
  unless (← audit.getObjVal? "sha256") == (← vm.getObjVal? "sha256") &&
      (← audit.getObjVal? "build") == (← vm.getObjVal? "build") &&
      (← audit.getObjVal? "gaps") == toJson gaps &&
      (← audit.getObjVal? "incomingCallsOrTransfers") == .arr #[] &&
      (← audit.getObjVal? "literalKeys") == .arr #[] &&
      noGrants (← audit.getObjVal? "grants") do throw "Unsupported persistence or Steam claim"
  let roots : List String ← fromJson? (← audit.getObjVal? "roots")
  unless decide (roots.Perm (g.roots.toList.map (·.scene)).eraseDups) do throw "Entry inventory"
  let mut copies := #[]
  let mut writes := #[]
  let mut tests := #[]
  for r in rows do
    let key := toJson r.loc.key
    match r.op with
    | .set k (.read src) => copies := copies.push (Json.arr #[key,toJson k,toJson src])
    | .set k (.lit v) =>
      if k ≥ 12000 || (air && (k == 19 || k == 61)) then
        writes := writes.push (Json.arr #[key,toJson k,toJson v])
    | .test (.bin _ (.read k) _) _ =>
      if k ≥ 12000 || (air && (k == 19 || k == 61)) then
        tests := tests.push (Json.arr #[key,toJson k])
    | _ => pure ()
  let rawTests ← (← audit.getObjVal? "tests").getArr?
  let story ← rawTests.filterM fun t => do
    return !(← (← t.getArrVal? 0).getStr?).startsWith "_"
  unless (← audit.getObjVal? "copies") == .arr copies &&
      (← audit.getObjVal? "writes") == .arr writes && tests == story do
    throw "Persistence inventory differs from VM"
  if air then
    let some first := rows.find? (fun r => r.loc.key == g.rows[g.roots[3]!.row]!.site)
      | throw "Missing bird boundary"
    for i in [:69] do
      let (save,load) := Dispatch.copySites i
      unless cut rows save 415282 && first.loc.scene == load.scene && cut rows load first.loc.pc do
        throw s!"Bypassable DREAM copy {save.key} / {load.key}"
  for (k,id) in clears air do
    let some exit := rows.find? (fun r => r.loc.key == id && r.op == .returnmenu)
      | throw "Unknown clear exit"
    let some write := rows.findRev? (fun r => r.loc.scene == exit.loc.scene &&
        r.loc.pc < exit.loc.pc && r.op == .set k (.lit 1)) | throw "Missing clear write"
    unless clearWrite rows exit.loc write k do throw s!"Bypassable clear at {id}"

/-- Newest first. Completed snapshots, successful clear-before-load startup
and independent scenario slots are assumptions of this model. -/
inductive Action (α : Type) where
  | finish (episode : α)
  | flush
  | crashRestart
  | reloadScenarioSlot (old : Store)
  | query

structure Journal (α : Type) where
  live : List α := []
  disk : List α := []
  scenario : Store := {}

structure Snapshots where
  live : Store := {}
  disk : Store := {}
  scenario : Store := {}

namespace Journal
variable {α : Type}

def step (s : Journal α) : Action α → Journal α
  | .finish e => {s with live := e :: s.live, scenario := {}}
  | .flush => {s with disk := s.live}
  | .crashRestart => ⟨s.disk,s.disk,{}⟩
  | .reloadScenarioSlot old => {s with scenario := old}
  | .query => s

def run (s : Journal α) (xs : List (Action α)) := xs.foldl step s

theorem durable (s : Journal α) (xs : List (Action α)) (h : s.disk <:+ s.live) :
    s.disk <:+ (s.run xs).disk ∧ (s.run xs).disk <:+ (s.run xs).live := by
  induction xs generalizing s with
  | nil => exact ⟨List.suffix_refl _,h⟩
  | cons a xs ih =>
    have move : s.disk <:+ (s.step a).disk ∧ (s.step a).disk <:+ (s.step a).live := by
      cases a with
      | finish e => exact ⟨List.suffix_refl _,h.trans (List.suffix_cons _ _)⟩
      | flush => exact ⟨h,List.suffix_refl _⟩
      | crashRestart => exact ⟨List.suffix_refl _,List.suffix_refl _⟩
      | _ => exact ⟨List.suffix_refl _,h⟩
    obtain ⟨d,l⟩ := ih _ move.2
    exact ⟨move.1.trans d,l⟩

end Journal

end KeyGuides.Persistence
