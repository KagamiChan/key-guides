import KeyGuides.Unlock

namespace KeyGuides.Reset
open Lean

structure Record where
  pc : Nat
  after : Nat
  code : Nat
  args : List Int
  deriving DecidableEq

private def fade (p : Nat) : List Record :=
  [⟨p,p+6,297,[]⟩,⟨p+6,p+12,53,[-1,0]⟩,⟨p+12,p+18,53,[0,-1]⟩,
   ⟨p+18,p+26,55,[0,0,-536]⟩,⟨p+26,p+34,1,[8002,-536]⟩,⟨p+34,p+42,1,[101,1]⟩,
   ⟨p+42,p+52,318,[0,-1]⟩,⟨p+52,p+56,137,[]⟩,⟨p+56,p+64,1,[101,0]⟩,
   ⟨p+64,p+70,53,[0,1]⟩,⟨p+70,p+76,53,[2,-1]⟩,⟨p+76,p+82,74,[60]⟩,⟨p+82,p+86,72,[]⟩]

def summer : List Record :=
  [⟨0,4,26,[]⟩,⟨4,12,1,[30001,1280]⟩,⟨12,20,1,[30002,720]⟩,⟨20,24,27,[]⟩,
   ⟨24,32,1,[30003,2]⟩,⟨32,44,267,[1,0,201]⟩,⟨44,54,257,[70,0]⟩,⟨54,64,257,[12079,1]⟩] ++
  fade 64 ++ [⟨150,158,792,[]⟩] ++ fade 158 ++ [⟨244,346,804,[]⟩]

def bird : List Record :=
  [⟨355734,355744,257,[12077,1]⟩,⟨355744,355754,257,[99,0]⟩,
   ⟨355754,355764,257,[12077,0]⟩,⟨355764,355774,257,[99,1]⟩,
   ⟨355774,355784,257,[12077,1]⟩,⟨355784,355792,378,[11]⟩,
   ⟨355792,355798,363,[]⟩,⟨355798,355806,793,[32768]⟩]

def roll (pc k trophy exit : Nat) : List Record :=
  [⟨pc-10,pc,257,[26019,1]⟩,⟨pc,pc+10,257,[k,1]⟩,⟨pc+10,pc+18,308,[-1]⟩,
   ⟨pc+18,pc+32,363,[0,180,0]⟩,⟨pc+32,pc+40,328,[180]⟩,
   ⟨pc+40,pc+54,892,[12,1,4000]⟩,⟨pc+54,pc+62,328,[60]⟩,
   ⟨pc+62,pc+70,309,[1,-1]⟩,⟨pc+70,pc+78,55,[0,0,-536]⟩,
   ⟨pc+78,pc+82,41,[]⟩,⟨pc+82,pc+88,74,[0]⟩,⟨pc+88,pc+92,72,[]⟩,
   ⟨pc+92,pc+100,378,[trophy]⟩,⟨pc+100,pc+106,363,[]⟩,⟨pc+106,pc+114,793,[exit]⟩]

structure Fill where
  offset : Nat
  size : Nat
  countIndex : Nat
  deriving DecidableEq

structure Inventory where
  counts : List Nat
  fills : List Fill
  calls : List (Nat × Nat)
  gates : List (Nat × Nat)
  first : List Record
  second : List Record
  deriving DecidableEq

def inventory (air : Bool) : Inventory :=
  { counts := if air then [3,2,0,101,0,0,89,1,0,0,0,10,5,41,1,32]
              else [6,0,0,72,0,0,2,0,0,0,0,10,7,41,1,32]
    fills := [⟨0x7d8,256,2⟩,⟨8,2000,1⟩,⟨0x8d8,2000,0⟩,
              ⟨0x10a8,1000,5⟩,⟨0x1490,500,4⟩,⟨0x1684,250,3⟩,⟨0x3cb8,8,13⟩,
              ⟨0x3cc0,32,14⟩,⟨0x3ce0,64,15⟩,⟨0x2d18,4000,11⟩]
    calls := if air then [(0x321efa,0x1fd180),(0x1fd606,0x17fa20),(0x17fe85,0x1040b0),
               (0x1c0982,0x1ea8d0),(0x1c09ac,0x1e7ed0),(0x18cf24,0x104690),(0x201641,0x18f3b0)]
             else [(0x31bc29,0x1f5b40),(0x1f5fc6,0x17c180),(0x17c5dc,0x102280),
               (0x1ba252,0x1e37d0),(0x1ba27c,0x1e0cf0),(0x193ce0,0x899e0),(0x355323,0x102860)]
    gates := if air then [(0x1d9890,0x1d98f5),(0x1da0de,0x1da143)] else [(0x1d2c9a,0x1d2d3a),(0x1d34a6,0x1d3535),
              (0x1d515c,0x1cf42b),(0x20d065,0x20d12b),(0x211eab,0x211c4d)]
    first := if air then summer else roll 340340 12001 4 32768
    second := if air then bird else roll 385812 12002 10 32769 }

def canonical (air : Bool) (a : Inventory) : String :=
  let span := fun (xs : List Record) =>
    toJson (xs.map fun r => (r.pc : Int) :: r.after :: r.code :: r.args)
  (Json.mkObj [("varnum",toJson a.counts),("fills",toJson (a.fills.map fun f =>
    [f.offset,f.size,f.countIndex])),("calls",toJson a.calls),("gates",toJson a.gates),
    ("spans",Json.mkObj [(if air then "seen700" else "seen401",span a.first),
                        (if air then "seen420" else "seen288",span a.second)])]).compress ++ "\n"

/-- The dispatch bands are 2000 wide. Only configured, one-based indices
are live. Each pair gives the byte base and bits per element. -/
def layout : List (Nat × Nat × Nat) :=
  [(0x1684,1,3),(0x1490,2,4),(0x10a8,4,5),(0x8d8,8,0),(8,16,1),(0x7d8,32,2),
   (0x177e,1,6),(0x1878,8,7),(0x2048,16,8),(0x2818,32,9),(0x2918,32,10),
   (0x2d18,32,11),(0,0,12),(0x3cb8,1,13),(0x3cc0,8,14),(0x3ce0,16,15)]

def address (a : Inventory) (k : Nat) : Option Nat := do
  let (base,width,i) ← layout[k / 2000]?
  let n ← a.counts[i]?
  let j := k % 2000
  if 0 < width ∧ 0 < j ∧ j ≤ n then some (base + (j-1)*width/8) else none

def cleared (a : Inventory) (byte : Nat) :=
  a.fills.any fun f => a.counts[f.countIndex]?.getD 0 != 0 &&
    f.offset ≤ byte && byte < f.offset + f.size

structure Live where
  regs : Slot → Int
  cg : Fin 2000 → Bool
  music : Fin 1000 → Bool

/-- The return task leaves the scenario allocation in place until fresh
initialization. This transition excludes load and unrelated task writes. -/
def title (s : Live) : Live := s

def start (a : Inventory) (s : Live) : Live :=
  {s with regs := fun k => if (address a k).any (cleared a) then 0 else s.regs k}

def configured (air : Bool) (k : Nat) : Prop :=
  (1 ≤ k ∧ k ≤ (if air then 101 else 72)) ∨
  (6001 ≤ k ∧ k ≤ (if air then 6003 else 6006)) ∨ (air = true ∧ 8001 ≤ k ∧ k ≤ 8002) ∨
  (22001 ≤ k ∧ k ≤ 22010) ∨ (26001 ≤ k ∧ k ≤ 26041) ∨ k = 28001 ∨ (30001 ≤ k ∧ k ≤ 30032)

set_option maxHeartbeats 1200000 in
theorem layout_exact (air : Bool) (k : Nat) :
    (address (inventory air) k).any (cleared (inventory air)) = true ↔ configured air k := by
  have div := Nat.mod_add_div k 2000
  have bound := Nat.mod_lt k (by decide : 0 < 2000)
  by_cases big : 16 ≤ k / 2000
  · have miss : layout[k / 2000]? = none := List.getElem?_eq_none (by exact big)
    simp [address,miss,configured]
    cases air <;> simp_all <;> omega
  generalize h : k / 2000 = q at div big
  have casesQ : q = 0 ∨ q = 1 ∨ q = 2 ∨ q = 3 ∨ q = 4 ∨ q = 5 ∨ q = 6 ∨ q = 7 ∨
      q = 8 ∨ q = 9 ∨ q = 10 ∨ q = 11 ∨ q = 12 ∨ q = 13 ∨ q = 14 ∨ q = 15 := by omega
  rcases casesQ with rfl|rfl|rfl|rfl|rfl|rfl|rfl|rfl|rfl|rfl|rfl|rfl|rfl|rfl|rfl|rfl <;> cases air <;>
    simp [address,h,layout,inventory,configured] <;> try split
  all_goals try simp [cleared]
  all_goals omega

def BankLaw (air : Bool) (a : Inventory) (s : Live) : Prop :=
    let t := start a (title s)
    title s = s ∧ t.cg = s.cg ∧ t.music = s.music ∧
    (∀ k, configured air k → t.regs k = 0) ∧
    (∀ k, ¬ configured air k → t.regs k = s.regs k) ∧
    (∀ k : Nat, 12000 ≤ k → k < 13000 → t.regs k = s.regs k)

theorem reset_exact (air : Bool) (s : Live) : BankLaw air (inventory air) s := by
  refine ⟨rfl,rfl,rfl,fun k h => if_pos ((layout_exact air k).mpr h),
    fun k h => if_neg (mt (layout_exact air k).mp h),fun k lo hi => ?_⟩
  apply if_neg
  rw [layout_exact]
  unfold configured
  cases air <;> simp_all <;> omega

def kept (air : Bool) (k : Nat) :=
  (air && Air.retained k) || (Unlock.MultiRun.clearSlots air).contains k

theorem projection (air : Bool) (s : Store) (k : Nat) :
    (Unlock.MultiRun.reset air s).read k = if kept air k then s.read k else 0 := by
  cases air <;> simp [Unlock.MultiRun.reset,kept,Unlock.MultiRun.clearSlots,Unlock.restart,
    Kanon.nayuki,Kanon.mai,Unlock.carry,Air.clears,Store.read_write,Replay.projected,Air.retained]
  all_goals (repeat' split) <;> first | rfl | (subst k; rfl) | (exfalso; simp_all only [not_or]; simp_all)

def Corresponds (air : Bool) (a : Inventory) (s : Store) (k : Nat) : Prop :=
  (Unlock.MultiRun.reset air s).read k = (if kept air k then s.read k else 0) ∧
  ∀ cg music, (Unlock.MultiRun.reset air s).read k =
    (if kept air k || (address a k).any (cleared a) then (start a ⟨s.read,cg,music⟩).regs k else 0)

theorem correspondence (air : Bool) (s : Store) (k : Nat) :
    Corresponds air (inventory air) s k := by
  refine ⟨projection air s k,fun cg music => ?_⟩
  rw [projection]
  by_cases h : kept air k = true
  · have range : 12000 ≤ k ∧ k < 13000 := by
      cases air <;> simp [kept,Air.retained,Unlock.MultiRun.clearSlots] at h
      · rcases h with rfl|rfl <;> decide
      · rcases h with h|rfl|rfl|rfl|rfl|rfl|rfl
        · exact ⟨Nat.le_trans (by decide : 12000 ≤ 12001) h.1,
            Nat.lt_of_le_of_lt h.2 (by decide : 12069 < 13000)⟩
        all_goals decide
    simpa [h,title] using ((reset_exact air ⟨s.read,cg,music⟩).2.2.2.2.2 k range.1 range.2).symm
  · simp [h,start]; split <;> rfl

def guard98 : Row :=
  ⟨⟨"seen170",230608⟩,.test (.bin .ne (.read 98) (.lit 0)) ⟨"seen170",230638⟩,230630⟩

def targets (air : Bool) : List Row :=
  if air then [guard98,
    ⟨⟨"seen420",355734⟩,.set 12077 (.lit 1),355744⟩,
    ⟨⟨"seen420",355754⟩,.set 12077 (.lit 0),355764⟩,
    ⟨⟨"seen420",355774⟩,.set 12077 (.lit 1),355784⟩,
    ⟨⟨"seen420",355798⟩,.returnmenu,355806⟩,
    ⟨⟨"seen700",54⟩,.set 12079 (.lit 1),64⟩,
    ⟨⟨"seen703",119658⟩,.set 12076 (.lit 1),119668⟩,
    ⟨⟨"seen703",119682⟩,.returnmenu,119690⟩]
  else [
    ⟨⟨"seen288",385812⟩,.set 12002 (.lit 1),385822⟩,
    ⟨⟨"seen288",385918⟩,.returnmenu,385926⟩,
    ⟨⟨"seen401",340340⟩,.set 12001 (.lit 1),340350⟩,
    ⟨⟨"seen401",340446⟩,.returnmenu,340454⟩]

def writes98 (r : Row) := match r.op with
  | .set k _ | .menu k _ => k == 98
  | _ => false

/-- Every retained step from a fresh store, with arbitrary answers. -/
inductive Run (rows : Array Row) (s : Store) : Machine Loc → Prop where
  | entry (scene : String) : Run rows s ⟨some ⟨scene,0⟩,[],s⟩
  | step {c ks t r a u} (prior : Run rows s ⟨some c,ks,t⟩)
      (hit : SourceSim.fetch rows c = some r)
      (move : execute ⟨some c,ks,t⟩ r.fall r.op a = some u) : Run rows s u

theorem read_only {rows : Array Row} {s : Store} {u : Machine Loc}
    (safe : ∀ r ∈ rows, writes98 r = false)
    (path : Run rows (Unlock.carry s) u) :
    u.regs.read 98 = 0 ∧
    execute u guard98.fall guard98.op .advance =
      some {u with cursor := some ⟨"seen170",230638⟩} := by
  suffices zero : u.regs.read 98 = 0 by
    exact ⟨zero,by simp [guard98,execute,Expr.eval,zero,truth]⟩
  induction path with
  | entry =>
    exact (projection true s 98).trans (by rfl)
  | @step c ks t r a u prior hit move ih =>
    have h := safe r (Array.mem_toList.mp (List.mem_filter.mp (List.mem_of_find?_eq_some hit)).1)
    change t.read 98 = 0 at ih
    cases e : r.op <;> cases a <;> simp [writes98,e,execute,guard] at move h
    all_goals try split at move
    all_goals try cases ks
    all_goals try simp_all [failure,Store.read_write]
    all_goals subst u; simp [Store.read_write,ih] <;> exact fun eq => (h eq.symm).elim

def summerWrite : Row := ⟨⟨"seen700",54⟩,.set 12079 (.lit 1),64⟩

theorem summer_return {rows : Array Row}
    (entry : SourceSim.fetch rows ⟨"seen700",0⟩ = some summerWrite) (s : Store) :
    let t := s.write 12079 1
    Run rows s ⟨some ⟨"seen700",64⟩,[],t⟩ ∧
    (∀ cg music, (title ⟨t.read,cg,music⟩).regs 12079 = 1 ∧
      (title ⟨t.read,cg,music⟩).regs 12076 = s.read 12076) := by
  exact ⟨.step (.entry "seen700") entry (a := .advance) rfl,
    fun _ _ => by simp [title,Store.read_write]⟩

/-- Normal main-VM polling. A scheduler stop, a retry and permission
to open the system menu are distinct observations. -/
def mayStop (r : Record) : Bool :=
  -- Upper bound on scheduler boundaries in the two pinned exit spans.
  -- Even an unsuccessful task dispatch is allowed to suspend here.
  match r.code with
  | 257 | 378 | 793 => false
  | _ => true

def value (k : Nat) (old : Int) (xs : List Record) :=
  xs.foldl (fun v r => match r.code,r.args with
    | 1,[d,n] | 257,[d,n] => if d = k then n else v
    | _,_ => v) old

def stops (xs : List Record) := (xs.filter mayStop).map Record.pc

def menu (lock : Int) (request : Bool) := request && lock == 0

def earlyReturn (request : Bool) (s : Live) : Option Live :=
  if menu (s.regs 26019) request then some (title s) else none

theorem legal_return (s : Live) (request : Bool) (t : Live) :
    earlyReturn request s = some t ↔ request = true ∧ s.regs 26019 = 0 ∧ s = t := by
  simp [earlyReturn,menu,title,and_assoc]

def opportunities (xs : List Record) (old : Int) (request : Bool) :=
  (xs.enum.filter fun (i,r) =>
    mayStop r && menu (value 26019 old (xs.take (i+1))) request).map (·.2.pc)

def Burst (xs : List Record) : Prop :=
  stops xs = [355792] ∧ ∀ old,
    value 12077 old (xs.take 1) = 1 ∧ value 12077 old (xs.take 3) = 0 ∧
    value 12077 old (xs.take 5) = 1 ∧ value 12077 old xs = 1

theorem atomic : Burst bird := by
  exact ⟨rfl,fun _ => ⟨rfl,rfl,rfl,rfl⟩⟩

def Locked (xs : List Record) (pc k : Nat) : Prop :=
  stops xs = [pc+10,pc+18,pc+32,pc+40,pc+54,pc+62,pc+70,pc+78,pc+82,pc+88,pc+100] ∧
  (∀ old request, opportunities xs old request = []) ∧
  (∀ old, value k old xs = 1 ∧ (List.range 14).all (fun i => value k old (xs.take (i+2)) == 1) = true)

theorem end_roll (pc trophy exit : Nat) :
    Locked (roll pc 12001 trophy exit) pc 12001 ∧
    Locked (roll pc 12002 trophy exit) pc 12002 := by
  constructor <;> refine ⟨rfl,?_,?_⟩
  all_goals first
    | (intro old request; cases request <;> rfl)
    | (intro old; exact ⟨rfl,rfl⟩)

def SummerWindow (xs : List Record) : Prop :=
  (xs.filter fun r => r.code == 804).map Record.pc = [244] ∧
  ∀ s : Live, let live := start (inventory true) s
    let t := {live with regs := fun k => value k (live.regs k) xs}
    earlyReturn true t = some t ∧ t.regs 12079 = 1 ∧ t.regs 12076 = s.regs 12076

theorem summer_window : SummerWindow summer := by
  exact ⟨rfl,fun _ => ⟨rfl,rfl,rfl⟩⟩

def selected (air : Bool) (r : Row) : Bool :=
  let pc := r.loc.pc
  match air,r.loc.scene with
  | true,"seen170" => pc == 230608
  | true,"seen420" => 355734 ≤ pc && pc ≤ 355798
  | true,"seen700" => pc ≤ 244
  | true,"seen703" => 119658 ≤ pc && pc ≤ 119682
  | false,"seen401" => 340330 ≤ pc && pc ≤ 340446
  | false,"seen288" => 385802 ≤ pc && pc ≤ 385918
  | _,_ => false

def windows (air : Bool) : List (Loc × Nat) :=
  if air then [(⟨"seen420",355734⟩,355798)]
  else [(⟨"seen401",340330⟩,340446),(⟨"seen288",385802⟩,385918)]

def Covered (rows : Array Row) (w : Loc) (last : Nat) : Prop :=
  ∀ c stack s xs r, Persistence.Trace rows ⟨some c,stack,s⟩ xs →
    SourceSim.fetch rows c = some r → r.loc = ⟨w.scene,last⟩ →
    ∃ x ∈ (Persistence.Span.mk c r :: xs), x.visits w

theorem no_bypass {rows w last} (h : Persistence.cut rows w last = true) :
    Covered rows w last := fun _ _ _ _ _ => Persistence.marker_on_all_paths h

def Certified (air : Bool) (rows : Array Row) (raw : String) (a : Inventory) : Prop :=
  raw.replace "\r\n" "\n" = canonical air a ∧
  a = inventory air ∧
  rows.toList.filter (selected air) = targets air ∧
  (∀ r ∈ targets air, SourceSim.fetch rows r.loc = some r) ∧
  (∀ s request t, earlyReturn request s = some t ↔ request = true ∧ s.regs 26019 = 0 ∧ s = t) ∧
  (∀ s, BankLaw air a s) ∧ (∀ s k, Corresponds air a s k) ∧
  (∀ w ∈ windows air, Covered rows w.1 w.2) ∧
  (air = true →
    (∀ r ∈ rows, writes98 r = false) ∧
    SourceSim.fetch rows ⟨"seen700",0⟩ = some summerWrite ∧
    (∀ s u, Run rows (Unlock.carry s) u → u.regs.read 98 = 0 ∧
      execute u guard98.fall guard98.op .advance =
        some {u with cursor := some ⟨"seen170",230638⟩}) ∧
    (∀ s : Store, let t := s.write 12079 1
      Run rows s ⟨some ⟨"seen700",64⟩,[],t⟩ ∧ ∀ cg music,
        (title ⟨t.read,cg,music⟩).regs 12079 = 1 ∧ (title ⟨t.read,cg,music⟩).regs 12076 = s.read 12076) ∧
    SummerWindow a.first ∧ Burst a.second) ∧
  (air = false → Locked a.first 340340 12001 ∧ Locked a.second 385812 12002)

def verify (air : Bool) (rows : Array Row) (raw : String) (a : Inventory) :
    Except String (PLift (Certified air rows raw a)) := do
  if ok : raw.replace "\r\n" "\n" = canonical air a ∧ a = inventory air ∧
      rows.toList.filter (selected air) = targets air ∧
      (∀ r ∈ targets air, SourceSim.fetch rows r.loc = some r) ∧
      (∀ w ∈ windows air, Persistence.cut rows w.1 w.2 = true) ∧
      (air = true → (∀ r ∈ rows, writes98 r = false) ∧
        SourceSim.fetch rows ⟨"seen700",0⟩ = some summerWrite) then
    let ⟨rawEq,pin,sites,hits,cuts,checks⟩ := ok
    return ⟨rawEq,pin,sites,hits,legal_return,pin.symm ▸ reset_exact air,pin.symm ▸ correspondence air,
      fun w hw => no_bypass (cuts w hw),
      fun h => ⟨(checks h).1,(checks h).2,fun _ _ => read_only (checks h).1,
        summer_return (checks h).2,by rw [pin,h]; exact summer_window,by rw [pin,h]; exact atomic⟩,
      fun h => by
        rw [pin,h]
        exact ⟨(end_roll 340340 4 32768).1,(end_roll 385812 10 32769).2⟩⟩
  else throw "Invalid episode reset evidence, source spans or writes"

end KeyGuides.Reset
