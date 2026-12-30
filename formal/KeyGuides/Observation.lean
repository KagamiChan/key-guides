import KeyGuides.Replay

namespace KeyGuides.Observation
open Reduction

inductive Event where
  | enter (scene : Nat)
  | beforeMenu (id : String)
  | answered (id : String) (index : Nat)
  | wrote (id : String)
  | tested (id : String) (pass : Bool)
  | returned (scene : Nat)
  | exit (id : String)
  | chapterLink (source : String) (entry : Nat)
  deriving DecidableEq, Hashable

def eventsOp (p : Compiled) (c : Cursor) (r : Store) (i : Instr) (a : Action) : List Event :=
  match i.op, a with
  | .menu .., .choose j => [.beforeMenu (site p c i.line), .answered (site p c i.line) j]
  | .set .., .advance => [.wrote (site p c i.line)]
  | .test e _, .advance => [.tested (site p c i.line) (e.eval r != 0)]
  | .ret, .advance => [.returned c.scene]
  | .returnmenu, .advance => [.exit (site p c i.line)]
  | _, _ => []

/-- A successful menu transition emits the prompt before the indexed answer.
Tests read the pre-state. No event can make an illegal action executable. -/
def events (p : Compiled) (s : State) (a : Action) : List Event :=
  match s.cursor with
  | none => []
  | some c =>
    match p.program.fetch c with
    | some i => eventsOp p c s.regs i a
    | none => []

theorem events_fetch {p : Compiled} {c ks r i a} (f : p.program.fetch c = some i) :
    events p (state c ks r) a = eventsOp p c r i a := by
  simp only [events,state,f]

def step (p : Compiled) (s : State) (a : Action) :=
  (transition p.program s a).map fun t => (t,events p s a)

theorem step_fetch {p : Compiled} {c ks r i a} (f : p.program.fetch c = some i) :
    step p (state c ks r) a =
      (execute (state c ks r) (next c) i.op a).map fun t => (t,eventsOp p c r i a) := by
  rw [step,events_fetch f,state,transition_some f]

theorem step_some {p : Compiled} {s a t es} (h : step p s a = some (t,es)) :
    transition p.program s a = some t ∧ events p s a = es := by
  unfold step at h
  cases e : transition p.program s a with
  | none => rw [e] at h; contradiction
  | some u =>
    rw [e] at h
    cases h
    exact ⟨rfl,rfl⟩

theorem step_exit {p : Compiled} {s t id} (h : step p s .advance = some (t,[.exit id])) :
    t.cursor = none := by
  obtain ⟨move,emitted⟩ := step_some h
  obtain ⟨_|c,ks,r⟩ := s
  · contradiction
  cases f : p.program.fetch c with
  | none => simp only [events,f] at emitted; contradiction
  | some i =>
    obtain ⟨line,op⟩ := i
    erw [events_fetch f] at emitted
    cases op <;> simp only [eventsOp,List.cons.injEq,reduceCtorEq,and_self,false_and] at emitted
    rw [transition_some f,execute_exit] at move
    split at move <;> cases move
    rfl

theorem erase_step (p : Compiled) (s : State) (a : Action) :
    (step p s a).map Prod.fst = transition p.program s a := by
  unfold step
  cases transition p.program s a <;> rfl

variable {p : Compiled} {rows : Rows} {post : Post} {α : Type}

/-- Episodes start explicitly. The only optional link consumes a real DREAM
exit and projects that very save, never an arbitrary direct bird root. -/
inductive Prefix (p : Compiled) (update : α → Event → α) (initial : α) (start : State) :
    State → α → Prop where
  | enter {entry regs} (origin : start = state ⟨entry,0⟩ [] regs) :
      Prefix p update initial start start (update initial (.enter entry))
  | move {s t a m es} (prior : Prefix p update initial start s m)
      (taken : step p s a = some (t,es)) : Prefix p update initial start t (es.foldl update m)
  | link {s t m entry} (prior : Prefix p update initial start s m)
      (taken : step p s .advance = some (t,[.exit "seen241+415282"]))
      (bird : p.scenes.findIdx? (· == "seen163") = some entry) :
      Prefix p update initial start (state ⟨entry,0⟩ [] (Replay.project s.regs))
        ([.exit "seen241+415282",.chapterLink "seen241+415282" entry,.enter entry].foldl update m)

/-- A proof-only log. Projecting it at any legal cut gives the same state
as running the finite observer, including across a real chapter link. -/
abbrev History (p : Compiled) :=
  Prefix p (fun (xs : List Event) e => xs ++ [e]) []

theorem History.project {start s xs} (path : History p start s xs)
    (update : α → Event → α) (initial : α) :
    Prefix p update initial start s (xs.foldl update initial) := by
  have append (ys es : List Event) :
      es.foldl (fun zs e => zs ++ [e]) ys = ys ++ es := by
    induction es generalizing ys with
    | nil => simp
    | cons e es ih => simp [ih]
  induction path with
  | enter origin => exact .enter origin
  | move _ taken ih =>
    rw [append,List.foldl_append]
    exact .move ih taken
  | link _ taken bird ih =>
    rw [append,List.foldl_append]
    exact .link ih taken bird

/-- Monitor every branch of the reduction tree, retaining the original row,
postcondition and caller frames. -/
inductive Monitored (p : Compiled) (rows : Rows) (post : Post) (update : α → Event → α) :
    Key → Store → α → Prop where
  | exit {c ks i s m line}
      (fetch : p.program.fetch c = some ⟨line,.returnmenu⟩)
      (empty : ks = []) (b : i < rows.size) (name : rows[i].site = site p c line)
      (leaf : rows[i].children.size = 0) (ok : (post i rows[i].site).eval s = true)
      (taken : step p (state c ks s) .advance =
        some ({cursor := none, regs := s},[.exit (site p c line)])) :
      Monitored p rows post update (c,ks,i) s m
  | menu {c ks i s m line k n}
      (fetch : p.program.fetch c = some ⟨line,.menu k n⟩)
      (b : i < rows.size) (name : rows[i].site = site p c line)
      (arity : rows[i].children.size = n) (pos : 0 < n) (ok : (post i rows[i].site).eval s = true)
      (legal : ∀ j, j < rows[i].children.size →
        let es := [Event.beforeMenu rows[i].site,.answered rows[i].site j]
        step p (state c ks s) (.choose j) = some (state (next c) ks (s.write k j),es))
      (all : ∀ j (h : j < rows[i].children.size),
        let es := [Event.beforeMenu rows[i].site,.answered rows[i].site j]
        Monitored p rows post update (next c,ks,rows[i].children[j]) (s.write k j) (es.foldl update m)) :
      Monitored p rows post update (c,ks,i) s m
  | advance {c ks i s m d rest t es}
      (taken : step p (state c ks s) .advance = some (state d rest t,es))
      (seen : observed p (post i) c s = true)
      (tail : Monitored p rows post update (d,rest,i) t (es.foldl update m)) :
      Monitored p rows post update (c,ks,i) s m

theorem monitored_matches (update : α → Event → α) (m : α) (q : Key) (s : Store) :
    Monitored p rows post update q s m ↔ Matches p rows post q s := by
  constructor
  · intro mon
    induction mon with
    | exit f e b n l ok => exact .exit f e b n l ok
    | menu f b n a pos ok _ _ ih => exact .menu f b n a pos ok ih
    | advance taken seen _ ih =>
      exact .advance (by rw [← erase_step, taken]; rfl) seen ih
  · intro base
    induction base generalizing m with
    | exit f e b n l ok =>
      exact .exit f e b n l ok (by rw [step_fetch f,e]; rfl)
    | menu f b name arity pos ok _ ih =>
      refine .menu f b name arity pos ok ?_ fun j h => ih j h _
      intro j h
      rw [arity] at h
      rw [step_fetch f,execute_menu,if_pos h,name]; rfl
    | @advance c ks i s _ _ _ move seen _ ih =>
      exact .advance (es := events p (state c ks s) .advance) (by simp [step,move]) seen (ih _)

/-- A segment contains advances only and terminates before consuming the
next input or returning to the title. Its endpoint is the planner row. -/
inductive Segment (p : Compiled) (rows : Rows) (i : Nat) : State → List Event → State → Prop where
  | done {c ks s line op} (fetch : p.program.fetch c = some ⟨line,op⟩)
      (shape : match op with
        | .menu _ n => rows[i]?.any (fun r => r.site == site p c line && r.children.size == n)
        | .returnmenu => ks.isEmpty && rows[i]?.any (fun r => r.site == site p c line && r.children.isEmpty)
        | _ => false) : Segment p rows i (state c ks s) [] (state c ks s)
  | more {s t u es tail} (move : step p s .advance = some (t,es))
      (live : t.cursor ≠ none) (rest : Segment p rows i t tail u) :
      Segment p rows i s (es ++ tail) u

theorem first_segment {q s} (base : Matches p rows post q s) :
    ∃ es u, Segment p rows q.2.2 (state q.1 q.2.1 s) es u := by
  have boundary := Dispatch.first base
  generalize state q.1 q.2.1 s = t at boundary ⊢
  induction boundary with
  | done f shape => exact ⟨_,_,.done f shape⟩
  | @more src _ move live _ ih =>
    obtain ⟨es,u,tail⟩ := ih
    exact ⟨_,u,.more (es := events p src .advance) (by simp [step,move]) live tail⟩

end KeyGuides.Observation
