import KeyGuides.Guard

namespace KeyGuides.Kanon
open Reduction

structure HistoryAxis where
  id : String
  register : Slot
  bit : Nat
  exit : String

def nayuki : HistoryAxis := ⟨"nayuki",12001,0,"seen401+340446"⟩
def mai : HistoryAxis := ⟨"mai",12002,1,"seen288+385918"⟩

def HistoryAxis.value (axis : HistoryAxis) (h : Nat) := h / (2 ^ axis.bit) % 2

def initial (h : Nat) : Store :=
  (({} : Store).write nayuki.register (nayuki.value h)).write mai.register (mai.value h)

def sayuri := "seen248+235764"

def endings := [nayuki.exit,mai.exit,sayuri,"seen236+228286","seen236+346060",
  "seen259+8348","seen288+225194","seen412+300626","seen412+307348",
  "seen424+100862","seen424+110620"]

def available (unlocked : Bool) (id : String) :=
  endings.contains id && (id != sayuri || unlocked)

def completion (h : Nat) (id : String) : Reduction.Formula :=
  let post := fun (a : HistoryAxis) => Reduction.flag a.register (if id == a.exit then 1 else a.value h)
  if available (mai.value h == 1) id then .fork 0 none (post nayuki) (post mai) else .lit false

def scoreEdges (rows : Reduction.Rows) (scores : Array Int) (i : Nat) (gains : Array Int) : Bool :=
  match rows[i]?, scores[i]? with
  | some row, some total =>
    if h : row.children.size = gains.size then
      Required.allLt gains.size fun j valid =>
        scores[row.children[j]'(by rwa [h])]? == some (total + gains[j])
    else false
  | _, _ => false

theorem scoreEdges_sound {rows : Reduction.Rows} {scores gains : Array Int} {i : Nat} {total : Int}
    (b : i < rows.size) (found : scores[i]? = some total) (ok : scoreEdges rows scores i gains = true)
    (j : Fin gains.size) (valid : j.val < rows[i].children.size) :
    scores[rows[i].children[j.val]]? = some (total + gains[j]) := by
  simp [scoreEdges, b, found] at ok
  split at ok
  · exact eq_of_beq (Required.allLt_true ok j.val j.isLt (Nat.zero_le _))
  · contradiction

/-- Intermediate guards can precede the award. Compare only at the next decision or exit. -/
def scorePost (rows : Reduction.Rows) (scores : Array Int) (allowed : Reduction.Post) : Reduction.Post :=
  fun i id =>
    if rows[i]?.any (·.site == id) then
      match scores[i]? with
      | none => .lit false
      | some n => .fork (hash (n,allowed i id)) (some (.bin .eq (.read 6005) (.lit n)))
          (allowed i id) (.lit false)
    else allowed i id

theorem scorePost_spec {rows : Reduction.Rows} {scores : Array Int} {i : Nat} {total : Int}
    (b : i < rows.size) (found : scores[i]? = some total) (allowed : Reduction.Post) (s : Store) :
    (scorePost rows scores allowed i rows[i].site).eval s = true ↔
      (allowed i rows[i].site).eval s = true ∧ s.read 6005 = total := by
  simp [scorePost, b, found, Reduction.Formula.eval, Reduction.Formula.combine, Expr.eval, truth, and_comm]

def checkpoints : List (String × Nat) := [("seen160+177434",15),("seen180+184030",19)]

def assertion (e : Expr) : Formula := .fork (hash e) (some e) (.lit true) (.lit false)

def scoreTest (total : Int) (minimum : Nat) (pass : Bool) : Formula :=
  .fork (hash (total,minimum,pass)) none (assertion (.bin .eq (.read 6005) (.lit total)))
    (.lit (pass == decide (total < minimum)))

theorem score_at_test (s : Store) (total : Int) (minimum : Nat) (pass : Bool) :
    (scoreTest total minimum pass).eval s = true ↔
      s.read 6005 = total ∧ (pass = false ↔ (minimum : Int) ≤ total) := by
  cases pass <;> simp [scoreTest,assertion,Formula.eval,Formula.combine,Expr.eval,truth] <;> omega

def inputs : List Slot := [7,12,19,31]

def sum (slots : List Slot) : Expr :=
  slots.foldr (fun k rest => .bin .add (.bin .eq (.read k) (.lit 1)) rest) (.lit 0)

def bounded (k : Slot) (n : Int) : Formula :=
  .fork (hash (k,n)) none (.fork (hash k) (some (.bin .le (.read k) (.lit (-1)))) (.lit false) (.lit true))
    (assertion (.bin .le (.read k) (.lit n)))

theorem bounds (k : Slot) (n : Int) (s : Store) :
    (bounded k n).eval s = true ↔ 0 ≤ s.read k ∧ s.read k ≤ n := by
  simp [bounded,assertion,Formula.eval,Formula.combine,Expr.eval,truth] <;> omega

theorem subtract_progress {v : Int} (bound : v ≤ 5) (subtract : ¬ v ≤ 2) :
    0 ≤ v + (-3) ∧ v + (-3) ≤ 2 ∧ v + (-3) < v := by omega

/-- The selector still holds the answer throughout the second epoch. -/
def scratch (later : Bool) (terms := inputs) : Formula :=
  .fork (hash (later,terms)) none (bounded 6006 (if later then 1 else 4))
    (assertion (.bin .eq (.read 6006) (if later then .read 6004 else sum terms)))

theorem scratch_epoch (s : Store) (later : Bool) :
    (scratch later).eval s = true ↔
      (0 ≤ s.read 6006 ∧ s.read 6006 ≤ (if later then 1 else 4)) ∧
      s.read 6006 = (if later then s.read 6004 else (sum inputs).eval s) := by
  cases later <;> simp [scratch,assertion,Formula.eval,Formula.combine,Expr.eval,truth,bounds]

theorem quiet_flags (s : Store) (ok : (scratch false).eval s = true) :
    s.read 6006 ≤ 0 ↔ ∀ k ∈ inputs, s.read k ≠ 1 := by
  have eq := ((scratch_epoch s false).mp ok).2
  simp [inputs,sum,Expr.eval,truth] at eq ⊢
  omega

/-- Certify the saturating cascade with an arbitrary caller and arbitrary
unrelated registers. Every recursive edge spends one automatic step. -/
inductive Returns (p : Compiled) (dest : Cursor) (ks : List Cursor) (value : Int) : State → Prop where
  | done {s : Store} (hit : s.read 6003 = value) : Returns p dest ks value (state dest ks s)
  | more {s t} (move : transition p.program s .advance = some t)
      (tail : Returns p dest ks value t) : Returns p dest ks value s

def progress (p : Compiled) (c : Cursor) (v goal : Int) : Nat →
    Option (PLift (∀ (s : Store) dest ks, s.read 6003 = v →
      Returns p dest ks goal (state c (dest :: ks) s)))
  | 0 => none
  | fuel+1 => do
    match f : p.program.fetch c with
    | some ⟨_,.ret⟩ =>
      if eq : v = goal then
        return ⟨fun _ _ _ h => .more (by simp [transition,state,f,execute]) (.done (h.trans eq))⟩
      none
    | some ⟨_,.jump d⟩ =>
      let tail ← progress p d v goal fuel
      return ⟨fun s dest ks h => .more (by simp [transition,state,f,execute]) (tail.down s dest ks h)⟩
    | some ⟨_,.set 6003 (.lit n)⟩ =>
      let tail ← progress p (next c) n goal fuel
      return ⟨fun s dest ks _ => .more (by simp [transition,state,f,execute,Expr.eval])
        (tail.down (s.write 6003 n) dest ks (by simp [Store.read_write]))⟩
    | some ⟨_,.test (.bin .ne (.read 6003) (.lit n)) d⟩ =>
      let tail ← progress p (if v ≠ n then next c else d) v goal fuel
      return ⟨fun s dest ks h => .more
        (by by_cases eq : v = n <;> simp [transition,state,f,execute,Expr.eval,h,truth,eq])
        (tail.down s dest ks h)⟩
    | _ => none

def measurements (p : Compiled) (source : Array Row) (scores : Array Int) :
    Except String Post := do
  let some scene := p.scenes.findIdx? (· == "seen500") | throw "Missing counter routine"
  for v in [:7] do
    unless (progress p ⟨scene,0⟩ v (min (v+1) 6) 32).isSome do throw "Counter progress"
  let mut checks : Std.HashMap String (Nat → Formula) := {}
  for row in source do
    let .test (.bin op (.read k) (.lit n)) dst := row.op | continue
    let id := row.loc.key
    if k == 6002 then
      let some sub := source.find? (·.loc == dst) | throw "Missing subtraction"
      unless op == .le && n == 2 && sub.op == .set 6002 (.bin .add (.read 6002) (.lit (-3))) &&
          source.any (fun r => r.loc == sub.fall && r.op == .call ⟨"seen500",0⟩) do
        throw "Counter cycle"
    for pass in [true,false] do
      let key := arm id pass
      if k == 6005 then
        let some (_,threshold) := checkpoints.find? (·.1 == id) | throw "Unknown threshold"
        checks := checks.insert key fun i => scoreTest scores[i]! threshold pass
  checks := checks.insert "seen198+220698" fun _ => flag 6006 0
  return fun i key => match checks[key]? with
    | some checkAt => checkAt i
    | none => .lit true

inductive Change where
  | add (delta : Int)
  | reset (value : Int)
  | award
  deriving DecidableEq

def Change.apply (v : Int) : Change → Int
  | .add d => v + d
  | .reset n => n
  | .award => min (v + 1) 6

theorem award_bound {v : Int} (h : 0 ≤ v) :
    0 ≤ Change.apply v .award ∧ Change.apply v .award ≤ 6 ∧
    (Change.apply v .award = 6 ↔ 5 ≤ v) := by simp [Change.apply]; omega

abbrev Ledger := Std.HashMap String Change

/-- The cascade awards one point on the selected write, independently of
the literal stored there. A saturated call makes no write. -/
def ledger (source : Array Row) (slot : Slot) : Except String Ledger := do
  let mut out : Ledger := {}
  for row in source do
    let .set k e := row.op | continue
    if k != slot then continue
    let change ← match k,e with
      | 6003,.lit _ => pure Change.award
      | 6006,.lit n => pure (.reset n)
      | _,.bin .add (.read r) (.lit n) =>
        unless r == k do throw "Foreign counter input"
        pure (.add n)
      | _,_ => throw "Unexpected counter write"
    out := out.insert row.loc.key change
  return out

def counterTests (source : Array Row) (slot : Nat) : Std.HashMap String Formula :=
  source.foldl (fun m row => match row.op with
    | .test (.bin _ (.read k) _) _ =>
      if k != slot then m else m.insert row.loc.key
        (if k == 6006 then scratch (row.loc.scene == "seen198")
         else bounded k (if k == 6002 then 5 else 6))
    | _ => m) {}

/-- Control reconvergence does not imply identical messages or registers.
Only automatic instructions are allowed before the join. -/
inductive Rejoins (p : Program) (dest : Cursor) (base : List Cursor) : State → Prop where
  | done {s} : Rejoins p dest base (state dest base s)
  | more {s t} (step : transition p s .advance = some t)
      (tail : Rejoins p dest base t) : Rejoins p dest base s

def joins (p : Program) (dest c : Cursor) (ks : List Cursor) : Nat → Bool
  | 0 => false
  | n+1 =>
    if c == dest && ks.isEmpty then true else
    match p.fetch c with
    | some ⟨_,.jump d⟩ => joins p dest d ks n
    | some ⟨_,.set ..⟩ => joins p dest (next c) ks n
    | some ⟨_,.test _ d⟩ => joins p dest (next c) ks n && joins p dest d ks n
    | some ⟨_,.call d⟩ => joins p dest d (next c :: ks) n
    | some ⟨_,.ret⟩ => match ks with
      | d :: rest => joins p dest d rest n
      | [] => false
    | _ => false

theorem joins_sound {p dest c ks n} (ok : joins p dest c ks n = true) (base : List Cursor) (s : Store) :
    Rejoins p dest base (state c (ks ++ base) s) := by
  induction n generalizing c ks s with
  | zero => contradiction
  | succ n ih =>
    simp only [joins] at ok
    split at ok
    · rename_i h
      simp at h
      rw [h.1,h.2]
      exact .done
    split at ok <;> try contradiction
    · rename_i f
      exact .more (by simp [transition,state,f,execute]) (ih ok s)
    · rename_i k e f
      exact .more (by simp [transition,state,f,execute]) (ih ok (s.write k (e.eval s)))
    · rename_i e d f
      obtain ⟨a,b⟩ := Bool.and_eq_true _ _ |>.mp ok
      by_cases h : e.eval s ≠ 0
      · exact .more (by simp [transition,state,f,execute,h]) (ih a s)
      · exact .more (by simp [transition,state,f,execute,h]) (ih b s)
    · rename_i f
      exact .more (by simp [transition,state,f,execute]) (ih ok s)
    · rename_i f
      split at ok <;> try contradiction
      exact .more (by simp [transition,state,f,execute]) (ih ok s)

def validateWith (table : Reduction.Ranks) (p : Compiled) (allowed : Reduction.Post) (scores : Array Int)
    (rows : Reduction.Rows) (entry root h : Nat) (missing : Std.HashSet String) :=
  scores[root]? == some 0 &&
    Reduction.checkWith table p rows entry root (initial h)
      (Guard.protect missing (scorePost rows scores (Reduction.atExit rows allowed (completion h))))

def validate (p : Compiled) (allowed : Reduction.Post) (scores : Array Int)
    (rows : Reduction.Rows) (entry root h : Nat) (missing : Std.HashSet String) :=
  validateWith (Reduction.ranks p rows) p allowed scores rows entry root h missing

end KeyGuides.Kanon
