import KeyGuides.Persistence

namespace KeyGuides.Persistence
open Reduction

abbrev Writes := List (Slot × Int)

/-- Only literal writes. Copying the DREAM record has its own certificate. -/
def expectedWrites (air : Bool) (exit : String) : Writes :=
  let extra := match exit with
    | "seen241+415282" => [12085]
    | "seen501+483426" => [12087]
    | "seen610+295948" => [12086]
    | "seen501+354776" => [12081]
    | "seen607+261632" => [12082]
    | "seen703+119682" => [12079]
    | "seen800+115280" => [12083]
    | "seen420+355798" => [12089,12088]
    | _ => []
  (extra.map (·,(1:Int))) ++ (if exit == "seen420+355798" then [(12077,(1:Int)),(12077,(0:Int))] else []) ++
    ((clears air).filterMap fun (k,id) => if id == exit then some (k,(1:Int)) else none)

structure Point where
  pc : Cursor
  stack : List Cursor := []
  writes : Writes := []
  deriving DecidableEq, Hashable

def nextPoints (x : Point) (op : Op Cursor) : List Point :=
  let y := {x with pc := next x.pc}
  match op with
  | .test _ d => [y,{x with pc := d}]
  | .jump d => [{x with pc := d}]
  | .call d => [⟨d,y.pc::x.stack,x.writes⟩]
  | .ret => match x.stack with
    | d::ks => [⟨d,ks,x.writes⟩]
    | [] => []
  | .set k (.lit v) => [{y with writes := if 12000 ≤ k && k < 13000 then x.writes ++ [(k,v)] else x.writes}]
  | .set .. | .menu .. => [y]
  | .returnmenu | .stop => []

def initialPoints (g : Graph) : List Point := g.roots.toList.map fun r => ⟨⟨r.entry,0⟩,[],[]⟩

inductive At (p : Compiled) (g : Graph) : Point → Prop where
  | root {x} (h : x ∈ initialPoints g) : At p g x
  | step {x y ins} (prior : At p g x) (f : p.program.fetch x.pc = some ins)
      (move : y ∈ nextPoints x ins.op) : At p g y

/-- Both TEST successors are allowed, even unreachable ones. -/
theorem covers_step {p : Compiled} {g x ins s a d ks t}
    (h : At p g x) (f : p.program.fetch x.pc = some ins)
    (step : transition p.program (state x.pc x.stack s) a = some (state d ks t)) :
    ∃ w, At p g ⟨d,ks,w⟩ := by
  suffices ∃ w, Point.mk d ks w ∈ nextPoints x ins.op by
    obtain ⟨w,hw⟩ := this
    exact ⟨w,.step h f hw⟩
  obtain ⟨pc,stack,w⟩ := x
  obtain ⟨line,op⟩ := ins
  simp only [transition,state,f,Option.bind_eq_bind,Option.bind] at step
  cases op <;> cases a <;> simp [execute,guard] at step
  all_goals try split at step
  all_goals try cases stack
  all_goals simp_all [execute,guard,nextPoints,failure]
  all_goals split <;> simp_all

abbrev Table := Std.HashSet Point

def closed (p : Compiled) (g : Graph) (air : Bool) (table : Table) :=
  (initialPoints g).all table.contains && table.toList.all fun x =>
    match p.program.fetch x.pc with
    | none => false
    | some ins =>
      (nextPoints x ins.op).all table.contains &&
      (ins.op != .returnmenu || x.writes == expectedWrites air (site p x.pc ins.line))

theorem terminal_writes_iff {p g air table x line}
    (ok : closed p g air table = true) (path : At p g x)
    (exit : p.program.fetch x.pc = some ⟨line,.returnmenu⟩) (writes : Writes) :
    x.writes = writes ↔ expectedWrites air (site p x.pc line) = writes := by
  obtain ⟨starts,all⟩ := Bool.and_eq_true_iff.mp ok
  have rule {y : Point} (hy : table.contains y = true) :=
    List.all_eq_true.mp all y (by simpa using hy)
  have mem : table.contains x = true := by
    clear exit
    induction path with
    | root h => exact List.all_eq_true.mp starts _ h
    | step _ f move ih =>
      have h := rule ih
      rw [f] at h
      exact List.all_eq_true.mp (Bool.and_eq_true_iff.mp h).1 _ move
  have h := rule mem
  simp [exit] at h
  rw [h.2]

def inventory (p : Compiled) (g : Graph) (air : Bool) : Bool := Id.run do
  let mut table : Table := {}
  let mut pending := initialPoints g
  for _ in [:p.program.foldl (fun n xs => n + xs.size) 0 + 1] do
    if pending.isEmpty then break
    let mut work := []
    for x in pending do
      if table.contains x then continue
      table := table.insert x
      let some ins := p.program.fetch x.pc | return false
      work := nextPoints x ins.op ++ work
    pending := work
  return closed p g air table

inductive Silent (p : Program) : Cursor → Cursor → Prop where
  | refl {c} : Silent p c c
  | jump {c line d e} (f : p.fetch c = some ⟨line,.jump d⟩) (rest : Silent p d e) : Silent p c e

def joinPC (p : Program) (c : Cursor) : Nat → Option {d // Silent p c d}
  | 0 => none
  | n+1 => do
    match h : p.fetch c with
    | none => none
    | some ⟨_,.jump d⟩ =>
      let tail ← joinPC p d n
      return ⟨tail.val,.jump h tail.property⟩
    | _ => return ⟨c,.refl⟩

theorem system_input_noninterference {p c d fuel dest}
    (yes : (joinPC p c fuel).map Subtype.val = some dest)
    (no : (joinPC p d fuel).map Subtype.val = some dest)
    (ks : List Cursor) (s : Store) (pass : Bool) :
    Reachable p (state (if pass then c else d) ks s) (state dest ks s) := by
  have path : Silent p (if pass then c else d) dest := by
    cases pass <;> simp only [Bool.false_eq_true,if_false,if_true]
    · cases e : joinPC p d fuel with
      | none => simp [e] at no
      | some a => simp [e] at no; exact no ▸ a.property
    · cases e : joinPC p c fuel with
      | none => simp [e] at yes
      | some a => simp [e] at yes; exact yes ▸ a.property
  suffices ∀ origin, Reachable p origin (state (if pass then c else d) ks s) →
      Reachable p origin (state dest ks s) from this _ .refl
  clear yes no
  generalize (if pass then c else d) = start at *
  induction path with
  | refl => exact fun _ h => h
  | jump f _ ih =>
    intro origin h
    exact ih origin (.step (a := .advance) h (by simp [transition,state,f,execute]))

def systemTests (p : Compiled) (air : Bool) (events : Array Lean.Json) : Bool := Id.run do
  let mut count := 0
  for h : i in [:p.program.size] do
    for j in [:p.program[i].size] do
      let c := Cursor.mk i j
      let some ⟨line,.test (.bin _ (.read k) _) d⟩ := p.program.fetch c | continue
      if k < 24000 then continue
      unless (if air then k == 24003 else k == 24006 || k == 24007) do return false
      if events.any (fun e => (e.getObjValD "trigger").getObjValD "site" == .str (site p c line)) then return false
      let some dest := joinPC p.program (next c) 16 | return false
      unless (joinPC p.program d 16).map Subtype.val == some dest.val do return false
      count := count+1
  return count == (if air then 9 else 4)

end KeyGuides.Persistence
