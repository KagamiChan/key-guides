import KeyGuides.Guard

namespace KeyGuides.Kanon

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

def completion (h : Nat) (id : String) : Reduction.Formula :=
  let post := fun (a : HistoryAxis) => Reduction.flag a.register (if id == a.exit then 1 else a.value h)
  .fork 0 none (post nayuki) (post mai)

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

def validate (p : Compiled) (allowed : Reduction.Post) (scores : Array Int)
    (rows : Reduction.Rows) (entry root h : Nat) (missing : Std.HashSet String) :=
  scores[root]? == some 0 &&
    Reduction.check p rows entry root (initial h)
      (Guard.protect missing (scorePost rows scores (Reduction.atExit rows allowed (completion h))))

end KeyGuides.Kanon
