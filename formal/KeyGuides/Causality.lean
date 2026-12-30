import KeyGuides.Partitions

namespace KeyGuides.Condition
open Reduction Observation

/-- On histories containing the nominated menu, the presence of another
menu determines the test result. Using the nominee itself as the marker
certifies a constant arm on that domain. Both observations ignore indices. -/
structure Separator where
  menu : String
  marker : String
  pass : Bool

namespace Separator

structure Memory where
  present : Bool := false
  marked : Bool := false
  again : Bool := false
  second : Bool := false
  deriving DecidableEq, Hashable

def record (q : Separator) (m : Memory) : Event → Memory
  | .answered x j => ⟨m.present || q.menu == x,m.marked || q.marker == x,
      m.again || Monitor.again x j,m.second || Monitor.second x⟩
  | _ => m

def spec (q : Separator) (initial : Store) (id : String) : Monitor.Spec Memory where
  initial := initial
  start := {}
  update := record q
  again := Memory.again
  second := Memory.second
  requirement := fun m _ x b => .lit (x != id || !m.present || (m.marked == (b == q.pass)))

variable {p : Compiled} {q : Separator} {id : String} {entry : Nat} {initial : Store}

private theorem predicts {s xs b}
    (ok : Monitor.check p (q.spec initial id) entry = true)
    (run : FiresAfter p id s xs b) {m}
    (path : Prefix p (record q) {} (state ⟨entry,0⟩ [] initial) s m) :
    (m.present || (xs.map Prod.fst).contains q.menu) = true →
    (m.marked || (xs.map Prod.fst).contains q.marker) = (b == q.pass) := by
  induction run generalizing m with
  | @hit s c line e dst pos f name =>
    obtain ⟨pc,ks,r⟩ := s
    cases pos
    have h := (Monitor.prefix_safe ok path).at_test f
    simp [spec,name,Formula.eval] at h
    cases hm : m.present <;> simp_all
  | @auto s t xs b move _ ih =>
    have silent : (events p s .advance).foldl (record q) m = m := by
      unfold events
      split
      · rfl
      · split <;> try rfl
        unfold eventsOp
        split <;> first | rfl | contradiction
    have nextPath := path.move (a := .advance) (t := t) (es := events p s .advance)
      (by simp [step,move])
    rw [silent] at nextPath
    exact ih nextPath
  | choice move _ ih =>
    simpa [record,List.contains_cons,Bool.or_assoc] using ih (path.move move)
  | link move bird _ ih => exact ih (path.link move bird)

def initialStore (air : Bool) (r : Root) : Store := if air then {} else Kanon.initial r.history

/-- Bird rows are continuations, never fresh roots. Monitor.check follows
the actual DREAM exit and its projected store into the bird chapter. -/
def check (q : Separator) (p : Compiled) (g : Graph) (air : Bool) (id : String) :=
  g.roots.toList.all fun r => r.scene == "seen163" ||
    Monitor.check p (q.spec (initialStore air r) id) r.entry

/-- Even after an arbitrary common VM history, two executions with the
same remaining menu coordinates cannot flip this test by changing the
nominated answer. This also covers a link in either remaining trace. -/
theorem no_flip {g : Graph} {air r s log b} {w : Flip}
    (ok : q.check p g air id = true)
    (root : r ∈ g.roots.toList) (fresh : r.scene ≠ "seen163")
    (path : History p (state ⟨r.entry,0⟩ [] (initialStore air r)) s log)
    (same : w.pick.1 = q.menu) :
    ¬ (FiresAfter p id s (w.inputs w.pick.2) b ∧
       FiresAfter p id s (w.inputs w.alternative) (!b)) := by
  have safe := List.all_eq_true.mp ok r root
  simp only [beq_iff_eq,fresh,Bool.or_eq_true,false_or] at safe
  rintro ⟨a,d⟩
  have prior := path.project (record q) {}
  have left := predicts safe a prior (by simp [Flip.inputs,same])
  have right := predicts safe d prior (by simp [Flip.inputs,same])
  simp only [Flip.inputs,List.map_append,List.map_cons] at left right
  have contra := left.symm.trans right
  cases b <;> cases hp : q.pass <;> simp [hp] at contra

/-- Sample differences propose markers only. If the other arm lacks a
sample containing the menu, try a constant prediction on that domain. -/
def find (p : Compiled) (g : Graph) (seen : Replay.Seen) (air : Bool)
    (id menu : String) (yes : Bool) :
    Option {q : Separator // q.menu = menu ∧ q.check p g air id = true} := Id.run do
  let menus := fun b => ((sampleAt seen menu id b).map fun x =>
    (x.2.reverse.map Prod.fst).dropWhile (· != menu)).getD []
  for b in [yes,!yes] do
    let other := menus (!b)
    for marker in menus b do
      if other.contains marker then continue
      let q : Separator := ⟨menu,marker,b⟩
      if ok : q.check p g air id then return some ⟨q,rfl,ok⟩
  return none

end Separator
end KeyGuides.Condition
