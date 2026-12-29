import KeyGuides.DirectCollections
import KeyGuides.TaskLifecycle

namespace KeyGuides.TaskOutcomes
open Lean Gallery DirectCollections TaskLifecycle Persistence

abbrev Sites := List (Nat × Nat)

structure Evidence where
  types : List (List Nat)
  switch : List Nat
  story : List Nat
  rows : Sites
  operands : Sites
  loads : Sites
  limits : List Nat
  guards : Sites
  calls : Sites
  deriving FromJson, ToJson

def canonical (e : Evidence) := (toJson e).compress ++ "\n"

def types (air : Bool) : List (List Nat) :=
  if air then
    [[1,134,3,11,1],[10001,722,11,1],[1001,164,3,4,11,1],[64500,163,11,1],[62000,148,11,1],[25001,421,3,11,1],[64000,416,3,11],[60001,51,3,11],[63000,72,3,11]]
  else []

def switch (air : Bool) : List Nat :=
  if air then
    [0x35ff58,0x35ff8c,0x35f54d,0x35f578,0x35f593,0x35f686]
  else [0x3554c4,0x3554e8,0x351e06,0x351e42,0x351eb8,0x351ed8]

def story (air : Bool) : List Nat :=
  if air then
    [155021,6,8504,8,269114]
  else []

def rows (air : Bool) : Sites :=
  if air then
    [(1142,141),(1162,161),(100025,24),(100026,25)]
  else [(100021,20)]

def operands (air : Bool) : Sites :=
  if air then
    [(0x361a5d,2),(0x361a6a,1162),(0x35f62a,1142),(0x1f6089,30022),
     (0x1f60c6,30022),(0x7933f,2),(0x35cf82,100025),(0x35f33a,100026),
     (0x35f595,100026),(0x35f5a0,100026)]
  else [(0x351c22,100),(0x351c2e,102),(0x351e23,100021),(0x351eb9,100021),
     (0x353e33,100022)]

def loads (air : Bool) : Sites :=
  if air then
    [(0x361a83,0x501a80),(0x79358,0x501a80),(0x35cf81,0xfa2124),(0x35cf8c,0x501a7c),
     (0x35d00a,0xfa2124),(0x35d010,0x501a7c),(0x35f345,0xfa2124),(0x35f351,0x501a7c),
     (0x35f5ab,0xfa2124),(0x35f5e6,0x501a7c),(0x35cfee,0x158ff80),(0x35f604,0x158ff80)]
  else [(0x355914,0xf52284),(0x355967,0x4fedcc),(0x355986,0x14d6ed0)]

def limits (air : Bool) : List Nat :=
  if air then
    [0x501a7c,1000,1000]
  else [0x4fedcc,1000,1000]

def guards (air : Bool) : Sites :=
  if air then
    [(0x35cb2c,0x1),(0x35cb31,0x8c),(0x35cf75,0x8c),(0x35f033,0x31),
     (0x35f035,0x87),(0x1f6094,0x75),(0x1f60ab,0x75),(0x361a83,0x7d),
     (0x79358,0x7d),(0x35cfd0,0x7f),(0x35d019,0x7f),(0x35f351,0x7f),
     (0x35f5e6,0x7f)]
  else [(0x351751,0x32),(0x35175a,0x65),(0x351cf8,0xff),(0x355967,0x7f)]

def calls (air : Bool) : Sites :=
  if air then
    [(0x361a6e,0xce5a0),(0x361a92,0x15e810),(0x35f63f,0x1f5ed0),(0x1f608d,0x1041f0),
     (0x1f60a2,0xce5a0),(0x1f60af,0x79330),(0x1f60ca,0x104690),(0x79343,0xce5a0),
     (0x7936b,0x15e810),(0x35cfe2,0x15e810),(0x35cffe,0xa6cb0),(0x35d02c,0x15e810),
     (0x35f363,0x15e810),(0x35f5f8,0x15e810),(0x35f614,0xa6cb0)]
  else [(0x351e32,0x3558b0),(0x351ec7,0x3558b0),(0x353e37,0x3558b0),(0x35597a,0x15af50),
     (0x35599b,0xa4de0)]

/-- Sample the runtime tables at the actual call. Only the 995 display
    reads type zero and consumes the suppression word. -/
structure Tables where
  aliasWord : UInt16
  type2 : UInt16 → Nat
  limit : Nat

def acquire (scrolling called : Bool) (x : Tables) (s : DirectCollections.State) :=
  let id := if scrolling then 1162 else effectiveId x.aliasWord
  let target := if called && (scrolling || s.gate == 0) then index (x.type2 id) x.limit else none
  {s with cg := write s.cg target, gate := if called && !scrolling then 0 else s.gate}

def CGSpec (scrolling called : Bool) (x : Tables) (s : DirectCollections.State) :=
  let t := acquire scrolling called x s
  Exact s.cg t.cg (fun i => called = true ∧ (scrolling = true ∨ s.gate = 0) ∧
    x.type2 (if scrolling then 1162 else effectiveId x.aliasWord) = i+1 ∧ i < x.limit) ∧
  t.gate = (if called && !scrolling then 0 else s.gate) ∧
  t.music = s.music ∧ t.story = s.story ∧ t.varS1 = s.varS1

theorem cg_exact (scrolling called x s) : CGSpec scrolling called x s := by
  refine ⟨write_exact (fun i => ?_) _,rfl,rfl,rfl,rfl⟩
  split <;> simp_all [index_iff,and_assoc]

/-- Each reached setter samples its own bound. No story playback poll
    intervenes. The base is the pinned 100000 throughout this projection. -/
def record (id : Nat) (samples : List Nat) (s : DirectCollections.State) :=
  let value := id - 100000
  {s with music := write s.music (if samples.any (fun l => 0 < value && value ≤ l)
    then some (value-1) else none)}

theorem music_exact (id samples s) : MusicSpec s (record id samples s)
    (fun i => id = 100001+i ∧ ∃ l ∈ samples, i < l) := by
  refine ⟨write_exact (fun i => ?_) _,rfl,rfl,rfl,rfl⟩
  split
  · rename_i h
    obtain ⟨l,mem,ok⟩ := List.any_eq_true.mp h
    simp at ok
    simp only [Option.some.injEq]
    exact ⟨fun hi => ⟨by omega,l,mem,by omega⟩,fun hi => by omega⟩
  · rename_i h
    simp only [List.any_eq_true,Bool.and_eq_true,decide_eq_true_eq] at h
    simp only [reduceCtorEq,false_iff]
    rintro ⟨_,l,mem,_⟩
    exact h ⟨l,mem,by omega⟩

/-- 0x10B cannot issue a numeric write or publish a CG, music or task
    effect. The external tables are read through the same task projection. -/
theorem indexed_frame {air : Bool} {e : Opaque.Evidence} {s : Opaque.State} {a : Opaque.Action}
    (ok : Opaque.accepts air e s a) (op : a.op = "0x10b") (lanes : Nat) :
    let t := Opaque.run air s a lanes
    t.regs = s.regs ∧ t.regs 30022 = s.regs 30022 ∧
    ∀ i, t.shared (.cg i) = s.shared (.cg i) ∧ t.shared (.music i) = s.shared (.music i) ∧
      t.shared (.task i) = s.shared (.task i) := by
  have ws := (Bool.and_eq_true_iff.mp ok).2
  have empty : a.writes = [] := by
    cases h : a.writes with
    | nil => rfl
    | cons w rest => simp [h,Opaque.writeOK,op,Opaque.targets,Opaque.task] at ws
  simp [Opaque.run,empty,applyWrites,op,Opaque.permits,Opaque.direct,Opaque.task]

/-- Any table and bound projection of the numeric and task cells is
    stable along indexed-only subtraces. This requires disjoint native
    string storage. Other native operations need their own frame. -/
def Indexed (air : Bool) : Prop :=
  ∀ (e : Opaque.Evidence) (s t : Opaque.State) (ops : List String),
    Opaque.Trace air e s ops t → (∀ op ∈ ops, op = "0x10b") →
    t.regs 30022 = s.regs 30022 ∧
    (∀ i, t.shared (.cg i) = s.shared (.cg i) ∧ t.shared (.music i) = s.shared (.music i)) ∧
    ∀ read : Opaque.Cells → Opaque.Cells → Tables × Nat,
      read t.regs (fun i => t.shared (.task i)) = read s.regs (fun i => s.shared (.task i))

theorem indexed (air : Bool) : Indexed air := by
  intro e s t ops trace
  induction trace with
  | nil => exact fun _ => ⟨rfl,fun _ => ⟨rfl,rfl⟩,fun _ => rfl⟩
  | @cons s t a ops lanes ok _ ih =>
    intro only
    obtain ⟨regs,gate,keep⟩ := indexed_frame ok (only _ (by simp)) lanes
    obtain ⟨g,b,r⟩ := ih (fun op h => only op (by simp [h]))
    refine ⟨g.trans gate,fun i => ⟨(b i).1.trans (keep i).1,
      (b i).2.trans (keep i).2.1⟩,fun read => ?_⟩
    rw [r read,regs,show (fun i => (Opaque.run air s a lanes).shared (.task i)) =
      (fun i => s.shared (.task i)) from funext fun i => (keep i).2.2]

/-- Stop at the first acquisition arm or a pre-dispatch transfer to the
    Kanon tail. The remaining ticks can include arbitrary later skips. -/
inductive Cut where
  | pending (r : Roll)
  | bypass
  | reached
  deriving DecidableEq

def scan (r : Roll) : List Tick → Cut
  | [] => .pending r
  | t :: ts =>
    match resumeRoll r t with
    | .roll next =>
      if next.phase == .tail then .bypass
      else if next = r then scan r ts
      else if r.phase == .kanon || r.state == 102 then .reached
      else scan next ts
    | _ => .bypass

def pre995 (ts : List Tick) := scan ⟨.air995,100⟩ ts
def preKanon (arg : Int) (ts : List Tick) := scan (kanonStart arg 4000).1 ts

/-- Count timer releases, not frames. No +8 input can cut this prefix. -/
theorem order995 (ts : List Tick) :
    pre995 ts = (match ts.filter (·.ready) with
      | [] => .pending ⟨.air995,100⟩
      | [_] => .pending ⟨.air995,101⟩
      | [_,_] => .pending ⟨.air995,102⟩
      | _ => .reached) := by
  have aux : ∀ n : Int, n = 100 ∨ n = 101 ∨ n = 102 →
      scan ⟨.air995,n⟩ ts = (if 102 < n + (ts.filter (·.ready)).length then .reached
        else .pending ⟨.air995,n + (ts.filter (·.ready)).length⟩) := by
    induction ts with
    | nil => intro n hn; simp [scan]; split <;> first | rfl | omega
    | cons t ts ih =>
      intro n hn
      rcases hn with rfl | rfl | rfl <;> cases h : t.ready <;>
        simp [scan,resumeRoll,step,callback,callback995,advance,h,List.filter,
          ih 100 (.inl rfl),ih 101 (.inr (.inl rfl)),ih 102 (.inr (.inr rfl)),
          Int.add_comm,Int.add_assoc,Int.add_left_comm] <;>
        rw [← Int.add_assoc] <;> first | rfl | rw [if_pos (by omega)]
  unfold pre995
  rw [aux 100 (.inl rfl)]
  generalize ts.filter (·.ready) = xs
  match xs with
  | [] | [_] | [_,_] => rfl
  | _::_::_::_ => simp; omega

/-- A full fade wins the race even on a ready tick. It must precede
    or coincide with the first release to bypass the track. -/
theorem orderKanon (arg : Int) (ts : List Tick) :
    preKanon arg ts =
      match ts.find? (fun t => t.fadeLevel ≥ 255 || t.ready) with
      | none => .pending (kanonStart arg 4000).1
      | some t => if t.fadeLevel ≥ 255 then .bypass else .reached := by
  unfold preKanon
  induction ts with
  | nil => rfl
  | cons t ts ih =>
    by_cases f : t.fadeLevel ≥ 255 <;> cases h : t.ready <;> by_cases a : arg = 0 <;>
      simp [kanonStart,a,scan,resumeRoll,step,callback,callbackKanon,advance,
        f,h,List.find?] at ih ⊢ <;> exact ih

/-- Observations at native yield boundaries. The first wait must
    return. A blocked audio call can prevent the following operation. -/
structure Run where
  entry : Entry := {}
  scheduled : Bool := true
  signed900 : Int := 0
  ticks : List Tick := []
  mode : Int := 0
  audioReturned : Bool := true
  first : Nat := 1000
  second : Nat := 1000

def launched (air : Bool) (c : TaskCall) (p : Run) :=
  (dispatch air c p.entry .idle).worker == .queued && p.scheduled

def continued (p : Run) := p.mode == 1 || p.audioReturned

def samples900 (p : Run) :=
  if p.signed900 < 0 then [] else
    p.first :: (if p.mode = 1 then [p.first] else if p.audioReturned then [p.second] else [])

def samples995 (p : Run) :=
  p.first :: (if pre995 p.ticks == .reached then [p.second] else [])

def outcomes (air : Bool) (c : TaskCall) (p : Run) (x : Tables) (s : DirectCollections.State) :=
  if !launched air c p then s
  else if air && c.key == 7 then acquire true true x s
  else if air && c.key == 4 then record 100025 (samples900 p) s
  else if air && c.key == 3 then
    acquire false (pre995 p.ticks == .reached && continued p) x (record 100026 (samples995 p) s)
  else if !air && c.key == 12 && preKanon (c.args.headD 0) p.ticks == .reached then
    record 100021 [p.first] s
  else s

theorem reached995 (ts : List Tick) :
    pre995 ts = .reached ↔ 3 ≤ (ts.filter (·.ready)).length := by
  rw [order995]
  generalize ts.filter (·.ready) = xs
  match xs with
  | [] | [_] | [_,_] | _::_::_::_ => simp

theorem no_write (b : Bitmap) : write b none = b := by funext i; simp [write]

theorem scroll_path (c : TaskCall) (key : c.key = 7) (p x s) :
    outcomes true c p x s = acquire true (launched true c p) x s ∧
    (launched true c p = true → c.args.headD 0 = 1) := by
  constructor
  · cases h : launched true c p <;> simp [outcomes,h,key,acquire,no_write]
  · simp [launched,dispatch,enter,key,scroll]
    split <;> simp_all
    all_goals repeat' first | split | contradiction | simp_all

theorem roll900 (c : TaskCall) (key : c.key = 4) (p x s) (start : launched true c p) :
    MusicSpec s (outcomes true c p x s) (fun i => i = 24 ∧ 0 ≤ p.signed900 ∧
      (24 < p.first ∨ p.mode ≠ 1 ∧ p.audioReturned = true ∧ 24 < p.second)) := by
  simp [outcomes,start,key]
  have h := music_exact 100025 (samples900 p) s
  rw [show (fun i => 100025 = 100001+i ∧ ∃ l ∈ samples900 p, i < l) =
      (fun i => i = 24 ∧ 0 ≤ p.signed900 ∧ (24 < p.first ∨ p.mode ≠ 1 ∧ p.audioReturned = true ∧ 24 < p.second)) by
        funext i
        apply propext
        by_cases a : p.signed900 < 0 <;> by_cases m : p.mode = 1 <;> cases b : p.audioReturned <;>
          simp [samples900,m,b,a,or_and_right,exists_or] <;> omega] at h
  exact h

theorem rollKanon (c : TaskCall) (key : c.key = 12) (p x s) (start : launched false c p) :
    MusicSpec s (outcomes false c p x s) (fun i => i = 20 ∧ 20 < p.first ∧
      preKanon (c.args.headD 0) p.ticks = .reached) := by
  simp only [List.headD_eq_head?_getD]
  by_cases h : preKanon (c.args.head?.getD 0) p.ticks = .reached
  · simpa [outcomes,key,start,h,show ∀ i : Nat, 100021 = 100001+i ↔ i = 20 by intro i; omega,
      show ∀ i : Nat, (i = 20 ∧ i < p.first) ↔ (i = 20 ∧ 20 < p.first) by intro i; omega] using
      music_exact 100021 [p.first] s
  · simpa [outcomes,key,start,h,record,no_write] using music_exact 100021 [] s

def Roll995Spec (c : TaskCall) (p : Run) (x : Tables) (s : DirectCollections.State) :=
  let t := outcomes true c p x s
  let released := 3 ≤ (p.ticks.filter (·.ready)).length
  Exact s.music t.music (fun i => i = 25 ∧ (25 < p.first ∨ released ∧ 25 < p.second)) ∧
  Exact s.cg t.cg (fun i => released ∧ continued p = true ∧ s.gate = 0 ∧
    x.type2 (effectiveId x.aliasWord) = i+1 ∧ i < x.limit) ∧
  (t.cg 141 = true ↔ s.cg 141 = true ∨ (released ∧ continued p = true ∧
    s.gate = 0 ∧ x.type2 (effectiveId x.aliasWord) = 142 ∧ 141 < x.limit)) ∧
  t.gate = (if released ∧ continued p = true then 0 else s.gate) ∧
  t.story = s.story ∧ t.varS1 = s.varS1

theorem roll995 (c : TaskCall) (key : c.key = 3) (p x s) (start : launched true c p) :
    Roll995Spec c p x s := by
  let m := record 100026 (samples995 p) s
  have music : Exact s.music m.music (fun i => i = 25 ∧
      (25 < p.first ∨ 3 ≤ (p.ticks.filter (·.ready)).length ∧ 25 < p.second)) := by
    have h := (music_exact 100026 (samples995 p) s).1
    rw [show (fun i => 100026 = 100001+i ∧ ∃ l ∈ samples995 p, i < l) =
        (fun i => i = 25 ∧ (25 < p.first ∨ 3 ≤ (p.ticks.filter (·.ready)).length ∧ 25 < p.second)) by
          funext i
          apply propext
          by_cases a : 3 ≤ (p.ticks.filter (·.ready)).length <;>
            simp [samples995,reached995,a,or_and_right,exists_or] <;> omega] at h
    exact h
  have cg := (cg_exact false (pre995 p.ticks == .reached && continued p) x m).1
  simp only [Bool.and_eq_true,beq_iff_eq,reached995,Bool.false_eq_true,false_or,
    if_false,and_assoc] at cg
  simp [Roll995Spec,outcomes,start,key]
  exact ⟨music,cg,(cg.1 141).trans or_comm,by simp [acquire,reached995,record],rfl,rfl⟩

/-- A suffix may include cancellation, a normal finish, fade or tail
    redirection. None can retract a completed prelude in this projection. -/
theorem suffix (ts later : List Tick) (arg : Int) :
    (pre995 ts = .reached → pre995 (ts ++ later) = .reached) ∧
    (preKanon arg ts = .reached → preKanon arg (ts ++ later) = .reached) ∧
    (preKanon arg ts = .bypass → preKanon arg (ts ++ later) = .bypass) := by
  constructor
  · simp only [reached995,List.filter_append,List.length_append]
    omega
  · rw [orderKanon,orderKanon,List.find?_append]
    cases ts.find? (fun t => t.fadeLevel ≥ 255 || t.ready) <;> simp

theorem windows (n : Int) (i : Input) (ready : Bool) :
    (step ⟨.air900,n⟩ i ready = .cancel ↔ 1 ≤ n ∧ requested ⟨.air900,n⟩ i) ∧
    (step ⟨.air995,n⟩ i ready = .cancel ↔ (1 ≤ n ∧ n ≤ 50) ∧ requested ⟨.air995,n⟩ i) ∧
    (callback ⟨.kanon,n⟩ = true ↔ (0 ≤ n ∧ n ≤ 50) ∨ n = 101) ∧
    (callback ⟨.tail,n⟩ = true ↔ (0 ≤ n ∧ n ≤ 50) ∨ n = 101) :=
  ⟨air_cancel _ (.inl rfl) i ready,air_cancel _ (.inr rfl) i ready,
    callback_iff _,callback_iff _⟩

theorem frame (air c p x s) :
    let t := outcomes air c p x s
    t.story = s.story ∧ t.varS1 = s.varS1 ∧ (launched air c p = false → t = s) := by
  unfold outcomes
  split <;> simp_all
  all_goals repeat' first | split | rfl | simp_all [record,acquire]

def Bound (d : Data) (row : Nat × Nat) : Prop :=
  let id := row.1
  let i := row.2
  (id < 100001 → lookup d id = i+1 ∧ d.cg[i]? = some id ∧ i < d.cg.length) ∧
  (100001 ≤ id → id = 100001+i ∧ d.tracks[i]? = some id ∧ i < d.count)

instance (d row) : Decidable (Bound d row) := by
  unfold Bound
  infer_instance

def Partition (air : Bool) (d : Data) (rs : Sites) (cg : Bool) :=
  let all := if cg then d.grid else d.tracks
  let direct := ids d cg
  let extra := ((rs.map Prod.fst).filter fun id => decide (id < 100001) == cg)
  all.Nodup ∧ all.length = (if cg then if air then 123 else 141 else if air then 28 else 22) ∧
  direct.length = (if cg then if air then 121 else 141 else if air then 26 else 21) ∧
  (direct ++ extra).Nodup ∧ (direct ++ extra).mergeSort = all.mergeSort

instance (air d rs cg) : Decidable (Partition air d rs cg) := by
  unfold Partition
  dsimp
  infer_instance

def Seen420 (d : Data) :=
  ∀ c ∈ (taskInventory true).2, c.scene = "seen420" →
    c.pc = 355608 ∧ c.key = 3 ∧ ∀ (p : Run) (x : Tables) (s : DirectCollections.State),
      launched true c p → 3 ≤ (p.ticks.filter (·.ready)).length → continued p →
      s.gate = 0 → x.aliasWord = 0 → x.type2 1142 = lookup d 1142 → 141 < x.limit →
      (outcomes true c p x s).cg 141 = true ∧ (outcomes true c p x s).gate = 0

theorem seen420 (d : Data) (pin : lookup d 1142 = 142) : Seen420 d := by
  have sites : ∀ c ∈ (taskInventory true).2, c.scene = "seen420" →
      c.pc = 355608 ∧ c.key = 3 := by decide
  intro c h scene
  obtain ⟨pc,key⟩ := sites c h scene
  refine ⟨pc,key,?_⟩
  intro p x s launchedOK releases audio gate alias lookupOK limit
  obtain ⟨_,_,bit,reset,_⟩ := roll995 c key p x s launchedOK
  exact ⟨bit.mpr (.inr ⟨releases,audio,gate,by simpa [effectiveId,alias,pin] using lookupOK,limit⟩),
    reset.trans (if_pos ⟨releases,audio⟩)⟩

def workerAfter (air : Bool) (c : TaskCall) (w : Worker) (ts : List Tick) :=
  ts.foldl (fun worker t => tick air c t worker) w

private theorem pending_worker (air c r ts last) (h : scan r ts = .pending last) :
    workerAfter air c (.roll r) ts = .roll last := by
  induction ts generalizing r with
  | nil => simp [scan] at h; subst r; rfl
  | cons t ts ih =>
    simp only [workerAfter,List.foldl_cons,tick]
    cases eq : resumeRoll r t <;> simp [scan,eq] at h
    split at h
    · contradiction
    split at h
    · rename_i same
      subst_vars
      exact ih _ h
    split at h
    · contradiction
    exact ih _ h

/-- Both AIR drain reasons force the 102 dispatch. The Kanon tail
    can drain after either an acquisition or an initial full fade. -/
def Terminal : Prop :=
  ∀ (air : Bool) (c : TaskCall) (p : Run) (cancelled : Bool),
    workerAfter air c (initial air c) p.ticks = .draining cancelled →
    (air = true → c.key = 3 → 3 ≤ (p.ticks.filter (·.ready)).length) ∧
    (air = false → c.key = 12 → preKanon (c.args.headD 0) p.ticks = .reached ∨
      preKanon (c.args.headD 0) p.ticks = .bypass)

theorem terminal : Terminal := by
  intro air c p cancelled done
  constructor
  · intro ha key
    subst air
    rw [← reached995]
    have ne : ∀ r, pre995 p.ticks ≠ .pending r := by
      intro r h
      have w := pending_worker true c _ _ _ h
      simp [initial,key] at done
      rw [done] at w
      contradiction
    rw [order995] at ne ⊢
    generalize p.ticks.filter (·.ready) = xs at ne ⊢
    match xs with
    | [] => exact False.elim (ne _ rfl)
    | [_] => exact False.elim (ne _ rfl)
    | [_,_] => exact False.elim (ne _ rfl)
    | _::_::_::_ => rfl
  · intro ha key
    subst air
    cases h : preKanon (c.args.headD 0) p.ticks with
    | reached => exact .inl rfl
    | bypass => exact .inr rfl
    | pending r =>
      have w := pending_worker false c _ _ _ h
      have init : initial false c = .roll (kanonStart (c.args.headD 0) 4000).1 := by
        simp [initial,key,kanonStart]; split <;> rfl
      rw [init] at done
      rw [done] at w
      contradiction

def Outcomes : Prop :=
  Terminal ∧ (∀ air, Indexed air) ∧
  (∀ scrolling called x s, CGSpec scrolling called x s) ∧
  (∀ (c : TaskCall), c.key = 7 → ∀ p x s,
    outcomes true c p x s = acquire true (launched true c p) x s ∧
    (launched true c p = true → c.args.headD 0 = 1)) ∧
  (∀ (c : TaskCall), c.key = 4 → ∀ p x s, launched true c p →
    MusicSpec s (outcomes true c p x s) (fun i => i = 24 ∧ 0 ≤ p.signed900 ∧
      (24 < p.first ∨ p.mode ≠ 1 ∧ p.audioReturned = true ∧ 24 < p.second))) ∧
  (∀ (c : TaskCall), c.key = 3 → ∀ p x s, launched true c p → Roll995Spec c p x s) ∧
  (∀ (c : TaskCall), c.key = 12 → ∀ p x s, launched false c p →
    MusicSpec s (outcomes false c p x s) (fun i => i = 20 ∧ 20 < p.first ∧
      preKanon (c.args.headD 0) p.ticks = .reached)) ∧
  (∀ ts, pre995 ts = .reached ↔ 3 ≤ (ts.filter (·.ready)).length) ∧
  (∀ arg ts, preKanon arg ts =
      match ts.find? (fun t => t.fadeLevel ≥ 255 || t.ready) with
      | none => .pending (kanonStart arg 4000).1
      | some t => if t.fadeLevel ≥ 255 then .bypass else .reached) ∧
  (∀ air c p x s, let t := outcomes air c p x s
    t.story = s.story ∧ t.varS1 = s.varS1 ∧ (launched air c p = false → t = s)) ∧
  (∀ air e s a, Opaque.accepts air e s a → a.op = "0x10b" → ∀ lanes,
    let t := Opaque.run air s a lanes
    t.regs = s.regs ∧ t.regs 30022 = s.regs 30022 ∧
    ∀ i, t.shared (.cg i) = s.shared (.cg i) ∧ t.shared (.music i) = s.shared (.music i) ∧
      t.shared (.task i) = s.shared (.task i))

theorem contracts : Outcomes :=
  ⟨terminal,indexed,cg_exact,scroll_path,roll900,roll995,rollKanon,reached995,orderKanon,frame,
    fun _ _ _ _ => indexed_frame⟩

def Certified (air : Bool) (d : Data) (cs : List TaskCall) (spans : Spans)
    (raw : String) (e : Evidence) : Prop :=
  raw.replace "\r\n" "\n" = canonical e ∧
  e.types = types air ∧ e.switch = switch air ∧ e.story = story air ∧
  e.operands = operands air ∧ e.loads = loads air ∧ e.limits = limits air ∧
  e.guards = guards air ∧ e.calls = calls air ∧ e.rows = rows air ∧
  Partition air d e.rows true ∧ Partition air d e.rows false ∧
  d.base = 100001 ∧ d.count = d.tracks.length ∧
  (∀ row ∈ e.rows, Bound d row) ∧
  cs = (taskInventory air).2 ∧
  (∀ c ∈ cs, ∃ span ∈ spans, c.covers span = true) ∧
  (air = true → Seen420 d) ∧ Outcomes

def verify (air : Bool) (d : Data) (cs : List TaskCall) (spans : Spans)
    (raw : String) (e : Evidence) :
    Except String (PLift (Certified air d cs spans raw e)) := do
  if canon : raw.replace "\r\n" "\n" = canonical e then
    if native : e.types = types air ∧ e.switch = switch air ∧ e.story = story air ∧
        e.operands = operands air ∧ e.loads = loads air ∧ e.limits = limits air ∧
        e.guards = guards air ∧ e.calls = calls air ∧ e.rows = rows air then
      if data : Partition air d e.rows true ∧ Partition air d e.rows false ∧
          d.base = 100001 ∧ d.count = d.tracks.length ∧
          (∀ row ∈ e.rows, Bound d row) ∧ cs = (taskInventory air).2 then
        if hit : cs.all (fun c => spans.any c.covers) = true then
          let ⟨ty,sw,st,op,ld,lim,g,ca,rs⟩ := native
          let ⟨cg,bgm,base,count,bounds,inv⟩ := data
          return ⟨by
            simp only [List.all_eq_true,List.any_eq_true] at hit
            refine ⟨canon,ty,sw,st,op,ld,lim,g,ca,rs,cg,bgm,base,count,bounds,inv,hit,?_,contracts⟩
            intro airOK
            have b := bounds (1142,141) (by rw [rs,airOK]; decide)
            exact seen420 d (b.1 (by decide)).1⟩
        else throw "Missing task acquisition span"
      else throw "Invalid task partition, lookup or call sites"
    else throw "Wrong task acquisition sites or resources"
  else throw "Noncanonical task outcomes"

end KeyGuides.TaskOutcomes
