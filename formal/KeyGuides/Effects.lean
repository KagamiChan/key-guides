import KeyGuides.Persistence

namespace KeyGuides.Persistence
open Reduction

abbrev Writes := List (Slot × Int)

def applyWrites (k : Slot) (value : Int) (writes : Writes) :=
  writes.foldl (fun old w => if k = w.1 then w.2 else old) value

def bank (k : Slot) := 12000 ≤ k && k < 13000

def tracked (air : Bool) (k : Slot) := bank k && !(air && Air.retained k)

def literalOnly (air : Bool) : Op Cursor → Bool
  | .set _ (.lit _) => true
  | .set k _ | .menu k _ => !tracked air k
  | _ => true

def record (xs : Writes) : Op Cursor → Writes
  | .set k (.lit v) => if bank k then xs ++ [(k,v)] else xs
  | _ => xs

/-- Only literal writes. Copying the DREAM record has its own certificate. -/
def expectedWrites (air : Bool) (exit : String) : Writes :=
  let extra := match exit with
    | "seen241+415282" => [12085]
    | "seen501+483426" => [12087]
    | "seen610+295948" => [12086]
    | "seen501+354776" => [12081]
    | "seen607+261632" => [12082]
    | "seen703+119682" => [12079]
    | "seen800+115280" => [12083]
    | "seen420+355798" => [12089,12088]
    | _ => []
  (extra.map (·,(1:Int))) ++ (if exit == "seen420+355798" then [(12077,(1:Int)),(12077,(0:Int))] else []) ++
    ((clears air).filterMap fun (k,id) => if id == exit then some (k,(1:Int)) else none)

structure Point where
  pc : Cursor
  stack : List Cursor := []
  writes : Writes := []
  deriving DecidableEq, Hashable

def nextPoints (x : Point) (op : Op Cursor) : List Point :=
  let y := {x with pc := next x.pc}
  match op with
  | .test _ d => [y,{x with pc := d}]
  | .jump d => [{x with pc := d}]
  | .call d => [⟨d,y.pc::x.stack,x.writes⟩]
  | .ret => match x.stack with
    | d::ks => [⟨d,ks,x.writes⟩]
    | [] => []
  | .set .. => [{y with writes := record x.writes op}]
  | .menu .. => [y]
  | .returnmenu | .stop => []

def initialPoints (g : Graph) : List Point := g.roots.toList.map fun r => ⟨⟨r.entry,0⟩,[],[]⟩

inductive At (p : Compiled) (g : Graph) : Point → Prop where
  | root {x} (h : x ∈ initialPoints g) : At p g x
  | step {x y ins} (prior : At p g x) (f : p.program.fetch x.pc = some ins)
      (move : y ∈ nextPoints x ins.op) : At p g y

theorem successor {p : Program} {c ks ins s a d rest t}
    (f : p.fetch c = some ins)
    (step : transition p (state c ks s) a = some (state d rest t)) (w : Writes) :
    Point.mk d rest (record w ins.op) ∈ nextPoints ⟨c,ks,w⟩ ins.op := by
  obtain ⟨line,op⟩ := ins
  simp only [transition,state,f,Option.bind_eq_bind,Option.bind] at step
  cases op <;> cases a <;> simp [execute,guard] at step
  all_goals try split at step
  all_goals try cases ks
  all_goals simp_all [execute,guard,nextPoints,failure,record]

/-- Both TEST successors are allowed, even unreachable ones. -/
theorem covers_step {p : Compiled} {g x ins s a d ks t}
    (h : At p g x) (f : p.program.fetch x.pc = some ins)
    (step : transition p.program (state x.pc x.stack s) a = some (state d ks t)) :
    At p g ⟨d,ks,record x.writes ins.op⟩ := by
  apply At.step h f
  exact successor f step _

abbrev Table := Std.HashSet Point

def closed (p : Compiled) (g : Graph) (air : Bool) (table : Table) :=
  (initialPoints g).all table.contains && table.toList.all fun x =>
    match p.program.fetch x.pc with
    | none => false
    | some ins =>
      (nextPoints x ins.op).all table.contains &&
      (literalOnly air ins.op &&
        (ins.op != .returnmenu || x.writes == expectedWrites air (site p x.pc ins.line)))

theorem at_mem {p g air table x}
    (ok : closed p g air table = true) (path : At p g x) : table.contains x = true := by
  obtain ⟨starts,all⟩ := Bool.and_eq_true_iff.mp ok
  have rule {y : Point} (hy : table.contains y = true) :=
    List.all_eq_true.mp all y (by simpa using hy)
  induction path with
  | root h => exact List.all_eq_true.mp starts _ h
  | step _ f move ih =>
    have h := rule ih
    rw [f] at h
    exact List.all_eq_true.mp (Bool.and_eq_true_iff.mp h).1 _ move

theorem at_rule {p g air table x ins}
    (ok : closed p g air table = true) (path : At p g x)
    (fetch : p.program.fetch x.pc = some ins) :
    literalOnly air ins.op = true ∧
    (ins.op = .returnmenu → x.writes = expectedWrites air (site p x.pc ins.line)) := by
  obtain ⟨starts,all⟩ := Bool.and_eq_true_iff.mp ok
  have rule {y : Point} (hy : table.contains y = true) :=
    List.all_eq_true.mp all y (by simpa using hy)
  have mem := at_mem ok path
  have h := rule mem
  simp only [fetch,Bool.and_eq_true] at h
  refine ⟨h.2.1,fun term => ?_⟩
  simpa [term] using h.2.2

theorem terminal_writes_iff {p g air table x line}
    (ok : closed p g air table = true) (path : At p g x)
    (exit : p.program.fetch x.pc = some ⟨line,.returnmenu⟩) (writes : Writes) :
    x.writes = writes ↔ expectedWrites air (site p x.pc line) = writes := by
  rw [(at_rule ok path exit).2 rfl]

theorem read_step {p : Program} {c ks s ins a d rest t k air xs init}
    (slot : tracked air k = true) (f : p.fetch c = some ins)
    (safe : literalOnly air ins.op = true)
    (prior : s.read k = applyWrites k init xs)
    (step : transition p (state c ks s) a = some (state d rest t)) :
    t.read k = applyWrites k init (record xs ins.op) := by
  obtain ⟨line,op⟩ := ins
  have inside := (Bool.and_eq_true_iff.mp slot).1
  simp only [transition,state,f,Option.bind_eq_bind,Option.bind] at step
  cases op <;> cases a <;> simp [execute,guard] at step
  all_goals try split at step
  all_goals simp_all [execute,guard,failure,record,Store.read_write]
  case set.advance r e =>
    rw [← step.2.2,Store.read_write]
    cases e <;> by_cases eq : k = r <;> simp_all [literalOnly,record,applyWrites,Expr.eval] <;>
      split <;> simp_all
  case menu.choose.isTrue =>
    rw [← step.2.2,Store.read_write]
    split <;> simp_all [literalOnly]

theorem episode_read {p g air table k start s c t line}
    (ok : closed p g air table = true) (slot : tracked air k = true)
    (root : Point.mk start [] [] ∈ initialPoints g)
    (run : Reachable p.program (state start [] s) (state c [] t))
    (exit : p.program.fetch c = some ⟨line,.returnmenu⟩) :
    t.read k = applyWrites k (s.read k) (expectedWrites air (site p c line)) := by
  have invariant {u} (path : Reachable p.program (state start [] s) u) :
      ∀ pc, u.cursor = some pc → ∃ xs, At p g ⟨pc,u.stack,xs⟩ ∧
        u.regs.read k = applyWrites k (s.read k) xs := by
    induction path with
    | refl =>
      intro pc eq
      cases eq
      exact ⟨[],.root root,rfl⟩
    | @step u v a _ move ih =>
      obtain ⟨_|src,ks,before⟩ := u
      · simp [transition] at move
      rintro pc eq
      obtain ⟨dest,rest,after⟩ := v
      cases eq
      obtain ⟨xs,h,read⟩ := ih src rfl
      cases f : p.program.fetch src with
      | none => simp [transition,f] at move
      | some ins =>
        exact ⟨_,covers_step h f move,read_step slot f (at_rule ok h f).1 read move⟩
  obtain ⟨xs,h,read⟩ := invariant run c rfl
  have eq : xs = _ := (at_rule ok h exit).2 rfl
  exact eq ▸ read

def explore (p : Compiled) (g : Graph) : Table := Id.run do
  let mut table : Table := {}
  let mut pending := initialPoints g
  for _ in [:p.program.foldl (fun n xs => n + xs.size) 0 + 1] do
    if pending.isEmpty then break
    let mut work := []
    for x in pending do
      if table.contains x then continue
      table := table.insert x
      let some ins := p.program.fetch x.pc | return table
      work := nextPoints x ins.op ++ work
    pending := work
  return table

def inventory (p : Compiled) (g : Graph) (air : Bool) : Bool :=
  closed p g air (explore p g)

inductive Silent (p : Program) : Cursor → Cursor → Prop where
  | refl {c} : Silent p c c
  | jump {c line d e} (f : p.fetch c = some ⟨line,.jump d⟩) (rest : Silent p d e) : Silent p c e

def joinPC (p : Program) (c : Cursor) : Nat → Option {d // Silent p c d}
  | 0 => none
  | n+1 => do
    match h : p.fetch c with
    | none => none
    | some ⟨_,.jump d⟩ =>
      let tail ← joinPC p d n
      return ⟨tail.val,.jump h tail.property⟩
    | _ => return ⟨c,.refl⟩

theorem system_input_noninterference {p c d fuel dest}
    (yes : (joinPC p c fuel).map Subtype.val = some dest)
    (no : (joinPC p d fuel).map Subtype.val = some dest)
    (ks : List Cursor) (s : Store) (pass : Bool) :
    Reachable p (state (if pass then c else d) ks s) (state dest ks s) := by
  have path : Silent p (if pass then c else d) dest := by
    cases pass <;> simp only [Bool.false_eq_true,if_false,if_true]
    · cases e : joinPC p d fuel with
      | none => simp [e] at no
      | some a => simp [e] at no; exact no ▸ a.property
    · cases e : joinPC p c fuel with
      | none => simp [e] at yes
      | some a => simp [e] at yes; exact yes ▸ a.property
  suffices ∀ origin, Reachable p origin (state (if pass then c else d) ks s) →
      Reachable p origin (state dest ks s) from this _ .refl
  clear yes no
  generalize (if pass then c else d) = start at *
  induction path with
  | refl => exact fun _ h => h
  | jump f _ ih =>
    intro origin h
    exact ih origin (.step (a := .advance) h (by simp [transition,state,f,execute]))

/-- One complete attempt includes scheduler work through the next dispatch.
    The index counts retries, excluding the successful attempt. -/
inductive Finishes {S : Type} (retry : S → S → Prop) (done : S → Prop) : S → Nat → Prop
  | stop {s} : done s → Finishes retry done s 0
  | again {s t n} : retry s t → Finishes retry done t n → Finishes retry done s (n+1)

theorem bounded {S : Type} (inv done : S → Prop) (retry : S → S → Prop) (budget : S → Nat)
    (total : ∀ s, inv s → done s ∨ ∃ t, retry s t)
    (step : ∀ s t, inv s → retry s t → inv t ∧ budget t < budget s)
    (s : S) (h : inv s) :
    ∃ n ≤ budget s, Finishes retry done s n := by
  match total s h with
  | .inl d => exact ⟨0, Nat.zero_le _, .stop d⟩
  | .inr ⟨t,r⟩ =>
    obtain ⟨ht,lt⟩ := step s t h r
    obtain ⟨n,b,f⟩ := bounded inv done retry budget total step t ht
    exact ⟨n+1, by omega, .again r f⟩
termination_by budget s

theorem no_fixed_retry {S : Type} {s : S} (budget : S → Nat) :
    ¬ budget s < budget s := Nat.lt_irrefl _

def common (p : Program) (a b : Cursor) : Option Cursor := do
  let x ← joinPC p a 16
  let y ← joinPC p b 16
  if x.val = y.val then some x.val else none

theorem arbitrary_callback {p a b dest} (ok : common p a b = some dest)
    (ks : List Cursor) (s : Store) (pass : Bool) :
    Reachable p (state (if pass then a else b) ks s) (state dest ks s) := by
  unfold common at ok
  cases ha : joinPC p a 16 <;> cases hb : joinPC p b 16 <;> simp [ha,hb] at ok
  obtain ⟨eq,rfl⟩ := ok
  apply system_input_noninterference (fuel := 16) _ _ ks s pass <;> simp_all

theorem prefix_bound {S : Type} (inv : S → Prop) (retry : S → S → Prop) (budget : S → Nat)
    (step : ∀ s t, inv s → retry s t → inv t ∧ budget t < budget s)
    (trace : Nat → S) (h : inv (trace 0)) (n : Nat)
    (run : ∀ i, i < n → retry (trace i) (trace (i+1))) :
    inv (trace n) ∧ budget (trace n) + n ≤ budget (trace 0) := by
  induction n with
  | zero => exact ⟨h, Nat.le_refl _⟩
  | succ n ih =>
    obtain ⟨hn,b⟩ := ih (fun i hi => run i (by omega))
    obtain ⟨ht,lt⟩ := step _ _ hn (run n (by omega))
    exact ⟨ht, by omega⟩

namespace Opcode

/-- Only the audited numeric setters are in scope. Native callbacks and
transitive effects must independently satisfy the support hypothesis. -/
def Frame (planner setters : List Slot) : Prop :=
  ∀ before after : Slot → Int, (∀ i, i ∉ setters → before i = after i) →
    ∀ i, i ∈ planner → before i = after i

def disjoint (planner setters : List Slot) :=
  setters.all fun i => !planner.contains i

theorem separate {planner setters} (h : disjoint planner setters = true) :
    Frame planner setters := by
  intro before after support i hi
  apply support
  intro hw
  have hn := List.all_eq_true.mp h i hw
  simp [hi] at hn

namespace AIR

def planner : List Slot :=
  List.range' 1 69 ++
  List.range' 71 14 ++
  List.range' 86 8 ++ [95,98,6001] ++
  List.range' 12001 89 ++ [24003]

def setters : List Slot := [8002,26003,26017,26033,26038,30010,30013,30020,30022,30024]

set_option maxRecDepth 4096 in
set_option maxHeartbeats 2000000 in
theorem projected : Frame planner setters := separate (by decide)

end AIR

namespace Kanon

def planner : List Slot :=
  [2,3] ++
  List.range' 5 21 ++ [27] ++
  List.range' 29 8 ++ [38] ++
  List.range' 40 20 ++
  List.range' 62 9 ++ [72] ++
  List.range' 6002 5 ++ [12001,12002,24006,24007]

def setters : List Slot := [26003,26007,26008,26017,26019,26033,26038,30010,30013,30020,30024]

set_option maxRecDepth 4096 in
set_option maxHeartbeats 2000000 in
theorem projected : Frame planner setters := separate (by decide)

end Kanon

def reads : Expr → List Slot
  | .lit _ => []
  | .read k => [k]
  | .bin _ a b => reads a ++ reads b

def registers (p : Program) : List Slot :=
  (p.toList.flatMap fun scene => scene.toList.flatMap fun i =>
    match i.op with
    | .set k e => k :: reads e
    | .test e _ => reads e
    | .menu k _ => [k]
    | .jump _ | .call _ | .ret | .returnmenu | .stop => []).eraseDups

-- The audited AIR bank includes six varS1 bits absent from retained operands.
-- Keep them in the frame and reject drift in either direction.
def reserved (air : Bool) : List Slot :=
  if air then [12070,12071,12072,12078,12080,12084] else []

def check (p : Program) (planner setters : List Slot) (unused : List Slot := []) :=
  let actual := registers p
  (actual ++ unused).mergeSort == planner && disjoint (actual ++ unused) setters

theorem projected {p planner setters unused} (ok : check p planner setters unused = true) :
    Frame (registers p ++ unused) setters :=
  separate (Bool.and_eq_true_iff.mp ok).2

def verify (p : Program) (air : Bool) :
    Except String (PLift (Frame (registers p ++ reserved air)
      (if air then AIR.setters else Kanon.setters))) := do
  let planner := if air then AIR.planner else Kanon.planner
  let setters := if air then AIR.setters else Kanon.setters
  unless (planner.length,setters.eraseDups.length) == (if air then (184,10) else (72,11)) do
    throw "Unexpected planner or setter count"
  if h : check p planner setters (reserved air) then
    return ⟨projected h⟩
  else
    let actual := registers p ++ reserved air
    throw s!"Planner registers {actual.mergeSort}, setter aliases {setters.filter actual.contains}"

theorem rejectAlias : ¬ Frame Kanon.planner (24007 :: Kanon.setters) := by
  intro h
  have bad := h (fun _ => 0) (fun i => if i = 24007 then 1 else 0)
    (by intro i hi; simp at hi; simp [hi.1]) 24007 (by decide)
  simp at bad

end Opcode

abbrev Triggers := Std.HashSet String

/-- The destination remains observable. Only jumps before it are erased. -/
inductive Quiet (p : Compiled) (events : Triggers) : Cursor → Cursor → Prop where
  | stop {c ins} (fetch : p.program.fetch c = some ins)
      (kept : ∀ d, ins.op ≠ .jump d) : Quiet p events c c
  | jump {c line d e} (fetch : p.program.fetch c = some ⟨line,.jump d⟩)
      (clear : events.contains (site p c line) = false)
      (tail : Quiet p events d e) : Quiet p events c e

def quietArm (p : Compiled) (events : Triggers) (c : Cursor) :
    Nat → Option {d // Quiet p events c d}
  | 0 => none
  | n+1 => do
    match h : p.program.fetch c with
    | none => none
    | some ⟨line,op⟩ =>
      match op with
      | .jump d =>
        if free : events.contains (site p c line) = false then
          let tail ← quietArm p events d n
          return ⟨tail.val,.jump h free tail.property⟩
        else none
      | .test .. | .set .. | .menu .. | .ret | .call .. | .returnmenu | .stop =>
        return ⟨c,.stop h (by simp)⟩

def callbackJoin (p : Compiled) (events : Triggers) (c : Cursor) (line : Nat) (d : Cursor) :
    Option Cursor := do
  guard (!events.contains (site p c line))
  let a ← quietArm p events (next c) 16
  let b ← quietArm p events d 16
  if a.val = b.val then some a.val else none

theorem callback_join {p events c line d dest}
    (ok : callbackJoin p events c line d = some dest) (ks : List Cursor) (s : Store) (pass : Bool) :
    events.contains (site p c line) = false ∧
    Quiet p events (if pass then next c else d) dest ∧
    Reachable p.program (state (if pass then next c else d) ks s) (state dest ks s) := by
  unfold callbackJoin at ok
  cases ha : quietArm p events (next c) 16 <;> cases hb : quietArm p events d 16 <;>
    cases he : events.contains (site p c line) <;> simp [ha,hb,he,guard,failure] at ok
  rename_i a b
  obtain ⟨eq,rfl⟩ := ok
  have path : Quiet p events (if pass then next c else d) a.val := by
    split
    · exact a.property
    · rw [eq]; exact b.property
  refine ⟨rfl,path,?_⟩
  suffices ∀ x y, Quiet p events x y → ∀ origin, Reachable p.program origin (state x ks s) →
      Reachable p.program origin (state y ks s) from this _ _ path _ .refl
  intro x y q
  induction q with
  | stop => exact fun _ h => h
  | jump f _ _ ih =>
    intro origin h
    exact ih origin (.step (a := .advance) h (by simp [transition,state,f,execute]))

def ordinary (e : Expr) := (Opcode.reads e).all (· < 24000)

theorem ordinary_reads {e k} (ok : ordinary e = true) (read : k ∈ Opcode.reads e) :
    k < 24000 := by simpa using List.all_eq_true.mp ok k read

inductive Callback where
  | air | mode | music160 | music166
  deriving DecidableEq

structure CallbackSite where
  kind : Callback
  pc : Nat
  prior : Nat
  joinPC : Nat
  deriving DecidableEq

def callbacks (air : Bool) : List CallbackSite :=
  if air then
    [(430682,430920),(430920,431170),(431170,431428),(431428,431678),(431678,431914),
     (431914,432178),(432178,432412),(432412,432654),(432654,483288)].map fun (pc,d) =>
      ⟨.air,pc,pc-20,d⟩
  else [⟨.mode,22712,22496,36408⟩,⟨.mode,36408,36254,49486⟩,
        ⟨.music160,154572,154404,165324⟩,⟨.music166,264716,264406,275030⟩]

namespace CallbackSite

def scene (x : CallbackSite) := match x.kind with
  | .air => "seen501" | .mode => "seen110" | .music160 => "seen160" | .music166 => "seen166"

def slot (x : CallbackSite) : Nat := match x.kind with
  | .air => 24003 | .mode => 24007 | _ => 24006

def target (x : CallbackSite) := x.pc + match x.kind with
  | .air => 40 | .mode => 38 | _ => 46

def row (x : CallbackSite) : Row :=
  ⟨⟨x.scene,x.pc⟩,.test (.bin (if x.slot == 24006 then .eq else .ne)
    (.read x.slot) (.lit 0)) ⟨x.scene,x.target⟩,x.pc+24⟩

end CallbackSite

def systemTests (p : Compiled) (air : Bool) (events : Array Lean.Json) : Bool := Id.run do
  let mut triggers : Triggers := {}
  for e in events do
    let .str id := (e.getObjValD "trigger").getObjValD "site" | return false
    triggers := triggers.insert id
  let mut pending := callbacks air
  for h : i in [:p.program.size] do
    for j in [:p.program[i].size] do
      let c := Cursor.mk i j
      let some ins := p.program.fetch c | return false
      match ins.op with
      | .set k e => unless k < 24000 && ordinary e do return false
      | .menu k _ => unless k < 24000 do return false
      | .test e d =>
        if ordinary e then continue
        let .bin cmp (.read k) (.lit 0) := e | return false
        unless cmp == (if k == 24006 then Bin.eq else Bin.ne) do return false
        let some dest := callbackJoin p triggers c ins.line d | return false
        let some target := p.program.fetch dest | return false
        let some x := pending.find? (fun x => p.scenes[i]? == some x.scene && ins.line == x.pc)
          | return false
        let offset := (p.program[i].findIdx? (·.line ≥ x.target)).getD p.program[i].size
        unless k == x.slot && d == ⟨i,offset⟩ && dest.scene == i && target.line == x.joinPC do
          return false
        pending := pending.erase x
      | _ => pure ()
  return pending.isEmpty

namespace Retry

inductive Gate where
  | counter | channel | preload | pending | transition | playback | input | asset
  | active | timer | timedChannels | resetBypass | resetMode | display | displayId
  | lookup | displayPending | layers | animation | displayMask | music | musicActive
  | audioChannel | audioQueue | resources | dispatch | child | entry | entryInput
  | fadeA | fadeB | fadeC
  deriving DecidableEq

/-- Native store RVAs by low-byte handler or task entry. Aliases share stores.
The VM supplies record counts. Store addresses and signed operands come
from the pinned native audit and are not reconstructed from VM rows. -/
structure Family where
  name : String
  records : List (String × Nat)
  sites : List (Nat × Gate)
  deriving DecidableEq

def families (air : Bool) : List Family :=
  if air then [
    ⟨"0x18",[("0x318",6)],[(0x18ed90,.counter)]⟩,
    ⟨"0x24",[("0x324",49025)],[(0x193215,.pending),(0x193448,.transition),(0x193502,.playback),(0x19278d,.channel),(0x192fa5,.preload)]⟩,
    ⟨"0x29",[("0x129",2615),("0x29",1)],[(0x18f595,.input)]⟩,
    ⟨"0x2b",[("0x32b",155)],[(0x194ad1,.asset)]⟩,
    ⟨"0x2d",[("0x12d",155)],[(0x194e5b,.active),(0x194f42,.timer)]⟩,
    ⟨"0x34",[("0x134",15)],[(0x18f595,.resetBypass),(0x197ae3,.resetMode)]⟩,
    ⟨"0x35",[("0x135",3),("0x35",28843)],[(0x18f7c5,.display)]⟩,
    ⟨"0x37",[("0x137",9),("0x37",11478)],[(0x18f595,.displayId),(0x18f6f4,.lookup)]⟩,
    ⟨"0x3a",[("0x13a",3)],[(0x190307,.displayPending)]⟩,
    ⟨"0x48",[("0x148",428),("0x48",2661)],[(0x190713,.layers),(0x190a32,.animation)]⟩,
    ⟨"0x4a",[("0x14a",10),("0x4a",11975)],[(0x18f7c5,.displayMask)]⟩,
    ⟨"0x6b",[("0x16b",1232)],[(0x195b4a,.music)]⟩,
    ⟨"0x6d",[("0x16d",4)],[(0x190307,.musicActive)]⟩,
    ⟨"0x71",[("0x171",888),("0x71",2)],[(0x195fff,.audioChannel),(0x1964d3,.audioQueue)]⟩,
    ⟨"0x77",[("0x377",2)],[(0x196ff2,.resources)]⟩,
    ⟨"0x7c",[("0x17c",10),("0x37c",4),("0x7c",12)],[(0x18f455,.dispatch)]⟩]
  else [
    ⟨"0x18",[("0x318",1)],[(0x18b19c,.counter)]⟩,
    ⟨"0x24",[("0x324",37919)],[(0x18eb3b,.channel),(0x18f370,.preload),(0x18f5f2,.pending),(0x18f839,.transition),(0x18f8f1,.playback)]⟩,
    ⟨"0x29",[("0x129",97),("0x29",2413)],[(0x18b943,.input)]⟩,
    ⟨"0x2b",[("0x32b",262)],[(0x190e59,.asset)]⟩,
    ⟨"0x2d",[("0x12d",69),("0x2d",193)],[(0x1911ea,.active),(0x19125f,.timer)]⟩,
    ⟨"0x2e",[("0x12e",1)],[(0x191413,.timedChannels),(0x19159e,.transition)]⟩,
    ⟨"0x34",[("0x134",32)],[(0x18b943,.resetBypass),(0x193d6a,.resetMode)]⟩,
    ⟨"0x35",[("0x135",10773),("0x35",7)],[(0x18bb72,.display)]⟩,
    ⟨"0x37",[("0x137",10),("0x37",9994)],[(0x18b943,.displayId),(0x18ba98,.lookup)]⟩,
    ⟨"0x3a",[("0x13a",2),("0x3a",1)],[(0x18c6c7,.displayPending)]⟩,
    ⟨"0x48",[("0x148",327),("0x48",2779)],[(0x18cde3,.animation),(0x18cac6,.layers)]⟩,
    ⟨"0x4a",[("0x14a",35),("0x34a",1),("0x4a",10903)],[(0x18bb72,.displayMask)]⟩,
    ⟨"0x6b",[("0x16b",1224),("0x6b",5)],[(0x191e60,.music)]⟩,
    ⟨"0x6d",[("0x16d",15)],[(0x18c6c7,.musicActive)]⟩,
    ⟨"0x71",[("0x171",804)],[(0x18d5de,.audioChannel),(0x1927b3,.audioQueue)]⟩,
    ⟨"0x77",[("0x377",1)],[(0x1932b0,.resources)]⟩,
    ⟨"0x7c",[("0x17c",217),("0x37c",6),("0x7c",298)],[(0x18b805,.dispatch)]⟩,
    ⟨"task2.entryEffects",[],[(0x355a8c,.child),(0x355c40,.entry)]⟩,
    ⟨"task3.entryEffects",[],[(0x357433,.fadeC),(0x35730b,.fadeA),(0x35739f,.fadeB),(0x35745f,.entryInput)]⟩,
    ⟨"task4.entryEffects",[],[(0x3582b4,.entry)]⟩,
    ⟨"task5.entryEffects",[],[(0x359513,.entry),(0x3594f7,.entry)]⟩,
    ⟨"task6.entryEffects",[],[(0x35a167,.entryInput)]⟩,
    ⟨"task7.entryEffects",[],[(0x35a7bc,.child),(0x35a953,.entry)]⟩,
    ⟨"task8.entryEffects",[],[(0x35bb92,.entryInput)]⟩,
    ⟨"task9.entryEffects",[],[(0x35c88c,.child),(0x35ca3d,.entry)]⟩,
    ⟨"task10.entryEffects",[],[(0x35df9f,.entry)]⟩]

def stores (fs : List Family) := ((fs.flatMap Family.sites).map Prod.fst).eraseDups

def operands134 (air : Bool) : List (Int × Nat) :=
  if air then [(-1,15)] else [(-1,29),(-3,3)]

/-- One common rank must decrease across sites, including retries that
redispatch through another handler. No native progress is assumed here. -/
def Contract (sites : List Nat) : Prop :=
  ∀ (S : Type) (inv done : S → Prop) (edge : Nat → S → S → Prop) (budget : S → Nat),
    let retry := fun s t => ∃ pc ∈ sites, edge pc s t
    (∀ pc ∈ sites, ∀ s t, inv s → edge pc s t → inv t ∧ budget t < budget s) →
    ((∀ s, inv s → done s ∨ ∃ t, retry s t) →
      ∀ s, inv s → ∃ n ≤ budget s, Finishes retry done s n) ∧
    (∀ trace : Nat → S, inv (trace 0) → ∀ n, (∀ i, i < n → retry (trace i) (trace (i+1))) →
      inv (trace n) ∧ budget (trace n) + n ≤ budget (trace 0))

theorem conditional (sites : List Nat) : Contract sites := by
  intro S inv done edge budget retry step
  have decrease : ∀ s t, inv s → retry s t → inv t ∧ budget t < budget s := by
    rintro s t h ⟨pc,mem,e⟩
    exact step pc mem s t h e
  exact ⟨fun total => bounded inv done retry budget total decrease,
    prefix_bound inv retry budget decrease⟩

end Retry

end KeyGuides.Persistence
