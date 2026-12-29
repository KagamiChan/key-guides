import KeyGuides.Terminals
import KeyGuides.JointCollections

namespace KeyGuides.AchievementProtocol
open Lean Reduction

def limit (air : Bool) := if air then 14 else 13
def indices (air : Bool) := List.range' 1 (limit air)
def name (k : Nat) := "ACHIEVEMENT_0" ++ (if k < 10 then "0" else "") ++ toString k

abbrev Bytes := Nat → Bool

structure Replies where
  get : Nat → Bool × Option Bool
  set : Nat → Bool
  store : Nat → Bool

inductive Call where
  | get (key : Nat) (success : Bool) (write : Option Bool)
  | set (key : Nat) (success : Bool)
  | store (success : Bool)
  deriving DecidableEq, Repr

structure State where
  ready : Bool
  bytes : Bytes

structure Result where
  state : State
  calls : List Call

def output (s : State) (r : Replies) (i : Nat) := (r.get i).2.getD (s.bytes i)

def query (s : State) (r : Replies) (xs : List Nat) : Result :=
  ⟨{s with bytes := fun i => if i ∈ xs then output s r i else s.bytes i},
   xs.map fun i => .get i (r.get i).1 (r.get i).2⟩

/-- Project the callback onto readiness and GetAchievement, omitting display attributes. -/
def callback (air matchesGame : Bool) (code : Int) (s : State) (r : Replies) : Result :=
  if matchesGame && code == 1 then query {s with ready := true} r (0 :: indices air)
  else ⟨s,[]⟩

def pair (r : Replies) (k : Nat) : List Call := [.set k (r.set k), .store (r.store k)]

def Call.keyName : Call → Option String
  | .set i _ | .get i _ _ => some (name i)
  | .store _ => none

theorem callback_ready (air matchesGame code s r) :
    (callback air matchesGame code s r).state.ready = true ↔
      s.ready = true ∨ (matchesGame = true ∧ code = 1) := by
  simp only [callback,query,Bool.and_eq_true,beq_iff_eq]
  split <;> simp_all

def scan (f : Bytes) : List Nat → List Nat × Bool
  | [] => ([],true)
  | i :: xs =>
    if f i then
      let rest := scan f xs
      (i :: rest.1, rest.2)
    else ([i],false)

theorem scan_all (f : Bytes) (xs : List Nat) :
    (scan f xs).2 = true ↔ ∀ i ∈ xs, f i = true := by
  induction xs with
  | nil => simp [scan]
  | cons i xs ih => cases h : f i <;> simp [scan,h,ih]

theorem scan_full {f : Bytes} {xs : List Nat} (h : ∀ i ∈ xs, f i = true) :
    scan f xs = (xs,true) := by
  induction xs with
  | nil => rfl
  | cons i xs ih =>
    simp only [List.forall_mem_cons] at h
    simp [scan,h.1,ih h.2]

theorem first_false {f : Bytes} {pre : List Nat} {i : Nat} (post : List Nat)
    (h : ∀ j ∈ pre, f j = true) (stop : f i = false) :
    scan f (pre ++ i :: post) = (pre ++ [i],false) := by
  induction pre with
  | nil => simp [scan,stop]
  | cons j xs ih =>
    simp only [List.forall_mem_cons] at h
    simp [scan,h.1,ih h.2]

def primary (air : Bool) (r : Replies) (k : Int) :=
  if 0 ≤ k ∧ k ≤ (limit air : Int) then pair r k.toNat else []

/-- Readiness is stable within a synchronous invocation. Bounds guard only the helper. -/
def request (air : Bool) (s : State) (r : Replies) (k : Int) : Result :=
  if s.ready then
    let (xs,ok) := scan (output s r) (indices air)
    let q := query s r xs
    ⟨q.state, primary air r k ++ q.calls ++ if ok then pair r 0 else []⟩
  else ⟨s,[]⟩

theorem unready (air s r k) (h : s.ready = false) :
    request air s r k = ⟨s,[]⟩ := by simp [request,h]

theorem ready_trace (air s r k) (h : s.ready = true) :
    let seen := scan (output s r) (indices air)
    let q := query s r seen.1
    request air s r k = ⟨q.state, primary air r k ++ q.calls ++
      if seen.2 then pair r 0 else []⟩ := by simp [request,h]

theorem byte_exact (air s r k i) :
    (request air s r k).state.bytes i =
      if s.ready = true ∧ i ∈ (scan (output s r) (indices air)).1
      then output s r i else s.bytes i := by
  cases h : s.ready <;> simp [request,h,query]

theorem completion_iff (air s r) (k : Nat) (positive : 0 < k) :
    Call.set 0 (r.set 0) ∈ (request air s r k).calls ↔
      s.ready = true ∧ ∀ i ∈ indices air, output s r i = true := by
  have nz : 0 ≠ k := Nat.ne_of_lt positive
  cases h : s.ready
  · simp [request,h]
  rw [ready_trace air s r k h]
  simp [primary,query,pair,h,← scan_all]
  exact fun _ _ h => (nz h).elim

def run (air : Bool) (s : State) : List (Nat × Replies) → List Result
  | [] => []
  | (k,r) :: xs =>
    let step := request air s r k
    step :: run air step.state xs

theorem repeat_trace (air s r next) (k : Nat) (ready : s.ready = true) :
    let after := (request air s r k).state
    let seen := scan (output after next) (indices air)
    (run air s [(k,r),(k,next)]).map Result.calls =
      [(request air s r k).calls, primary air next k ++ (query after next seen.1).calls ++
        if seen.2 then pair next 0 else []] := by
  have kept : (request air s r k).state.ready = true := by simp [request,ready,query]
  simp only [run,List.map_cons,List.map_nil]
  rw [ready_trace _ _ next _ kept]

theorem missing_output (air s r) (k : Nat) (positive : 0 < k)
    (i : Nat) (mem : i ∈ indices air) (missing : output s r i = false) :
    Call.set 0 (r.set 0) ∉ (request air s r k).calls := by
  intro sent
  exact Bool.false_ne_true (missing.symm.trans ((completion_iff air s r k positive).mp sent |>.2 i mem))

def accepting : Replies := ⟨fun _ => (true,some true),fun _ => true,fun _ => true⟩

def accepted (air : Bool) (k : Nat) :=
  pair accepting k ++ (indices air).map (fun i => Call.get i true (some true)) ++ pair accepting 0

theorem accepted_run (air : Bool) (s : State) (ks : List Nat) (ready : s.ready = true)
    (bound : ∀ k ∈ ks, k ≤ limit air) :
    (run air s (ks.map (·,accepting))).map Result.calls = ks.map (accepted air) := by
  induction ks generalizing s with
  | nil => rfl
  | cons k ks ih =>
    simp only [List.forall_mem_cons] at bound
    have all := scan_full (f := output s accepting) (xs := indices air) (by intros; rfl)
    simp only [List.map_cons,run]
    rw [ih _ (by simp [request,ready,query]) bound.2]
    simp [request,ready,all,primary,bound.1,query,accepted,show (0 : Int) ≤ k by omega]
    exact fun _ _ => ⟨rfl,rfl⟩

theorem rejected_run (air : Bool) (s : State) (xs : List (Nat × Replies))
    (h : s.ready = false) : (run air s xs).map Result.calls = xs.map (fun _ => []) := by
  induction xs with
  | nil => rfl
  | cons x xs ih => cases x; simp [run,unready _ _ _ _ h,ih]

abbrev Marker := String × Nat × Nat

structure Report where
  markers : List Marker
  collections : List (Nat × Nat)
  handler : Nat
  setter : Nat
  reader : Nat
  initializer : Nat
  callers : List Nat
  slots : List Nat
  format : String
  formatRva : Nat
  ready : Nat
  output : Nat
  stride : Nat
  count : Nat
  first : Nat
  loop : Nat
  callback : Nat
  completion : Nat
  deriving FromJson, ToJson

def render (r : Report) := (toJson r).compress ++ "\n"

def story (r : Report) := r.markers.map fun m => m.2.2
def keys (r : Report) := story r ++ r.collections.map Prod.snd

def locations (r : Report) : Array (Loc × Nat) :=
  (r.markers.map fun (s,p,k) => (⟨s,p⟩,k)).toArray

def exitLoc (m : Marker) : Loc := ⟨m.1,m.2.1 + 14⟩

def linked (rows : Array Row) (r : Report) (m : Marker) :=
  let loc := exitLoc m
  let w := Loc.mk m.1 m.2.1
  Terminals.markerAt (locations r) loc == some m.2.2 &&
    Persistence.cut rows w loc.pc &&
    match SourceSim.fetch rows w with
    | some row => row.loc == loc && match row.op with
      | .returnmenu => true
      | _ => false
    | none => false

theorem story_visit {rows r m c stack s xs row}
    (ok : linked rows r m = true)
    (path : Persistence.Trace rows ⟨some c,stack,s⟩ xs)
    (fetch : SourceSim.fetch rows c = some row) (atExit : row.loc = exitLoc m) :
    ∃ w, (w,m.2.2) ∈ locations r ∧
      ∃ x ∈ (Persistence.Span.mk c row :: xs), x.visits w := by
  simp only [linked,Bool.and_eq_true,beq_iff_eq] at ok
  obtain ⟨w,mem,sc,pc⟩ := Terminals.marker_owner ok.1.1
  have eq : w = ⟨m.1,m.2.1⟩ := by
    unfold exitLoc at sc pc
    cases w
    simp_all only [Loc.mk.injEq,Nat.add_right_cancel_iff,and_self]
  subst w
  exact ⟨_,mem,Persistence.marker_on_all_paths ok.1.2 path fetch atExit⟩

def sites (air : Bool) : List (Nat × Nat) :=
  if air then [(0x6E9FA,13),(0x83E3A,14)] else [(0x6C1BC,12),(0x81282,13)]

def binding (r : Report) (native : Json) : Bool :=
  let a := native.getObjValD "rvas"
  let t := native.getObjValD "trophies"
  a.getObjValD "opcode17A" == toJson r.handler &&
  a.getObjValD "setter" == toJson r.setter && a.getObjValD "initializer" == toJson r.initializer &&
  t.getObjValD "format" == toJson r.format && t.getObjValD "completion" == toJson r.completion &&
  t.getObjValD "story" == toJson ((story r).mergeSort) &&
  r.collections.map (fun (pc,k) => (toJson pc,toJson k)) ==
    ["gallery","music"].map (fun f => (a.getObjValD f,t.getObjValD f))

def Protocol (air : Bool) :=
  (∀ s r k, s.ready = false → request air s r k = ⟨s,[]⟩) ∧
  (∀ s r k, s.ready = true →
    let seen := scan (output s r) (indices air)
    let q := query s r seen.1
    request air s r k = ⟨q.state, primary air r k ++ q.calls ++
      if seen.2 then pair r 0 else []⟩) ∧
  (∀ s r (k : Nat), 0 < k → (Call.set 0 (r.set 0) ∈ (request air s r k).calls ↔
    s.ready = true ∧ ∀ i ∈ indices air, output s r i = true)) ∧
  (∀ s r k i, (request air s r k).state.bytes i =
    if s.ready = true ∧ i ∈ (scan (output s r) (indices air)).1
    then output s r i else s.bytes i)

def Certified (air : Bool) (rows : Array Row) (vm native : Json) (e : Eligibility.Report)
    (raw : String) (r : Report) :=
  raw.replace "\r\n" "\n" = render r ∧
  r.handler = (if air then 0x1979BC else 0x193C50) ∧
  r.reader = (if air then 0x1B2450 else 0x1ABCF0) ∧
  r.setter = (if air then 0x2D4010 else 0x2CE7D0) ∧
  r.initializer = r.setter - 0x3A0 ∧ r.loop = r.setter + 0x70 ∧
  r.callback = r.setter + 0x1C3 ∧ r.slots = [if air then 0x48F480 else 0x48C6C0] ∧
  r.format = "ACHIEVEMENT_%03d" ∧ r.formatRva = (if air then 0x48F218 else 0x48C458) ∧
  r.ready = 0xE1C ∧ r.output = 0x130 ∧ r.stride = 0x138 ∧
  r.count = limit air + 1 ∧ r.first = 1 ∧ r.completion = 0 ∧
  r.callers = r.collections.map Prod.fst ++ [r.handler + 21] ∧
  r.collections = sites air ∧
  e.checks.map (·.take 3) = r.collections.map (fun (pc,k) => [pc,k,r.setter]) ∧
  binding r native = true ∧
  vm.getObjValD "markers" == toJson (r.markers.map fun (s,p,k) =>
    Json.arr #[toJson s,toJson p,toJson k]) ∧
  r.markers.all (linked rows r) = true ∧
  (story r).Perm (List.range' 1 (if air then 12 else 11)) ∧
  (keys r).Perm (indices air) ∧ 0 ∉ keys r ∧ Protocol air


def verify (air : Bool) (rows : Array Row) (vm native : Json) (e : Eligibility.Report)
    (raw : String) : Except String {r // Certified air rows vm native e raw r} := do
  let r : Report ← Json.parse raw >>= fromJson?
  if a : raw.replace "\r\n" "\n" = render r then
  if b : r.handler = (if air then 0x1979BC else 0x193C50) ∧
      r.reader = (if air then 0x1B2450 else 0x1ABCF0) ∧
      r.setter = (if air then 0x2D4010 else 0x2CE7D0) ∧ r.initializer = r.setter - 0x3A0 then
  if c : r.loop = r.setter + 0x70 ∧ r.callback = r.setter + 0x1C3 ∧
      r.slots = [if air then 0x48F480 else 0x48C6C0] ∧
      r.format = "ACHIEVEMENT_%03d" ∧ r.formatRva = (if air then 0x48F218 else 0x48C458) then
  if d : r.ready = 0xE1C ∧ r.output = 0x130 ∧ r.stride = 0x138 ∧
      r.count = limit air + 1 ∧ r.first = 1 ∧ r.completion = 0 then
  if f : r.callers = r.collections.map Prod.fst ++ [r.handler + 21] ∧
      r.collections = sites air ∧
      e.checks.map (·.take 3) = r.collections.map (fun (pc,k) => [pc,k,r.setter]) then
  if g : binding r native = true then
  if h : vm.getObjValD "markers" == toJson (r.markers.map fun (s,p,k) =>
      Json.arr #[toJson s,toJson p,toJson k]) then
  if j : r.markers.all (linked rows r) = true then
  if l : (story r).Perm (List.range' 1 (if air then 12 else 11)) ∧
      (keys r).Perm (indices air) ∧ 0 ∉ keys r then
    return ⟨r,a,b.1,b.2.1,b.2.2.1,b.2.2.2,c.1,c.2.1,c.2.2.1,c.2.2.2.1,c.2.2.2.2,
      d.1,d.2.1,d.2.2.1,d.2.2.2.1,d.2.2.2.2.1,d.2.2.2.2.2,f.1,f.2.1,f.2.2,g,h,j,
      l.1,l.2.1,l.2.2,unready air,ready_trace air,completion_iff air,byte_exact air⟩
  else throw "Wrong direct achievement keys"
  else throw "Missing marker exit"
  else throw "Wrong signed marker coordinates"
  else throw "Native achievement mismatch"
  else throw "Wrong achievement callers"
  else throw "Wrong achievement fields or bounds"
  else throw "Wrong completion loop or initializer format"
  else throw "Wrong achievement dispatch"
  else throw "Noncanonical achievement evidence"

open JointCollections Eligibility in
def taskKeys (x : Input) (s : Store) (b : Bits) :=
  (if galleryTask x.air (pages x) s 0 b.cg then [if x.air then 13 else 12] else []) ++
  (if musicTask (tracks x.report.rows 0 100000 x.data.count) 0 b.music then
    [if x.air then 14 else 13] else [])

open JointCollections in
theorem inventory_run {rows p g x played plan vm native raw r}
    (cert : Certified x.air rows vm native x.report raw r)
    (joint : JointCollections.Certified rows p g x 0 played plan)
    (start : State) (ready : start.ready = true) :
    (∀ m ∈ r.markers, linked rows r m = true) ∧
    ∃ xs s b, Journey rows p g x played plan xs s b ∧
      let ks := story r ++ taskKeys x s b
      ks.Perm (indices x.air) ∧
      (run x.air start (ks.map (·,accepting))).map Result.calls = ks.map (accepted x.air) := by
  obtain ⟨_,_,_,_,_,_,_,_,_,_,_,_,_,_,_,_,_,sitesEq,_,_,_,links,_,perm,_,_⟩ := cert
  obtain ⟨_,_,_,xs,s,b,journey,_,_,_,_,_,_,_,_,cg,music⟩ := joint
  refine ⟨List.all_eq_true.mp links,xs,s,b,journey,?_⟩
  have eq : taskKeys x s b = r.collections.map Prod.snd := by
    simp [taskKeys,cg,music,sitesEq,sites]
    cases x.air <;> rfl
  dsimp only
  rw [eq]
  refine ⟨perm,accepted_run _ _ _ ready ?_⟩
  intro i hi
  have mem := perm.mem_iff.mp hi
  simp only [indices,List.mem_range'] at mem
  omega

end KeyGuides.AchievementProtocol
