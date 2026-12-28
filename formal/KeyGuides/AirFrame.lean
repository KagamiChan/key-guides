import KeyGuides.Unlock

namespace KeyGuides.AirFrame
open Reduction Persistence Unlock.MultiRun

abbrev misuzu := "seen241+415282"
abbrev bird := "seen420+355798"
abbrev sky := "seen800+115280"

def keep (k : Slot) := Air.retained k || (clearSlots true).contains k

theorem reset_read (s : Store) (k : Slot) :
    (reset true s).read k = if keep k then s.read k else 0 := by
  by_cases h : k ∈ clearSlots true
  · simp [keep,h,(reset_clear true s k h).1]
  simp [clearSlots] at h
  simp [reset,Unlock.carry,Air.clears,Store.read_write,Replay.projected,keep,
    clearSlots,Air.retained,h.1,h.2.1,h.2.2.1,h.2.2.2.1,h.2.2.2.2.1,h.2.2.2.2.2]

def Same (s t : Store) := ∀ k, Air.retained k = true → s.read k = t.read k
def Local (s t : Store) := ∀ k, keep k = false → s.read k = t.read k

theorem reset_local (s t : Store) : Local (reset true s) (reset true t) := by
  intro k h
  simp [reset_read,h]

theorem reset_same (s : Store) : Same (reset true s) s := by
  intro k h
  simp [reset_read,keep,h]

private theorem eval_local {s t : Store} (h : Local s t) (e : Expr)
    (ok : (Opcode.reads e).all (!keep ·) = true) : e.eval s = e.eval t := by
  induction e with
  | lit => rfl
  | read k => exact h k (by simpa [Opcode.reads] using ok)
  | bin op a b ha hb =>
    simp only [Opcode.reads,List.all_append,Bool.and_eq_true] at ok
    simp [Expr.eval,ha ok.1,hb ok.2]

private def independent : Op Cursor → Bool
  | .test e _ | .set _ e => (Opcode.reads e).all (!keep ·)
  | _ => true

private theorem simulate {p : Program} {s t c ks ins a d rest u}
    (h : Local s t) (f : p.fetch c = some ins) (ok : independent ins.op = true)
    (step : transition p (state c ks s) a = some (state d rest u)) :
    ∃ v, transition p (state c ks t) a = some (state d rest v) ∧ Local u v := by
  have write (k : Slot) (v : Int) : Local (s.write k v) (t.write k v) := by
    intro j hj
    simp [Store.read_write,h j hj]
  obtain ⟨line,op⟩ := ins
  cases op <;> cases a <;> simp [transition,state,f,execute,guard] at step ⊢
  all_goals try rw [eval_local h _ ok] at step
  all_goals try split at step
  all_goals try cases ks
  all_goals simp_all [failure]
  all_goals rw [← step.2.2]; apply write

-- At each dense cursor, count how many of the contiguous 69 saves have run.
def phase (p : Compiled) (c : Cursor) :=
  if p.scenes[c.scene]? == some "seen241" then
    match p.program.fetch c with
    | some ⟨415282,.returnmenu⟩ => 69
    | some ins => (ins.line - 414302) / 14
    | none => 0
  else 0

def Saved (base s : Store) (n : Nat) :=
  ∀ (i : Nat), i < 69 → s.read (12001+i) = if i < n then s.read (1+i) else base.read (12001+i)

private def untouched : Op Cursor → Bool
  | .set k _ | .menu k _ => !Air.retained k
  | _ => true

def edge (n m : Nat) (ins : Instr) :=
  (n == 0 && m == 0 && untouched ins.op) ||
  (n < 69 && m == n+1 && ins == ⟨414302+n*14,.set (12001+n) (.read (1+n))⟩)

private theorem saved_step {p : Program} {s c ks ins a d rest u base n m}
    (h : Saved base s n) (f : p.fetch c = some ins) (ok : edge n m ins = true)
    (step : transition p (state c ks s) a = some (state d rest u)) : Saved base u m := by
  simp only [edge,Bool.or_eq_true,Bool.and_eq_true,beq_iff_eq,decide_eq_true_eq] at ok
  intro i hi
  specialize h i hi
  rcases ok with ⟨⟨rfl,rfl⟩,safe⟩ | ⟨⟨hn,rfl⟩,rfl⟩
  · have ne {k : Nat} (hk : Air.retained k = false) : 12001+i ≠ k := by
      rintro rfl
      have ub : 12001+i ≤ 12069 := by omega
      simp [Air.retained,ub] at hk
    obtain ⟨line,op⟩ := ins
    cases op <;> cases a <;> simp [transition,state,f,execute,guard] at step
    all_goals try split at step
    all_goals try cases ks
    all_goals simp_all [failure,untouched,Store.read_write]
    all_goals rw [← step.2.2,Store.read_write,if_neg (ne safe),h]
  · cases a <;> simp [transition,state,f,execute,Expr.eval] at step
    rw [← step.2.2,Store.read_write,Store.read_write,if_neg (by omega : 1+i ≠ 12001+n)]
    simp only [Nat.add_left_cancel_iff]
    by_cases eq : i = n
    · subst i
      simp
    · rw [if_neg eq,h]
      split <;> split <;> first | rfl | omega

def single (g : Graph) (r : Root) := {g with roots := #[r]}

def rules (p : Compiled) (air : Bool) (allowed : String → Bool) (x : Point) :=
  match p.program.fetch x.pc with
  | none => false
  | some ins =>
    (air || independent ins.op) &&
    (nextPoints x ins.op).all (fun y => edge (phase p x.pc) (phase p y.pc) ins) &&
    (ins.op != .returnmenu ||
      (allowed (site p x.pc ins.line) &&
       phase p x.pc == if site p x.pc ins.line == misuzu then 69 else 0))

def checked (p : Compiled) (g : Graph) (r : Root) (air : Bool) (allowed : String → Bool) :=
  let table := explore p (single g r)
  phase p ⟨r.entry,0⟩ == 0 && closed p (single g r) true table &&
    table.toList.all (rules p air allowed)

def Ended (p : Compiled) (r : Root) (s t : Store) (id : String) :=
  ∃ c line, Reachable p.program (state ⟨r.entry,0⟩ [] s) (state c [] t) ∧
    p.program.fetch c = some ⟨line,.returnmenu⟩ ∧ site p c line = id

theorem frame {p g r air allowed s t id} (ok : checked p g r air allowed = true)
    (run : Ended p r s t id) :
    allowed id = true ∧ Saved s t (if id == misuzu then 69 else 0) ∧
    (air = false → ∀ z, Local s z → ∃ v, Ended p r z v id ∧ Local t v) ∧
    ∀ k ∈ clearSlots true, t.read k = applyWrites k (s.read k) (expectedWrites true id) := by
  simp only [checked,Bool.and_eq_true,beq_iff_eq] at ok
  obtain ⟨⟨zero,cover⟩,all⟩ := ok
  have root : Point.mk ⟨r.entry,0⟩ [] [] ∈ initialPoints (single g r) := by simp [initialPoints,single]
  have rule {x ins} (atX : At p (single g r) x) (f : p.program.fetch x.pc = some ins) := by
    have h := List.all_eq_true.mp all x (by simpa using at_mem cover atX)
    simp only [rules,f,Bool.and_eq_true] at h
    exact h
  have inv {u} (path : Reachable p.program (state ⟨r.entry,0⟩ [] s) u) :
      ∀ pc, u.cursor = some pc → (∃ xs, At p (single g r) ⟨pc,u.stack,xs⟩) ∧
        Saved s u.regs (phase p pc) ∧ (air = false → ∀ z, Local s z →
          ∃ v, Reachable p.program (state ⟨r.entry,0⟩ [] z) (state pc u.stack v) ∧ Local u.regs v) := by
    induction path with
    | refl =>
      intro pc eq
      cases eq
      exact ⟨⟨_,.root root⟩,by simp [Saved,zero,state],fun _ _ h => ⟨_,.refl,h⟩⟩
    | @step u v a _ move ih =>
      obtain ⟨_|src,ks,before⟩ := u
      · simp [transition] at move
      rintro pc eq
      obtain ⟨dest,rest,after⟩ := v
      cases eq
      obtain ⟨⟨xs,h⟩,saved,sim⟩ := ih src rfl
      cases f : p.program.fetch src with
      | none => simp [transition,f] at move
      | some ins =>
        have reach := covers_step h f move
        have nextMem : Point.mk pc rest (record xs ins.op) ∈ nextPoints ⟨src,ks,xs⟩ ins.op := by
          exact Persistence.successor f move xs
        have law := (rule h f).1
        refine ⟨⟨_,reach⟩,saved_step saved f (List.all_eq_true.mp law.2 _ nextMem) move,?_⟩
        intro off z hz
        obtain ⟨w,path,localEq⟩ := sim off z hz
        obtain ⟨v,step,eq⟩ := simulate localEq f (by simpa [off] using law.1) move
        exact ⟨v,.step path step,eq⟩
  obtain ⟨c,line,path,f,rfl⟩ := run
  obtain ⟨⟨xs,h⟩,saved,sim⟩ := inv path c rfl
  have final := (rule h f).2
  simp only [state,bne_self_eq_false,Bool.false_or,Bool.and_eq_true,beq_iff_eq] at final
  refine ⟨final.1,by simpa only [beq_iff_eq,← final.2] using saved,?_,?_⟩
  · intro off z hz
    obtain ⟨v,reach,eq⟩ := sim off z hz
    exact ⟨v,⟨c,line,reach,f,rfl⟩,eq⟩
  · intro k mem
    apply episode_read cover _ root path f
    simp [clearSlots] at mem
    rcases mem with rfl | rfl | rfl | rfl | rfl | rfl <;> decide

end KeyGuides.AirFrame
