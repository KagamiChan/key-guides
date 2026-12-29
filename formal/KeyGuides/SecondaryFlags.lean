import KeyGuides.Reset
import KeyGuides.Admission

namespace KeyGuides.SecondaryFlags
open Lean Reduction Persistence

structure Inventory where
  writes : List (List Nat)
  streams : List Nat
  names : List Nat
  debug : List (List Nat)
  banks : List Nat
  literals : List (List Nat)
  calls : List (List Nat)
  targets : List (List Nat)
  stage : List Nat
  labels : List Nat
  deriving ToJson, FromJson, DecidableEq

def sites : List (Nat × Nat × Slot) :=
  [(241,399532,12085),(420,311924,12089),(420,355620,12088),(501,354752,12081),
   (501,483288,12087),(607,261608,12082),(610,295810,12086),(800,115256,12083)]

def slots := sites.map fun x => x.2.2

def writers : List Row := sites.map fun (n,pc,k) =>
  ⟨⟨s!"seen{n}",pc⟩,.set k (.lit 1),pc+10⟩

def inventory : Inventory :=
  { writes := sites.map fun (n,pc,k) => [n,pc,k,1,pc+10]
    streams := [26,9,453,3]
    names := List.range' 12080 10 ++ [14001]
    debug := [[30003,1]]
    banks := [89,1,0x177e,0x177e,0x1878,0x1878,0x177e,0x1878]
    literals := [[0x10436e,14001],[0x10480d,14001],[0x1cc43c,12080],[0x23c6c3,12089],
      [0x2b9fb3,12086],[0x2b9fc9,12086],[0x2ba40b,12082],[0x2c4526,12086],
      [0x31f8f8,14001],[0x31f910,14001],[0x323328,14001],[0x3233a2,14001],
      [0x3233db,14001],[0x32341b,14001],[0x32b20f,12080],[0x32b216,12088],[0x3f2e70,12084]]
    calls := ([(0x323267,12077),(0x32328d,12076),(0x3232b3,12073),(0x3232cf,12074),
      (0x3232eb,12075),(0x32332c,14001),(0x323352,12073),(0x32336e,12074),
      (0x32338a,12075),(0x3233a6,14001),(0x3233c3,12076),(0x3233df,14001),
      (0x323403,12077),(0x32341f,14001),(0x31f8fc,14001)].map fun (pc,k) =>
      [pc,k,0x1041f0]) ++ [[0x31f918,14001,0x104690]]
    targets := [[0x31e501,0x323250],[0x31e710,0x323250],[0x31f8c7,0x323310],
      [0x31f92b,0x323250],[0x3203e8,0x323310]]
    stage := [0x31facb,1,1,2,3,60048,60049,60050,60051]
    labels := [0x1746950,0x496c38,0x31e3f0,0x31dc40,0x6100,0x31dc5f,0x10028,0x6100,0xf9eae0,
      0x31e46e,0x10028,0xfa5560,0xe6870,0x10028,0xfa5560,0xcc420,
      0x31e489,0x1002c,0xfa5560,0xe6870,0x1002c,0xfa5560,0xcc420] }

def reads (r : Row) := match r.op with
  | .set _ e | .test e _ => Opcode.reads e
  | _ => []

def dst (r : Row) := match r.op with
  | .set k _ | .menu k _ => some k
  | _ => none

def watched (k : Nat) := (12080 ≤ k && k ≤ 12089) || k == 14001

def Frame (rows : Array Row) : Prop :=
  ∀ r ∈ rows, ∀ k, watched k = true → ∀ (s : Machine Loc) a t,
    execute s r.fall r.op a = some t →
    t.regs.read k = if r ∈ writers ∧ dst r = some k then 1 else s.regs.read k

theorem frame {rows : Array Row}
    (exactSites : rows.toList.filter (fun r => (dst r).any watched) = writers) : Frame rows := by
  intro r mem k hk s a t step
  by_cases h : dst r = some k
  · have hw : r ∈ writers := exactSites ▸ List.mem_filter.mpr ⟨Array.mem_toList.mpr mem,by simp [h,hk]⟩
    have op : r.op = .set k (.lit 1) := by
      obtain ⟨⟨n,pc,j⟩,_,rfl⟩ := List.mem_map.mp hw
      simp [dst] at h
      simp [h]
    cases a <;> simp [op,execute] at step
    subst t
    simp [hw,h,Store.read_write,Expr.eval]
  · rw [if_neg (fun e => h e.2)]
    cases e : r.op <;> cases a <;> simp [dst,e,execute,guard] at step h
    all_goals try split at step
    all_goals try simp_all [failure]
    all_goals subst t; simp [Store.read_write] <;> exact fun eq => (h eq.symm).elim

def Episodes (p : Compiled) (g : Graph) : Prop :=
  ∀ k ∈ slots, ∀ start s c t line, Point.mk start [] [] ∈ initialPoints g →
    Reachable p.program (state start [] s) (state c [] t) →
    p.program.fetch c = some ⟨line,.returnmenu⟩ →
    t.read k = applyWrites k (s.read k) (expectedWrites true (site p c line))

theorem episodes {p g} (ok : Persistence.inventory p g true = true) : Episodes p g := by
  intro k mem start s c t line
  exact episode_read ok (show tracked true k = true from
    (by decide : ∀ j ∈ slots, tracked true j = true) k mem)

/-- Offset in the decoded system stream with an empty first payload. -/
def packed (k : Nat) : Nat × Nat := (8 + (k-12001)/8, 2 ^ ((k-12001)%8))

def Packing : Prop :=
    ([12081,12082,12083,12085,12086,12087,12088,12089].map packed =
      [(18,1),(18,2),(18,4),(18,16),(18,32),(18,64),(18,128),(19,1)]) ∧
    Reset.address (Reset.inventory true) 14001 = some 0x1878 ∧
    (∀ s, (Reset.start (Reset.inventory true) (Reset.title s)).regs 14001 = s.regs 14001)

theorem packing : Packing := by
  exact ⟨by decide,rfl,fun s => (Reset.reset_exact true s).2.2.2.2.1 14001 (by simp [Reset.configured])⟩

def Lifetime (k : Nat) : Prop :=
  let i := k - 12001
  i < 89 ∧ Reset.address (Reset.inventory true) k = some (0x177e + i / 8) ∧
  (∀ s, (Reset.title s).regs k = s.regs k ∧
    (Reset.start (Reset.inventory true) (Reset.title s)).regs k = s.regs k) ∧
  (∀ s, (Unlock.carry s).read k = 0) ∧
  (∀ (s : SystemBank) v, (s.midPlay v).flush.crashRestart.live.getLsbD (i%8) = v.getLsbD (i%8))

theorem lifetime (k : Nat) (mem : k ∈ slots) : Lifetime k := by
  have bounds : 12081 ≤ k ∧ k ≤ 12089 := (by decide : ∀ j ∈ slots, 12081 ≤ j ∧ j ≤ 12089) k mem
  refine ⟨by omega,?_,fun s => ⟨rfl,(Reset.reset_exact true s).2.2.2.2.2 k (by omega) (by omega)⟩,
    fun s => ?_,fun s v => by rw [SystemBank.flushed_survives]⟩
  · exact (by decide : ∀ j ∈ slots, Reset.address (Reset.inventory true) j =
      some (0x177e + (j - 12001)/8)) k mem
  · have h := Reset.projection true s k
    rw [(by decide : ∀ j ∈ slots, Reset.kept true j = false) k mem] at h
    exact h

/-- 323250 and 323310 on stable register reads. The native byte is zero extended. -/
def stage (s : Store) :=
  if s.read 12077 ≠ 0 then 3 else if s.read 12076 ≠ 0 then 2
  else if s.read 12073 ≠ 0 ∧ s.read 12074 ≠ 0 ∧ s.read 12075 ≠ 0 then 1 else 0

def pending (s : Store) (n : Nat) : Bool :=
  (s.read 12073 != 0 && s.read 12074 != 0 && s.read 12075 != 0 && n < 1) ||
  (s.read 12076 != 0 && n < 2) || (s.read 12077 != 0 && n < 3)

def update (s : Store) (n : Nat) := if pending s n then n + 1 else n

theorem transition_exact (s : Store) (n : Nat) :
    (pending s n = true ↔ n < stage s) ∧
    update s n = (if n < stage s then n+1 else n) ∧
    (n < 256 → update s n < 256) := by
  have h : pending s n = true ↔ n < stage s := by
    simp [pending,stage]
    (repeat' split) <;> omega
  refine ⟨h,by simp [update,h],?_⟩
  have bound : stage s ≤ 3 := by unfold stage; (repeat' split) <;> decide
  simp only [update,h]
  split <;> omega

theorem independent (s : Store) (k : Nat) (hk : watched k = true) (v : Int) (o : UInt32) (i n : Nat) :
    Admission.select (s.write k v) o i = Admission.select s o i ∧
    Unlock.airGalleryPages (s.write k v) o = Unlock.airGalleryPages s o ∧
    stage (s.write k v) = stage s ∧ update (s.write k v) n = update s n := by
  simp [watched] at hk
  have ne : ∀ j, j ≤ 12079 → j ≠ k := by omega
  simp [Admission.select,Admission.count,Admission.air,Unlock.airGalleryPages,stage,update,pending,
    Store.read_write,ne 12073 (by decide),ne 12074 (by decide),ne 12075 (by decide),
    ne 12076 (by decide),ne 12077 (by decide),ne 12079 (by decide)]

/-- Optional resource requests only. IDs and the mode are title object fields. -/
def requests (mode x y : UInt32) : List UInt32 :=
  if mode != 0 then [] else [x,y].filter (· != 0)

def appendResource (base count id : UInt32) (active : UInt32 → Bool) :=
  let i := id - base
  if i < count && active i then some (0xfa5560,id) else none

theorem requests_exact (m x y : UInt32) :
    requests m x y = (if m = 0 ∧ x ≠ 0 then [x] else []) ++
      (if m = 0 ∧ y ≠ 0 then [y] else []) := by
  by_cases a : m = 0 <;> by_cases b : x = 0 <;> by_cases c : y = 0 <;> simp [requests,a,b,c]

theorem resource_exact (base count id : UInt32) (active : UInt32 → Bool) :
    appendResource base count id active = some (0xfa5560,id) ↔
      id - base < count ∧ active (id - base) = true := by simp [appendResource]

/-- The chapter override does not feed the presentation stage. -/
theorem priority (s : Store) (h : Admission.bits s = true) (o : UInt32) :
    stage s = Unlock.airStage s ∧
    (Admission.count s o = 4 ↔ o = 1 ∨ s.read 12077 = 1) := by
  refine ⟨?_,by rw [Admission.count_eq s o h]; exact Unlock.first_sky_iff s o⟩
  have eq : stage s + 1 = Admission.count s 0 := by
    simp [stage,Admission.count,Admission.air]
    (repeat' split) <;> simp_all
  rw [Admission.count_eq s 0 h] at eq
  simpa [Unlock.airChapterCount] using eq

/-- Each direct access in this slice has a flag outside the secondary set.
    The two optional fields share the constructor's single zero store. -/
def Static (a : Inventory) : Prop :=
  (∀ c ∈ a.calls, ∀ k ∈ slots, c[1]? ≠ some k) ∧
  a.labels[6]? = some 0x10028 ∧ a.labels[17]? = some (0x10028 + 4) ∧
  (∀ m, requests m 0 0 = [])

theorem static_fields : Static inventory := by
  refine ⟨by decide,rfl,rfl,?_⟩
  intro m
  simp [requests]

def resourceIds (s : Store) :=
  (60048 + stage s, min (stage s) 2, 60048 + (stage s - 1))

theorem presentation (s : Store) :
    resourceIds s = [(60048,0,60048),(60049,1,60048),(60050,2,60049),(60051,2,60050)][stage s]! := by
  unfold resourceIds stage
  (repeat' split) <;> rfl

theorem admission (s : Store) (k : Nat) (hk : watched k = true) (v : Int) (o : UInt32)
    (i root : Nat) (scene : String) (h : Nat) :
    Admission.choice (s.write k v) o i root scene h = Admission.choice s o i root scene h := by
  have sel := (independent s k hk v o i 0).1
  simp [watched] at hk
  have read (j : Nat) (hj : j ≤ 12079) : (s.write k v).read j = s.read j := by
    rw [Store.read_write,if_neg (show j ≠ k by omega)]
  have hand : (Air.handoff (h == 1) "seen241+415282").eval (s.write k v) =
      (Air.handoff (h == 1) "seen241+415282").eval s := by
    apply Bool.eq_iff_iff.mpr
    simp [Air.handoff_spec,Air.groups,Air.savedPicks,Air.oneHot,flag,Formula.eval,
      Formula.combine,Expr.eval,read 12015 (by decide),read 12016 (by decide),read 12017 (by decide),
      read 12021 (by decide),read 12022 (by decide),read 12023 (by decide),read 12041 (by decide),
      read 12042 (by decide),read 12043 (by decide),read 12061 (by decide),read 12019 (by decide)]
  unfold Admission.choice
  rw [sel]
  match i with
  | 0 | 1 | 2 | 3 | _ + 4 =>
    simp [Admission.bits,Air.clears,Admission.histories,hand,read 12073 (by decide),
      read 12074 (by decide),read 12075 (by decide),read 12076 (by decide),read 12077 (by decide)]

def Certified (rows : Array Row) (p : Compiled) (g : Graph) (raw : String) (a : Inventory) : Prop :=
  raw.replace "\r\n" "\n" = Admission.render a ∧
  a.writes = inventory.writes ∧ a.names = inventory.names ∧ a.streams = inventory.streams ∧
  a.debug = inventory.debug ∧ a.banks = inventory.banks ∧ a.literals = inventory.literals ∧
  a.calls = inventory.calls ∧ a.targets = inventory.targets ∧ a.stage = inventory.stage ∧
  a.labels = inventory.labels ∧
  rows.toList.filter (fun r => (dst r).any watched) = writers ∧
  (∀ r ∈ writers, SourceSim.fetch rows r.loc = some r) ∧
  (∀ r ∈ rows, (reads r).any watched = false) ∧
  (∀ s k, watched k = true → ∀ v o i root scene h,
    Admission.choice (s.write k v) o i root scene h = Admission.choice s o i root scene h) ∧
  Packing ∧ Static a ∧
  (∀ s, Admission.bits s = true → ∀ o, stage s = Unlock.airStage s ∧
    (Admission.count s o = 4 ↔ o = 1 ∨ s.read 12077 = 1)) ∧
  (∀ s, resourceIds s = [(60048,0,60048),(60049,1,60048),(60050,2,60049),(60051,2,60050)][stage s]!) ∧
  Frame rows ∧ Episodes p g ∧ (∀ k ∈ slots, Lifetime k) ∧
  (∀ s n, (pending s n = true ↔ n < stage s) ∧
    update s n = (if n < stage s then n+1 else n) ∧ (n < 256 → update s n < 256)) ∧
  (∀ s k, watched k = true → ∀ v o i n,
    Admission.select (s.write k v) o i = Admission.select s o i ∧
    Unlock.airGalleryPages (s.write k v) o = Unlock.airGalleryPages s o ∧
    stage (s.write k v) = stage s ∧ update (s.write k v) n = update s n) ∧
  (∀ m x y, requests m x y = (if m = 0 ∧ x ≠ 0 then [x] else []) ++
      (if m = 0 ∧ y ≠ 0 then [y] else [])) ∧
  (∀ b c i f, appendResource b c i f = some (0xfa5560,i) ↔ i-b < c ∧ f (i-b) = true)

def verify (rows : Array Row) (p : Compiled) (g : Graph) (raw : String) :
    Except String (PLift (∃ a, Certified rows p g raw a)) := do
  let a : Inventory ← Json.parse raw >>= fromJson?
  if h : raw.replace "\r\n" "\n" = Admission.render a ∧ a = inventory ∧
      rows.toList.filter (fun r => (dst r).any watched) = writers ∧
      (∀ r ∈ writers, SourceSim.fetch rows r.loc = some r) ∧
      (∀ r ∈ rows, (reads r).any watched = false) ∧ Persistence.inventory p g true = true then
    let ⟨text,pin,w,hits,noReads,ok⟩ := h
    return ⟨⟨a,by
      subst a
      exact ⟨text,rfl,rfl,rfl,rfl,rfl,rfl,rfl,rfl,rfl,rfl,w,hits,noReads,
        admission,packing,static_fields,priority,presentation,frame w,episodes ok,lifetime,transition_exact,
        independent,requests_exact,resource_exact⟩⟩⟩
  else throw "Invalid AIR secondary register evidence, access inventory or exit effects"

end KeyGuides.SecondaryFlags
