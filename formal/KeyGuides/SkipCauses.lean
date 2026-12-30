import KeyGuides.Guidance
import KeyGuides.Partitions
import KeyGuides.FirstEntry

namespace KeyGuides.SkipCauses
open Lean Reduction

inductive Cause where
  | picked (site : String) (index : Nat)
  | observed (site : String) (pass : Bool)
  | not (child : Cause)
  | any (children : List Cause)
  | all (children : List Cause)

-- Deriving ToJson for nested recursion emits a partial definition in Lean 4.16.
private def Cause.encode : Cause → Json
  | .picked site index => Json.mkObj [("picked", Json.mkObj [("site", toJson site), ("index", toJson index)])]
  | .observed site pass => Json.mkObj [("observed", Json.mkObj [("site", toJson site), ("pass", toJson pass)])]
  | .not child => Json.mkObj [("not", Json.mkObj [("child", child.encode)])]
  | .any children =>
    let encoded := children.attach.map fun c =>
      have := List.sizeOf_lt_of_mem c.property
      c.val.encode
    Json.mkObj [("any", Json.mkObj [("children", toJson encoded)])]
  | .all children =>
    let encoded := children.attach.map fun c =>
      have := List.sizeOf_lt_of_mem c.property
      c.val.encode
    Json.mkObj [("all", Json.mkObj [("children", toJson encoded)])]

instance : ToJson Cause := ⟨Cause.encode⟩

/-- Truncating at every occurrence turns first entrance into a leaf query.
The root scopes the necessity, even if several histories share this menu. -/
def truncate (rows : Rows) (target : String) : Rows :=
  rows.map fun r => if r.site == target then {r with children := #[]} else r

def bypass (rows : Rows) (d : Array Nat) (p : Required.Pick) :=
  rows.any (fun r => r.site == p.1 && p.2 < r.children.size) &&
  rows.all fun r => r.site != p.1 ||
    r.children[p.2]?.any (fun i => d[i]? == some 0)

theorem bypass_sound {rows : Rows} {d : Array Nat} {p : Required.Pick} {goal : Nat → Bool}
    (ok : Guidance.certified rows goal (Required.bits d) = true)
    (cut : bypass rows d p = true) {r : Required.Row} (mem : r ∈ rows) (site : r.site = p.1)
    {i : Nat} (child : r.children[p.2]? = some i) (bound : i < rows.size) :
    ¬ Guidance.Reaches rows goal i := by
  have h := Array.all_eq_true_iff_forall_mem.mp (Bool.and_eq_true_iff.mp cut).2 r mem
  simp [site,child,beq_iff_eq] at h
  rw [← Guidance.certified_iff ok bound]
  simp [Required.bits,h]

theorem necessary {rows back root goal path must}
    (ok : Required.batch rows back root goal path must = true)
    (p : Required.Pick) (member : p ∈ path) (required : must.contains p = true) :
    ¬ Required.Avoids rows goal p root := by
  rw [← (Required.batch_sound ok).2 p member,required]
  decide

/-- A VM prefix ending at the first visit to a menu, without a given pick. -/
inductive Until (p : Compiled) (target : String) (pick : Required.Pick) :
    Cursor → List Cursor → Store → Prop where
  | hit {c ks s line k n} (fetch : p.program.fetch c = some ⟨line,.menu k n⟩)
      (endAt : site p c line = target) : Until p target pick c ks s
  | auto {c ks s d rest v} (run : transition p.program (state c ks s) .advance =
      some (state d rest v)) (tail : Until p target pick d rest v) : Until p target pick c ks s
  | answer {c ks s line k n j} (fetch : p.program.fetch c = some ⟨line,.menu k n⟩)
      (prior : site p c line ≠ target) (valid : j < n) (other : (site p c line,j) ≠ pick)
      (tail : Until p target pick (next c) ks (s.write k j)) : Until p target pick c ks s

theorem first_entrance {p rows post c ks i s target pick}
    (m : Matches p rows post (c,ks,i) s) (path : Until p target pick c ks s) :
    Required.Avoids (truncate rows target) target pick i := by
  induction path generalizing i with
  | hit fetch hit =>
    cases m with
    | exit f => simp [fetch] at f
    | advance step => rw [state,transition_some fetch] at step; contradiction
    | menu f b name =>
      simp [fetch] at f
      have eq := name.trans (f.1.symm ▸ hit)
      exact .done (by simpa [truncate] using b) (by simp [truncate,eq]) (by simp [truncate,eq])
  | auto run _ ih =>
    cases m with
    | menu f => rw [state,transition_some f] at run; contradiction
    | exit f =>
      rw [state,transition_some f,execute_exit] at run
      split at run <;> cases run
    | advance move _ later =>
      rw [run] at move
      simp [state] at move
      obtain ⟨rfl,rfl,rfl⟩ := move
      exact ih later
  | @answer c ks s line k n j fetch prior valid other _ ih =>
    cases m with
    | exit f => simp [fetch] at f
    | advance step => rw [state,transition_some fetch] at step; contradiction
    | menu f b name arity _ _ all =>
      simp [fetch] at f
      obtain ⟨rfl,rfl,rfl⟩ := f
      refine Required.Path.step (j := j) (by simpa [truncate] using b)
        (by simp [truncate,name,prior,arity,valid]) ?_ ?_
      · simpa [Required.permits,truncate,name,prior] using other
      · simpa [truncate,name,prior] using ih (all _ (arity.symm ▸ valid))

abbrev Pending := List Required.Pick

def consume (left : Pending) (a : Required.Pick) := left.filter (· != a)

def guarantees (g : Graph) (target : String) (must : Pending) (t : Monitor.Table Pending) :=
  Monitor.Table.closed g must consume t (fun _ _ _ => true) &&
  Required.allLt g.rows.size fun i h =>
    let r := g.rows[i]'h
    !r.children.isEmpty || r.site == target || !t[i]!.contains []

/-- Quantify over complete plays of the first-visit truncation. The
necessary picks can be taken in any order and at repeated menus. -/
theorem entrance_sufficient {g target must t goal path} {r : Root}
    (ok : guarantees g target must t = true) (root : r ∈ g.roots.toList)
    (run : follows g.rows goal r.row path = true)
    (all : path.foldl consume must = []) : goal = target := by
  obtain ⟨closed,leaves⟩ := Bool.and_eq_true_iff.mp ok
  have loop {i left} (atRow : Monitor.Table.AtRow g must consume i left) (legal : follows g.rows goal i path = true)
      (done : path.foldl consume left = []) : goal = target := by
    clear run all
    induction path generalizing i left with
    | nil =>
      cases f : g.rows[i]? <;> simp [follows,f] at legal
      obtain ⟨b,rfl⟩ := Array.getElem?_eq_some_iff.mp f
      have leaf := Required.allLt_true leaves i b (Nat.zero_le _)
      simp only [List.foldl_nil] at done
      subst left
      simpa [legal.1,legal.2,Monitor.Table.member closed atRow] using leaf
    | cons a xs ih =>
      obtain ⟨name,j⟩ := a
      rw [follows] at legal
      split at legal <;> try contradiction
      split at legal <;> try contradiction
      rename_i b v
      obtain ⟨eq,tail⟩ := Bool.and_eq_true_iff.mp legal
      rw [List.foldl_cons,← eq_of_beq eq] at done
      exact ih (.answer atRow b v) tail done
  exact loop (.enter root) run all

def counterexample (rows : Rows) (target : String) (must : Pending) (root : Nat)
    (goal : String) (path : Pending) :=
  goal != target && follows rows goal root path && (path.foldl consume must).isEmpty

theorem entrance_not_sufficient {rows target must root goal path}
    (bad : counterexample rows target must root goal path = true) :
    ¬ ∀ exit xs, follows rows exit root xs = true → xs.foldl consume must = [] → exit = target := by
  simp [counterexample] at bad
  exact fun guarantee => bad.1.1 (guarantee goal path bad.1.2 bad.2)

private def full (must : Pending) : Nat := (1 <<< must.length) - 1

/-- AND with this mask clears every occurrence of the chosen pick. -/
private def keep (a : Required.Pick) : Pending → Nat
  | [] => 0
  | p :: ps => 2 * keep a ps + (if p == a then 0 else 1)

private theorem keep_bit {a p : Required.Pick} {ps : Pending} {k : Nat}
    (atBit : ps[k]? = some p) : (keep a ps).testBit k = (p != a) := by
  induction ps generalizing k with
  | nil => simp at atBit
  | cons q qs ih =>
    cases k with
    | zero =>
      simp at atBit
      subst q
      by_cases h : p = a <;> simp [keep,h] <;> omega
    | succ k =>
      rw [keep,Nat.testBit_succ]
      split <;> rw [show (2 * keep a qs + _) / 2 = keep a qs by omega]
      all_goals exact ih (by simpa using atBit)

private def masks (rows : Rows) (must : Pending) :=
  rows.map fun r => (Array.range r.children.size).map fun j => keep (r.site,j) must

def maskClosed (g : Graph) (target : String) (start : Nat)
    (clear : Array (Array Nat)) (t : Monitor.Table Nat) :=
  (g.roots.toList.all fun r => t[r.row]!.contains start) &&
  Required.allLt g.rows.size fun i b =>
    let r := g.rows[i]'b
    (!r.children.isEmpty || r.site == target || !t[i]!.contains 0) &&
    Required.allLt r.children.size fun j v =>
      t[i]!.all fun m => t[r.children[j]'v]!.contains (m &&& clear[i]![j]!)

/-- Every set bit names a still pending pick. Thus an empty list forces
mask zero, even when the same pick occurs at several bit positions. -/
theorem entrance_sufficient_mask {g target must t goal path} {r : Root}
    (ok : maskClosed g target (full must) (masks g.rows must) t = true)
    (root : r ∈ g.roots.toList) (run : follows g.rows goal r.row path = true)
    (all : path.foldl consume must = []) : goal = target := by
  obtain ⟨roots,rows⟩ := Bool.and_eq_true_iff.mp ok
  have loop {i m left} (mem : m ∈ t[i]!) (legal : follows g.rows goal i path = true)
      (pending : ∀ k, Nat.testBit m k = true → ∃ p, must[k]? = some p ∧ p ∈ left)
      (done : path.foldl consume left = []) : goal = target := by
    clear run all
    induction path generalizing i m left with
    | nil =>
      cases f : g.rows[i]? <;> simp [follows,f] at legal
      obtain ⟨b,rfl⟩ := Array.getElem?_eq_some_iff.mp f
      have leaf := (Bool.and_eq_true_iff.mp (Required.allLt_true rows i b (Nat.zero_le _))).1
      have zero : m = 0 := by
        apply Nat.eq_of_testBit_eq
        intro k
        cases h : m.testBit k with
        | false => simp
        | true =>
          obtain ⟨_,_,hp⟩ := pending k h
          simp only [List.foldl_nil] at done
          simp [done] at hp
      subst m
      simpa [legal.1,legal.2,mem] using leaf
    | cons a xs ih =>
      obtain ⟨name,j⟩ := a
      rw [follows] at legal
      split at legal <;> try contradiction
      split at legal <;> try contradiction
      rename_i b v
      obtain ⟨eq,tail⟩ := Bool.and_eq_true_iff.mp legal
      rw [List.foldl_cons,← eq_of_beq eq] at done
      have edges := (Bool.and_eq_true_iff.mp (Required.allLt_true rows i b (Nat.zero_le _))).2
      have next := List.all_eq_true.mp (Required.allLt_true edges j v (Nat.zero_le _)) m mem
      simp [masks,getElem!_pos,b,v] at next
      refine ih next tail ?_ done
      intro k bit
      obtain ⟨prior,kept⟩ := Bool.and_eq_true_iff.mp (Nat.testBit_and .. ▸ bit)
      obtain ⟨p,hp,h⟩ := pending k prior
      rw [keep_bit hp] at kept
      exact ⟨p,hp,List.mem_filter.mpr ⟨h,kept⟩⟩
  refine loop (List.contains_iff_mem.mp (List.all_eq_true.mp roots _ root)) run ?_ all
  intro k bit
  simp [full,Nat.shiftLeft_eq] at bit
  exact ⟨must[k],by simp [bit],List.getElem_mem ..⟩

private structure Work (α : Type) where
  row : Nat
  mask : Nat
  trace : α

private def search {α : Type} (rows : Rows) (target : String) (root start : Nat)
    (clear : Array (Array Nat)) (initial : α) (extend : α → String → Nat → α) :
    Sum (Monitor.Table Nat) (String × α) := Id.run do
  let mut t : Monitor.Table Nat := Array.mkArray rows.size []
  let mut todo : List (Work α) := [⟨root,start,initial⟩]
  while !todo.isEmpty do
    let ⟨i,left,trace⟩::rest := todo | break
    todo := rest
    if t[i]!.contains left then continue
    t := t.modify i (left :: ·)
    let r := rows[i]!
    if left == 0 && r.children.isEmpty && r.site != target then return .inr (r.site,trace)
    let row := clear[i]!
    for h : j in [:r.children.size] do
      todo := ⟨r.children[j],left &&& row[j]!,extend trace r.site j⟩ :: todo
  return .inl t

/-- Replay the same DFS with a trace only after finding an avoiding leaf. -/
def sufficient (g : Graph) (target : String) (must : Pending) : Except String Bool := do
  let #[root] := g.roots | throw "Expected a single entrance root"
  let start := full must
  let clear := masks g.rows must
  match search g.rows target root.row start clear () (fun _ _ _ => ()) with
  | .inl t =>
    unless maskClosed g target start clear t do throw "Incomplete entrance closure"
    return true
  | .inr _ =>
    let .inr (goal,path) := search g.rows target root.row start clear ([] : Pending)
      (fun xs site j => (site,j)::xs) | throw "Missing avoiding play"
    unless counterexample g.rows target must root.row goal path.reverse do
      throw "Invalid avoiding play"
    return false

structure Entrance where
  root : Nat
  target : String
  must : Array Required.Pick
  bypasses : Array Required.Pick
  enough : Bool

instance : ToJson Entrance where
  toJson rule :=
    let atom := fun (a : Required.Pick) => Cause.picked a.1 a.2
    let needs := Cause.all (rule.must.toList.map atom)
    Json.mkObj [("strength",.str "entranceNecessary"),("entranceSufficient",toJson rule.enough),
      ("root",toJson rule.root),("target",toJson rule.target),("when",toJson (Cause.not needs)),
      ("bypasses",toJson (rule.bypasses.map atom))]

def choices (g : Graph) (menus : Array String) : Except String (Array Entrance) := do
  let baseBack := Required.parents g.rows
  let mut out := #[]
  for target in menus do
    let rows := truncate g.rows target
    -- Truncation removes only outgoing edges of target rows.
    let back := baseBack.map fun edges =>
      edges.filter fun (parent,_) => g.rows[parent]!.site != target
    let d ← Guidance.distances rows back fun i => rows[i]!.site == target
    let mut exactEntry : Option Entry := none
    for h : ri in [:g.roots.size] do
      let root := g.roots[ri].row
      if d[root]! ≤ 1 then continue
      let path ← Guidance.witness rows d root
      let some must := Required.certify rows back root target path
        | throw s!"Invalid entrance at {target}"
      if must.isEmpty then continue
      unless follows rows target root path.toList do
        throw s!"Invalid entrance at {target}"
      let mut blocks := #[]
      for (name,j) in must do
        let some r := rows.find? (·.site == name) | throw "Missing pick"
        for k in [:r.children.size] do
          if k != j && bypass rows d (name,k) then blocks := blocks.push (name,k)
      let enough ← sufficient {g with rows, roots := #[g.roots[ri]]} target must.toList
      unless enough do
        if exactEntry.isNone then
          let e ← Entry.derive rows back target
          unless e.valid g.rows target do throw s!"Invalid complete-play predicate for {target}"
          exactEntry := some e
        unless exactEntry.any (·.accepts root path.toList) do throw s!"Missing entrance at {target}"
      out := out.push ⟨ri,target,must,blocks,enough⟩
  return out

/-- Overapproximate every automatic successor, including all possible callers.
A blocked test outcome is the one observation required to enter the cut. -/
def edges (returns : List Cursor) (block : Option (Cursor × Bool)) (c : Cursor) :
    Op Cursor → List Cursor
  | .menu .. | .set .. => [next c]
  | .call t => [t]
  | .jump t => [t]
  | .test _ t =>
    (if block == some (c,true) then [] else [next c]) ++
    (if block == some (c,false) then [] else [t])
  | .ret => returns
  | _ => []

def avoided (block : Option (Cursor × Bool)) (c : Cursor) (s : Store) : Op Cursor → Bool
  | .test e _ => block != some (c,e.eval s != 0)
  | _ => true

/-- Interpret an edge cut directly on a VM instruction, with no corpus assumption. -/
theorem step {c : Cursor} {ks : List Cursor} {s : Store} {op a t d block} {returns : List Cursor}
    (stack : ∀ k ∈ ks, k ∈ returns) (skip : avoided block c s op = true)
    (move : execute (state c ks s) (next c) op a = some t)
    (pos : t.cursor = some d) : d ∈ edges returns block c op := by
  cases op <;> cases a <;> try contradiction
  case test.advance e dst =>
    simp only [execute,state,pure] at move
    cases h : (e.eval s != 0) <;> rw [h] at move <;> cases move <;> cases pos <;>
      simp only [avoided,h,bne_iff_ne] at skip <;> simp [edges,skip]
  case ret.advance =>
    cases ks with
    | nil => contradiction
    | cons k rest =>
      cases move
      cases pos
      exact stack d (List.mem_cons_self _ _)
  case returnmenu.advance =>
    rw [execute_exit] at move
    split at move <;> cases move
    contradiction
  case menu.choose =>
    rw [execute_menu] at move
    split at move <;> cases move
    cases pos
    exact List.mem_singleton_self _
  all_goals cases move; cases pos; exact List.mem_singleton_self _

abbrev Region := Std.HashSet Cursor

def closed (p : Program) (ret : List Cursor) (block : Option (Cursor × Bool))
    (region : Region) : Bool :=
  Required.allLt p.size fun i hi =>
    Required.allLt p[i].size fun j hj =>
      let c := Cursor.mk i j
      let op := p[i][j].op
      (match op with | .call _ => ret.contains (next c) | _ => true) &&
      (region.contains c || (edges ret block c op).all fun d => !region.contains d)

private theorem stack_step {c : Cursor} {ks : List Cursor} {s : Store} {op a t} {ret : List Cursor}
    (stack : ∀ k ∈ ks, k ∈ ret)
    (call : (match op with | Op.call _ => ret.contains (next c) | _ => true) = true)
    (move : execute (state c ks s) (next c) op a = some t) :
    ∀ k ∈ t.stack, k ∈ ret := by
  cases op <;> cases a <;> try contradiction
  case test.advance =>
    simp only [execute,state,pure] at move
    split at move <;> cases move <;> exact stack
  case call.advance =>
    cases move
    intros k mem
    rcases List.mem_cons.mp mem with rfl | h
    · simpa using call
    · exact stack k h
  case ret.advance =>
    cases ks with
    | nil => contradiction
    | cons k rest =>
      cases move
      exact fun j h => stack j (List.mem_cons_of_mem _ h)
  case returnmenu.advance => rw [execute_exit] at move; split at move <;> cases move; exact stack
  case menu.choose => rw [execute_menu] at move; split at move <;> cases move; exact stack
  all_goals cases move; exact stack

inductive Walk (p : Program) (block : Option (Cursor × Bool)) :
    Cursor → List Cursor → Store → Cursor → Prop where
  | here {c ks s} : Walk p block c ks s c
  | more {c ks s d rest v a t ins} (fetch : p.fetch c = some ins)
      (skip : avoided block c s ins.op = true)
      (move : execute (state c ks s) (next c) ins.op a = some (state d rest v))
      (tail : Walk p block d rest v t) : Walk p block c ks s t

theorem entrance {p ret block region c ks s t}
    (ok : closed p ret block region = true)
    (target : t ∈ region) (path : Walk p block c ks s t)
    (stack : ∀ k ∈ ks, k ∈ ret) : c ∈ region := by
  induction path with
  | here => exact target
  | @more c ks regs d rest v a t ins f skip move tail ih =>
    have edge := step (d := d) stack skip move rfl
    cases s : p[c.scene]? <;> simp [Program.fetch,s] at f
    obtain ⟨hi,eq⟩ := Array.getElem?_eq_some_iff.mp s
    subst_vars
    obtain ⟨hj,eq⟩ := Array.getElem?_eq_some_iff.mp f
    subst ins
    have h := Required.allLt_true (Required.allLt_true ok _ hi (Nat.zero_le _)) _ hj (Nat.zero_le _)
    have frames := stack_step stack (Bool.and_eq_true_iff.mp h).1 move
    rcases Bool.or_eq_true_iff.mp (Bool.and_eq_true_iff.mp h).2 with inside | outside
    · exact inside
    have bad := List.all_eq_true.mp outside d edge
    simp only [Bool.not_eq_true'] at bad
    have yes : region.contains d = true := ih target frames
    rw [yes] at bad
    contradiction

private abbrev Back := Std.HashMap Cursor (List Cursor)

private def ancestors (back : Back) (t : Cursor) (stop : Option Cursor) : Region := Id.run do
  let mut todo := [t]
  let mut region : Region := {}
  while !todo.isEmpty do
    let c :: rest := todo | break
    todo := rest
    if region.contains c then continue
    region := region.insert c
    for d in back.getD c [] do
      if some d != stop then todo := d :: todo
  return region

def destination (p : Compiled) (c : Cursor) : Nat → Option (Cursor × String)
  | 0 => none
  | n+1 => do
    let ins ← p.program.fetch c
    match ins.op with
    | .jump d => destination p d n
    | .set .. => destination p (next c) n
    | .test .. | .menu .. => return (c,site p c ins.line)
    | _ => none

/-- A concrete bypass must finish the VM run without visiting the target.
Stuck or prematurely truncated action lists are not witnesses. -/
def exitsWithout (p : Program) (target : Cursor) (s : State) : List Action → Bool
  | [] => s.cursor.isNone
  | a :: rest => s.cursor != some target &&
      (transition p s a).any fun t => exitsWithout p target t rest

theorem destination_reachable {p c fuel target name}
    (ok : destination p c fuel = some (target,name)) (ks : List Cursor) (s : Store) :
    ∃ s', Reachable p.program (state c ks s) (state target ks s') := by
  suffices ∀ start, Reachable p.program start (state c ks s) →
      ∃ s', Reachable p.program start (state target ks s') from this _ .refl
  induction fuel generalizing c s with
  | zero => simp [destination] at ok
  | succ n ih =>
    intro start path
    cases f : p.program.fetch c <;> simp [destination,f] at ok
    rename_i ins
    obtain ⟨line,op⟩ := ins
    cases op <;> simp only [Option.some.injEq,Prod.mk.injEq,reduceCtorEq] at ok
    case set r e =>
      exact ih ok (s.write r (e.eval s)) start
        (.step (a := .advance) path (by rw [state,transition_some f]; rfl))
    case jump =>
      exact ih ok s start (.step (a := .advance) path (by rw [state,transition_some f]; rfl))
    all_goals exact ⟨s,ok.1 ▸ path⟩

private theorem forced {p c fuel target name}
    (ok : destination p c fuel = some (target,name))
    (ks : List Cursor) (s : Store) (actions : List Action) :
    exitsWithout p.program target (state c ks s) actions = false := by
  induction fuel generalizing c s actions with
  | zero => simp [destination] at ok
  | succ n ih =>
    cases f : p.program.fetch c <;> simp [destination,f] at ok
    rename_i ins
    obtain ⟨line,op⟩ := ins
    cases op <;> simp only [Option.some.injEq,Prod.mk.injEq,reduceCtorEq] at ok
    all_goals cases actions with
    | nil => rfl
    | cons a rest =>
      first
      | rw [ok.1]; simp [exitsWithout,state]
      | rw [exitsWithout,state,transition_some f]
        cases a
        · exact Bool.and_eq_false_iff.mpr (.inr (ih ok _ _))
        · exact Bool.and_false _

/-- After the observed test the only intervening instructions are total
assignments and jumps. No complete sequence of VM actions can bypass it. -/
theorem gate_sufficient {p : Compiled} {c line e dst pass fuel target name ks s}
    (fetch : p.program.fetch c = some ⟨line,.test e dst⟩)
    (observedArm : (e.eval s != 0) = pass)
    (ok : destination p (if pass then next c else dst) fuel = some (target,name))
    (actions : List Action) :
    exitsWithout p.program target (state c ks s) actions = false := by
  cases actions with
  | nil => rfl
  | cons a rest =>
    cases a with
    | choose => rw [exitsWithout,state,transition_some fetch]; exact Bool.and_false _
    | advance =>
      have step : transition p.program (state c ks s) .advance =
          some (state (if pass then next c else dst) ks s) := by
        rw [state,transition_some fetch]
        simp only [execute,observedArm]
        cases pass <;> rfl
      simp [exitsWithout,step,forced ok ks s rest]

/-- A gate arm must dominate the destination and the opposite arm must
disconnect it. Overapproximating returns can only remove candidates. -/
def gates (p : Compiled) (g : Graph) (rows : Array Row) (missing : Array String)
    (selection : Nat) (stages : Array Condition.ScopedStage) (picks : Array Entrance) : Except String (Array Json) := do
  let pcs := rows.map fun r => address rows p.scenes r.loc
  let ret := pcs.toList.filterMap fun c => do
    let ⟨_,.call _⟩ ← p.program.fetch c | none
    return next c
  let mut back : Back := {}
  for c in pcs do
    let some ins := p.program.fetch c | throw "Bad instruction"
    for d in edges ret none c ins.op do back := back.insert d (c :: back.getD d [])
  let mut out := #[]
  for c in pcs do
    let some ⟨line,.test (.bin _ (.read k) _) dst⟩ := p.program.fetch c | continue
    let id := site p c line
    if k == selection || missing.contains (arm id true) || missing.contains (arm id false) then continue
    for pass in [true,false] do
      let (yes,no) := if pass then (next c,dst) else (dst,next c)
      let some (target,name) := destination p yes rows.size | continue
      let full := ancestors back target none
      if full.contains no then continue
      let cut := ancestors back target (some c)
      if g.roots.any (fun r => cut.contains ⟨r.entry,0⟩) then continue
      unless cut.contains target && full.contains target &&
          closed p.program ret (some (c,pass)) cut && closed p.program ret none full do
        throw s!"Invalid cut at {name}"
      let needs := Cause.any [.observed id pass]
      let some (_,stage) := stages.find? (·.2.site == id) | throw "Missing gate basis"
      -- Compare only within an episode. A recorded bypass excludes that
      -- answer even when the physical menu can be visited more than once.
      let mut overlap := #[]
      if stage.basis.getObjValD "kind" == .str "picked" then
        let some pick := stage.pick | throw "Missing gate choice"
        for rule in picks do
          if rule.target != name then continue
          let list := if pass == stage.yesPass then rule.must else rule.bypasses
          if list.contains pick then overlap := overlap.push (toJson rule.root)
      out := out.push <| Json.mkObj [("strength",.str "entranceNecessary"),
        ("overlapRoots",.arr overlap),("target",toJson name),("when",toJson (Cause.not needs)),
        ("bypasses",toJson [Cause.observed id (!pass)])]
  return out

end KeyGuides.SkipCauses
