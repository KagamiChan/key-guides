import KeyGuides.Observation
import KeyGuides.Goals

namespace KeyGuides.Monitor
open Reduction Observation

-- The only two loop epochs in the pinned control graph. The checker
-- independently validates these predictions at the physical tests.
def again (id : String) (j : Nat) := id == "seen230+317108" && j == 0
def second (id : String) := ["seen501+305410","seen501+318248","seen501+330448"].contains id

structure Plan (α : Type) where
  start : α
  update : α → Event → α
  again : α → Bool
  second : α → Bool
  requirement : α → List Cursor → String → Bool → Formula := fun _ _ _ _ => .lit true
  provenance : α → Formula := fun _ => .lit true
  inspect : α → Cursor → List Formula := fun _ _ => []
  boundary : α → String → Bool → Bool := fun _ _ _ => true

structure Spec (α : Type) extends Plan α where
  initial : Store

variable {α : Type}

instance : Coe (Spec α) (Plan α) := ⟨Spec.toPlan⟩

def Inspected (q : Plan α) (c : Cursor) (m : α) (s : Store) :=
  ∀ f ∈ q.inspect m c, f.eval s = true

abbrev Point (α : Type) := Cursor × List Cursor × α

def respects (q : Plan α) (m : α) (ks : List Cursor) (s : Store) : List Event → Prop
  | [.tested id pass] => (q.requirement m ks id pass).eval s = true
  | _ => True

def linked (q : Plan α) (m : α) (entry : Nat) :=
  ([Event.exit "seen241+415282",.chapterLink "seen241+415282" entry,.enter entry].foldl q.update m)

/-- Universal tree over the concrete VM. No planner row is used as a proxy
for the history. A link is optional and has its own projected precondition. -/
inductive Safe (p : Compiled) (q : Plan α) : Point α → Store → Prop where
  | exit {c m s line} (f : p.program.fetch c = some ⟨line,.returnmenu⟩)
      (atExit : q.boundary m (site p c line) true = true)
      (saved : site p c line = "seen241+415282" → (q.provenance m).eval s = true)
      (bird : ∀ entry, site p c line = "seen241+415282" →
        p.scenes.findIdx? (· == "seen163") = some entry →
        Safe p q (⟨entry,0⟩,[],linked q m entry) (Replay.project s))
      (checks : Inspected q c m s) : Safe p q (c,[],m) s
  | menu {c m s line k n} (f : p.program.fetch c = some ⟨line,.menu k n⟩)
      (atMenu : q.boundary m (site p c line) false = true)
      (all : ∀ j, j < n →
        Safe p q (next c,[],[Event.beforeMenu (site p c line),.answered (site p c line) j].foldl
          q.update m) (s.write k j))
      (checks : Inspected q c m s) : Safe p q (c,[],m) s
  | auto {c ks m s d rest t es}
      (move : step p (state c ks s) .advance = some (state d rest t,es))
      (ok : respects q m ks s es)
      (tail : Safe p q (d,rest,es.foldl q.update m) t)
      (checks : Inspected q c m s) : Safe p q (c,ks,m) s

variable {p : Compiled} {q : Plan α}

def Live (p : Compiled) (q : Plan α) (s : State) (m : α) : Prop :=
  ∀ c, s.cursor = some c → Safe p q (c,s.stack,m) s.regs

/-- As in Clannad's RunMonitor, discharge the policy on the concrete
pre-state and the arm actually taken, independently of its successor. -/
theorem Live.at_test {c ks r m line e dst}
    (live : Live p q (state c ks r) m)
    (fetch : p.program.fetch c = some ⟨line,.test e dst⟩) :
    (q.requirement m ks (site p c line) (e.eval r != 0)).eval r = true := by
  have safe := live c rfl
  change Safe p q (c,ks,m) r at safe
  cases safe with
  | exit f | menu f => simp [fetch] at f
  | auto move test =>
    simp [step,transition,state,events,fetch,execute] at move
    rw [← move.2] at test
    exact test

theorem Live.at_menu {c ks r m line k n}
    (live : Live p q (state c ks r) m)
    (fetch : p.program.fetch c = some ⟨line,.menu k n⟩) :
    ks = [] ∧ q.boundary m (site p c line) false = true := by
  have safe := live c rfl
  change Safe p q (c,ks,m) r at safe
  cases safe with
  | exit f => simp [fetch] at f
  | auto move => simp [step,transition,state,fetch,execute] at move
  | menu f accept =>
    simp [fetch] at f
    exact ⟨rfl,f.1.symm ▸ accept⟩

theorem Live.at_exit {c ks r m line}
    (live : Live p q (state c ks r) m)
    (fetch : p.program.fetch c = some ⟨line,.returnmenu⟩) :
    q.boundary m (site p c line) true = true ∧
    (site p c line = "seen241+415282" → (q.provenance m).eval r = true) := by
  have safe := live c rfl
  change Safe p q (c,ks,m) r at safe
  cases safe with
  | menu f => simp [fetch] at f
  | auto move => cases ks <;> simp [step,transition,state,fetch,execute,guard] at move <;> contradiction
  | exit f accept saved =>
    simp [fetch] at f
    subst_vars
    exact ⟨accept,saved⟩

theorem Live.inspected {c ks r m} (live : Live p q (state c ks r) m) :
    Inspected q c m r := by
  have safe := live c rfl
  change Safe p q (c,ks,m) r at safe
  cases safe <;> assumption

abbrev Result (p : Compiled) (q : Plan α) (k : Point α) := Formula.Cert (Safe p q k)
variable [DecidableEq α] [Hashable α]

abbrev Memo (p : Compiled) (q : Plan α) := Formula.Memo (Point α) (Safe p q)

private abbrev Pending (p : Compiled) (q : Plan α) (k : Point α) :=
  Formula.Cert fun s => Inspected q k.1 k.2.2 s → Safe p q k s

private def calculate (recall : ∀ k, StateM (Memo p q) (Result p q k))
    (key : Point α) : StateM (Memo p q) (Pending p q key) := do
  let (c,ks,m) := key
  let follow (frames : List Cursor) (d : Cursor) (rest : List Cursor)
      (move : ∀ s, step p (state c frames s) .advance = some (state d rest s,[])) :
      StateM (Memo p q) (Pending p q (c,frames,m)) := do
    let r ← recall (d,rest,m)
    return ⟨r.val,fun s ok => .auto (move s) trivial (r.property s ok)⟩
  match h : p.program.fetch c with
  | none => return Formula.reject
  | some ⟨line,op⟩ =>
    let id := site p c line
    match op with
    | .returnmenu =>
      if accept : q.boundary m id true = true then
        if empty : ks = [] then
          if atSave : id = "seen241+415282" then
            match dest : p.scenes.findIdx? (· == "seen163") with
            | some entry =>
              let r ← recall (⟨entry,0⟩,[],linked q m entry)
              let keep := fun k => 12001 ≤ k && k ≤ 12069
              let out ← Formula.liftF (Formula.guardedJoin (q.provenance m) (Formula.project keep r.val))
              return ⟨out.val, by
                intro s pass
                simp only [out.property,Bool.and_eq_true,Formula.project_eval keep s (Replay.project s) (Replay.projected s)] at pass
                subst ks
                refine .exit h accept (fun _ => pass.1) fun j _ found => ?_
                cases Option.some.inj (found.symm.trans dest)
                exact r.property _ pass.2⟩
            | none => return Formula.reject
          else return ⟨.lit true,by
            subst ks
            exact fun _ _ => .exit h accept (fun eq => False.elim (atSave eq)) fun _ eq _ => False.elim (atSave eq)⟩
      return Formula.reject
    | .menu k n =>
      let [] := ks | return Formula.reject
      if accept : q.boundary m id false = true then
        let child := fun j => (next c,[],[Event.beforeMenu id,.answered id j].foldl q.update m)
        let r ← Formula.allChoices (fun (j : Fin n) s =>
            Safe p q (child j.val) (s.write k j.val)) fun j => do
          let a ← recall (child j.val)
          let out ← Formula.liftF (Formula.rewrite k (.lit j.val) a.val)
          return ⟨out.val,fun s ok => a.property _ (by simpa only [out.property,Expr.eval] using ok)⟩
        return ⟨r.val,fun s ok => .menu h accept fun j hj => r.property s ok ⟨j,hj⟩⟩
      return Formula.reject
    | .test e dst =>
      let branch := fun pass d => (d,ks,q.update m (.tested id pass))
      -- Cut back edges at the phase test. A wrong phase guess makes the
      -- root precondition fail, even when both arms later rejoin.
      let predicted := if id == "seen230+32" then some (!q.again m)
        else if id.startsWith "seen501+" && e == .bin .ne (.read 93) (.lit 0) then some (q.second m)
        else none
      let a ← if predicted == some false then pure Formula.reject else recall (branch true (next c))
      let b ← if predicted == some true then pure Formula.reject else recall (branch false dst)
      let yes ← Formula.liftF (Formula.join none (q.requirement m ks id true) a.val)
      let no ← Formula.liftF (Formula.join none (q.requirement m ks id false) b.val)
      let out ← Formula.liftF (Formula.join (some e) yes.val no.val)
      return ⟨out.val,by
        intro s pass
        simp only [out.property,yes.property,no.property,Formula.combine,Bool.and_eq_true] at pass
        cases test : (e.eval s != 0) <;> simp [test] at pass
        · exact .auto (es := [.tested id false])
            (by simp [step,transition,events,state,h,execute,id,test] <;> simp_all [bne_iff_ne]) pass.1 (b.property s pass.2)
        · exact .auto (es := [.tested id true])
            (by simp [step,transition,events,state,h,execute,id,test] <;> simp_all [bne_iff_ne]) pass.1 (a.property s pass.2)⟩
    | .set k e =>
      let r ← recall (next c,ks,q.update m (.wrote id))
      let out ← Formula.liftF (Formula.rewrite k e r.val)
      return ⟨out.val,by
        intro s pass
        rw [out.property] at pass
        exact .auto (es := [.wrote id]) (by simp [step,transition,events,state,h,execute,id]) trivial (r.property _ pass)⟩
    | .jump d => follow ks d ks (by simp [step,transition,events,state,h,execute])
    | .call d => follow ks d (next c :: ks) (by simp [step,transition,events,state,h,execute])
    | .ret =>
      match ks with
      | [] => return Formula.reject
      | d :: rest =>
        let r ← recall (d,rest,q.update m (.returned c.scene))
        return ⟨r.val,fun s ok => .auto (es := [.returned c.scene])
          (by simp [step,transition,events,state,h,execute]) trivial (r.property s ok)⟩
    | .stop => return Formula.reject

private def inspect (key : Point α) (r : Pending p q key) :
    StateM (Memo p q) (Result p q key) := do
  let rec loop (fs : List Formula) : StateM (Memo p q)
      (Formula.Cert fun s => r.val.eval s = true ∧ ∀ f ∈ fs, f.eval s = true) := do
    match fs with
    | [] => return ⟨r.val,by simp⟩
    | f :: tail =>
      let a ← loop tail
      let b ← Formula.liftF (Formula.guardedJoin f a.val)
      return ⟨b.val,by
        intro s ok
        rw [b.property,Bool.and_eq_true] at ok
        obtain ⟨pass,rest⟩ := a.property s ok.2
        exact ⟨pass,by simp only [List.forall_mem_cons]; exact ⟨ok.1,rest⟩⟩⟩
  let a ← loop (q.inspect key.2.2 key.1)
  return ⟨a.val,fun s ok => (a.property s ok).elim (r.property s)⟩

/-- Pending recurrences and exhaustion contribute false, never a proof. -/
private def solve (key : Point α) : Nat → StateM (Memo p q) (Result p q key)
  | 0 => pure Formula.reject
  | fuel+1 => do
    if let some r := (← get).states.get? key then return r
    modify fun m => {m with states := m.states.insert key Formula.reject}
    if (q.inspect key.2.2 key.1).head? == some (.lit false) then return Formula.reject
    let r ← inspect key (← calculate (fun k => solve k fuel) key)
    modify fun m => {m with states := m.states.insert key r}
    return r

def proofTree (p : Compiled) (q : Plan α) (entry : Nat) :=
  (solve (p := p) (q := q) (⟨entry,0⟩,[],q.update q.start (.enter entry))
    (p.program.foldl (fun n xs => n + xs.size) 0 * 2)).run' {}

def check (p : Compiled) (q : Spec α) (entry : Nat) :=
  ((Formula.evaluate q.initial (proofTree p q.toPlan entry).val).run' {}).val

theorem check_sound {q : Spec α} {entry} (ok : check p q entry = true) :
    Safe p q (⟨entry,0⟩,[],q.update q.start (.enter entry)) q.initial :=
  (proofTree p q.toPlan entry).property q.initial (((Formula.evaluate q.initial _).run' {}).property.trans ok)

private def entries : List (Nat × Store) → List Nat
  | [] => []
  | (e,_) :: rest => (entries rest).insert e

/-- Build once per distinct entry. Each store gets a fresh evaluation cache. -/
def checkAll (p : Compiled) (q : Plan α) (roots : List (Nat × Store)) :=
  (entries roots).all fun entry =>
    let tree := (proofTree p q entry).val
    roots.all fun (e,s) => e != entry || ((Formula.evaluate s tree).run' {}).val

theorem checkAll_sound {roots entry initial} (ok : checkAll p q roots = true)
    (root : (entry,initial) ∈ roots) :
    check p ⟨q,initial⟩ entry = true ∧
    Safe p q (⟨entry,0⟩,[],q.update q.start (.enter entry)) initial := by
  have member : entry ∈ entries roots := by
    clear ok
    induction roots with
    | nil => contradiction
    | cons r rs ih =>
      rcases List.mem_cons.mp root with h | h
      · subst r; simp [entries]
      · simp [entries,ih h]
  have h := List.all_eq_true.mp (List.all_eq_true.mp ok entry member) _ root
  have passed : check p ⟨q,initial⟩ entry = true := by simpa [check] using h
  exact ⟨passed,check_sound passed⟩

omit [DecidableEq α] [Hashable α] in
private theorem live_move {s t a m es} (live : Live p q s m)
    (taken : step p s a = some (t,es)) : Live p q t (es.foldl q.update m) := by
  obtain ⟨_|c,ks,r⟩ := s
  · simp [step,transition] at taken
  have safe := live c rfl
  change Safe p q (c,ks,m) r at safe
  cases safe with
  | exit f =>
    cases a <;> simp [step,transition,f,execute,guard] at taken
    obtain ⟨rfl,rfl⟩ := taken
    simp [Live]
  | menu f _ all =>
    cases a <;> simp [step,transition,events,f,execute,guard] at taken
    split at taken <;> try contradiction
    obtain ⟨rfl,rfl⟩ := taken
    intro d eq
    cases eq
    exact all _ (by assumption)
  | auto move _ tail =>
    cases a with
    | advance =>
      have eq := Option.some.inj (taken.symm.trans move)
      cases eq
      intro d pos
      cases pos
      exact tail
    | choose =>
      cases f : p.program.fetch c with
      | none => simp [step,transition,f] at taken
      | some ins =>
        cases ins with
        | mk line op =>
          cases op <;> simp [step,transition,execute,state,f] at taken move

theorem prefix_safe {q : Spec α} {entry s m} (ok : check p q entry = true)
    (path : Prefix p q.update q.start (state ⟨entry,0⟩ [] q.initial) s m) :
    Live p q s m := by
  induction path with
  | enter origin =>
    cases origin
    intro c pos
    cases pos
    exact check_sound ok
  | move _ taken ih => exact live_move ih taken
  | @link s t m bird _ taken dest ih =>
    obtain ⟨_|c,ks,r⟩ := s
    · simp [step,transition] at taken
    have safe := ih c rfl
    change Safe p q (c,ks,m) r at safe
    cases safe with
    | exit f _ _ link =>
      simp [step,transition,events,f,execute,guard] at taken
      intro d pos
      cases pos
      exact link bird taken.2 dest
    | menu f => simp [step,transition,f,execute] at taken
    | auto move _ _ =>
      cases f : p.program.fetch c with
      | none => simp [step,transition,f] at taken
      | some ins =>
        cases ins with
        | mk line op =>
          cases op <;> simp [step,transition,events,execute,state,f,guard] at taken move
          split at move
          · simp at move
          · contradiction

/-- A finite history projection over the certified answer DAG. Joins retain
every distinct derivative, even when the score and next menu coincide. -/
abbrev Table (β : Type) := Array (List β)

namespace Table
variable {β : Type} [DecidableEq β]

def build (g : Graph) (start : β) (advance : β → Required.Pick → β) : Table β := Id.run do
  let mut seen : Table β := Array.mkArray g.rows.size []
  let mut pending := g.roots.toList.map fun r => (r.row,start)
  for _ in [:g.rows.size+1] do
    if pending.isEmpty then break
    let mut work := []
    for (i,m) in pending do
      if seen[i]!.contains m then continue
      seen := seen.modify i (m :: ·)
      let r := g.rows[i]!
      for j in [:r.children.size] do
        work := (r.children[j]!,advance m (r.site,j)) :: work
    pending := work
  return seen

def closed (g : Graph) (start : β) (advance : β → Required.Pick → β)
    (t : Table β) (accept : Nat → β → Nat → Bool) :=
  (g.roots.toList.all fun r => start ∈ t[r.row]!) &&
    Required.allLt g.rows.size fun i b =>
      let r := g.rows[i]'b
      t[i]!.all fun m => Required.allLt r.children.size fun j v =>
        accept i m j && (t[r.children[j]'v]!).contains (advance m (r.site,j))

inductive AtRow (g : Graph) (start : β) (advance : β → Required.Pick → β) : Nat → β → Prop where
  | enter {r} (root : r ∈ g.roots.toList) : AtRow g start advance r.row start
  | answer {i m j} (prior : AtRow g start advance i m)
      (b : i < g.rows.size) (v : j < g.rows[i].children.size) :
      AtRow g start advance g.rows[i].children[j] (advance m (g.rows[i].site,j))

theorem member {g : Graph} {start : β} {advance t accept i m}
    (ok : closed g start advance t accept = true) (path : AtRow g start advance i m) :
    m ∈ t[i]! := by
  obtain ⟨roots,edges⟩ := Bool.and_eq_true_iff.mp ok
  induction path with
  | enter root => exact of_decide_eq_true (List.all_eq_true.mp roots _ root)
  | @answer i m j _ h u ih =>
    have next := Required.allLt_true
      (List.all_eq_true.mp (Required.allLt_true edges i h (Nat.zero_le _)) m ih) j u (Nat.zero_le _)
    exact List.contains_iff_mem.mp (Bool.and_eq_true_iff.mp next).2

theorem all_prefixes {g : Graph} {start : β} {advance t accept i m}
    (ok : closed g start advance t accept = true) (path : AtRow g start advance i m)
    (b : i < g.rows.size) {j} (v : j < g.rows[i].children.size) : accept i m j = true := by
  have mem := member ok path
  obtain ⟨_,edges⟩ := Bool.and_eq_true_iff.mp ok
  have step {k a l} (mem : a ∈ t[k]!) (bound : k < g.rows.size)
      (valid : l < g.rows[k].children.size) :=
    Bool.and_eq_true_iff.mp (Required.allLt_true
      (List.all_eq_true.mp (Required.allLt_true edges k bound (Nat.zero_le _)) a mem)
      l valid (Nat.zero_le _))
  exact (step mem b v).1

omit [DecidableEq β] in
/-- Every answer in a VM play, after any number of automatic
transitions, has the derivative of its actual earlier picks. -/
theorem vm_prefix {g : Graph} {start : β} {advance : β → Required.Pick → β}
    {p post c ks s r goal front site j tail}
    (root : r ∈ g.roots.toList)
    (m : Matches p g.rows post (c,ks,r.row) s)
    (run : Plays p goal c ks s (front ++ (site,j)::tail)) :
    ∃ i, AtRow g start advance i (front.foldl advance start) ∧
      ∃ b : i < g.rows.size, g.rows[i].site = site ∧ j < g.rows[i].children.size := by
  have loop {i a} (atRow : AtRow g start advance i a)
      (legal : follows g.rows goal i (front ++ (site,j)::tail) = true) :
      ∃ u, AtRow g start advance u (front.foldl advance a) ∧
        ∃ b : u < g.rows.size, g.rows[u].site = site ∧ j < g.rows[u].children.size := by
    clear run
    induction front generalizing i a with
    | nil =>
      rw [List.nil_append,follows] at legal
      split at legal <;> try contradiction
      split at legal <;> try contradiction
      exact ⟨i,atRow,by assumption,eq_of_beq (Bool.and_eq_true_iff.mp legal).1,by assumption⟩
    | cons pick rest ih =>
      obtain ⟨id,k⟩ := pick
      rw [List.cons_append,follows] at legal
      split at legal <;> try contradiction
      split at legal <;> try contradiction
      obtain ⟨name,more⟩ := Bool.and_eq_true_iff.mp legal
      rw [List.foldl_cons,← eq_of_beq name]
      exact ih (.answer atRow (by assumption) (by assumption)) more
  exact loop (.enter root) (projects m run)

end Table
end KeyGuides.Monitor
