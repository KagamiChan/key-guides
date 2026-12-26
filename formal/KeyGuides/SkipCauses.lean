import KeyGuides.Guidance

namespace KeyGuides.SkipCauses
open Lean Reduction

inductive Cause where
  | picked (site : String) (index : Nat)
  | observed (site : String) (pass : Bool)
  | not (child : Cause)
  | any (children : List Cause)
  | all (children : List Cause)
  deriving ToJson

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
    | advance step => simp [transition,state,fetch,execute] at step
    | menu f b name =>
      simp [fetch] at f
      have eq := name.trans (f.1.symm ▸ hit)
      exact .done (by simpa [truncate] using b) (by simp [truncate,eq]) (by simp [truncate,eq])
  | auto run _ ih =>
    cases m with
    | exit f | menu f => simp [transition,state,f,execute,guard] at run <;> split at run <;> simp at run
    | advance move _ later =>
      rw [run] at move
      simp [state] at move
      obtain ⟨rfl,rfl,rfl⟩ := move
      exact ih later
  | @answer c ks s line k n j fetch prior valid other _ ih =>
    cases m with
    | exit f => simp [fetch] at f
    | advance step => simp [transition,state,fetch,execute] at step
    | menu f b name arity _ _ all =>
      simp [fetch] at f
      obtain ⟨rfl,rfl,rfl⟩ := f
      refine Required.Path.step (j := j) (by simpa [truncate] using b)
        (by simp [truncate,name,prior,arity,valid]) ?_ ?_
      · simpa [Required.permits,truncate,name,prior] using other
      · simpa [truncate,name,prior] using ih (all _ (arity.symm ▸ valid))

def choices (g : Graph) (menus : Array String) : Except String (Array Json) := do
  let mut out := #[]
  for target in menus do
    let rows := truncate g.rows target
    let back := Required.parents rows
    let d ← Guidance.distances rows back fun i => rows[i]!.site == target
    for h : ri in [:g.roots.size] do
      let root := g.roots[ri].row
      if d[root]! ≤ 1 then continue
      let path ← Guidance.witness rows d root
      let must := Required.required rows back root target path
      if must.isEmpty then continue
      unless follows rows target root path.toList && Required.batch rows back root target path must do
        throw s!"Invalid entrance at {target}"
      let mut blocks := #[]
      for (name,j) in must do
        let some r := rows.find? (·.site == name) | throw "Missing pick"
        for k in [:r.children.size] do
          if k != j && bypass rows d (name,k) then blocks := blocks.push (Cause.picked name k)
      let needs := Cause.all (must.toList.map fun (id,j) => .picked id j)
      out := out.push <| Json.mkObj [("root",toJson ri),("target",toJson target),
        ("when",toJson (Cause.not needs)),("bypasses",toJson blocks)]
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
  cases op <;> cases a <;> simp [execute,state,guard] at move
  all_goals try (cases move; cases pos; simp [edges])
  all_goals try (split at move <;> simp at move <;> subst t <;> simp [edges] at pos ⊢)
  all_goals simp_all [edges,avoided,beq_iff_eq,bne_iff_ne]
  all_goals split at move <;> try simp_all [bne_iff_ne]
  all_goals try contradiction
  all_goals subst t <;> simp_all [bne,beq_iff_eq]
  left
  rename_i e dst ne
  simpa [show (e.eval s == 0) = false from beq_eq_false_iff_ne.mpr ne] using skip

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
  cases op <;> cases a <;> simp [execute,state,guard] at move
  all_goals try (split at move <;> try simp at move)
  all_goals try contradiction
  all_goals subst t <;> simp_all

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

private def destination (p : Compiled) (c : Cursor) : Nat → Option (Cursor × String)
  | 0 => none
  | n+1 => do
    let ins ← p.program.fetch c
    match ins.op with
    | .jump d => destination p d n
    | .set .. => destination p (next c) n
    | .test .. | .menu .. => return (c,site p c ins.line)
    | _ => none

/-- A gate arm must dominate the destination and the opposite arm must
disconnect it. Overapproximating returns can only remove candidates. -/
def gates (p : Compiled) (g : Graph) (rows : Array Row) (missing : Array String)
    (selection : Nat) : Except String (Array Json) := do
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
      out := out.push <| Json.mkObj [("target",toJson name),("when",toJson (Cause.not needs)),
        ("bypasses",toJson [Cause.observed id (!pass)])]
  return out

end KeyGuides.SkipCauses
