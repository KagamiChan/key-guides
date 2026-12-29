import KeyGuides.Eligibility
import KeyGuides.TaskOutcomes
import KeyGuides.Reset
import KeyGuides.KanonClosure

namespace KeyGuides.JointCollections
open Reduction Unlock.MultiRun DirectCollections Eligibility

/-- One digit per zero-based answer. Root numbers include the title history. -/
structure Tape where
  root : Nat
  answers : String
  deriving DecidableEq

def tapes (air : Bool) : List Tape :=
  if air then [
    ⟨0,"00021000011101011010011010000010110110001001101012011111100110001000000102001021"⟩,
    ⟨0,"0002100001110101101001101000001011011000100110101201111110011011001001001"⟩,
    ⟨0,"00021000011101011010011010000010110110001001101012011111100110110010001110"⟩,
    ⟨0,"0002100001110101101001111100101011110000111"⟩,
    ⟨0,"000210000111010110100111010001101010000011111110100"⟩,
    ⟨1,""⟩, ⟨4,"0010011101011110"⟩, ⟨2,""⟩]
  else [
    ⟨0,"0101010010100101101001001001101011010011110111101010000010001011010100000011110101001111"⟩,
    ⟨2,"1001111011101001100111111001001101100011101011101110000100100100001"⟩,
    ⟨3,"1100001001001111101011000100100100100101010000100100010010111101110001101"⟩,
    ⟨3,"1100010010000100000101100001010000100010001110000000000110000000000101100"⟩,
    ⟨3,"110000100100111110110010100100001010101101011001110101000100101"⟩,
    ⟨3,"110000100100111110110010100001100111100100110011111111110110000001100000"⟩]

structure Exit where
  pc : Cursor
  line : Nat
  regs : Store

/-- Raw return addresses retain the skipped interval. Both machines must take
the same action, including the last fetch before returning to the title. -/
inductive Trace (rows : Array Row) (p : Compiled) (e : Exit) :
    Machine Loc → Cursor → List Cursor → Store → List Required.Pick → Spans → Prop where
  | done {l r s}
      (fetch : SourceSim.fetch rows l = some r) (op : r.op = .returnmenu)
      (line : r.loc.pc = e.line) (regs : s = e.regs)
      (last : p.program.fetch e.pc = some ⟨e.line,.returnmenu⟩) :
      Trace rows p e ⟨some l,[],s⟩ e.pc [] s [] [(l,e.line)]
  | step {l stack s r a raw c ks d rest t picks spans}
      (fetch : SourceSim.fetch rows l = some r)
      (move : execute ⟨some l,stack,s⟩ r.fall r.op a = some raw)
      (line : ∃ op, p.program.fetch c = some ⟨r.loc.pc,op⟩)
      (vm : transition p.program (state c ks s) a = some (state d rest t))
      (tail : Trace rows p e raw d rest t picks spans) :
      Trace rows p e ⟨some l,stack,s⟩ c ks s
        (match a with
         | .advance => picks
         | .choose j => (site p c r.loc.pc,j)::picks) ((l,r.loc.pc)::spans)

variable {rows : Array Row} {p : Compiled} {e : Exit}

theorem Trace.sound {raw c ks s picks spans start}
    (h : Trace rows p e raw c ks s picks spans)
    (beginning : Reachable p.program start (state c ks s)) :
    Plays p (site p e.pc e.line) c ks s picks ∧
    Reachable p.program start (state e.pc [] e.regs) ∧
    p.program.fetch e.pc = some ⟨e.line,.returnmenu⟩ := by
  induction h with
  | done _ _ _ eq last => subst_vars; exact ⟨.done last rfl,beginning,last⟩
  | @step l stack s r a raw c ks d rest t picks spans fetch move line vm tail ih =>
    obtain ⟨play,reach,last⟩ := ih (.step beginning vm)
    refine ⟨?_,reach,last⟩
    cases a with
    | advance => exact .advance vm play
    | choose j =>
      obtain ⟨op,f⟩ := line
      cases op <;> simp [transition,state,f,execute,guard] at vm
      rename_i k n
      by_cases valid : j < n <;> simp [valid, failure] at vm
      obtain ⟨rfl,rfl,rfl⟩ := vm
      exact .choose f (by assumption) play

structure Result (rows : Array Row) (p : Compiled) (raw : Machine Loc)
    (c : Cursor) (ks : List Cursor) (s : Store) where
  exit : Exit
  picks : List Required.Pick
  spans : Spans
  trace : Trace rows p exit raw c ks s picks spans

def replay (idx : Replay.Index rows) (p : Compiled) (l : Loc) (stack : List Loc)
    (c : Cursor) (ks : List Cursor) (s : Store) (answers : List Char) :
    Nat → Except String (Result rows p ⟨some l,stack,s⟩ c ks s)
  | 0 => .error "Collection replay exhausted"
  | fuel+1 => do
    let some f := idx[l]? | throw "Missing collection fetch"
    if pos : l = f.start then
      have fetch : SourceSim.fetch rows l = some f.row := pos.symm ▸ f.correct
      match last : p.program.fetch c with
      | none => throw "Missing compiled fetch"
      | some ⟨line,op⟩ =>
        if eq : f.row.loc.pc = line then
          match op with
          | .returnmenu =>
            unless answers.isEmpty do throw "Unused answers"
            if done : stack = [] ∧ ks = [] ∧ f.row.op = .returnmenu then
              return ⟨⟨c,line,s⟩,[],[(l,line)],by
                rw [done.1,done.2.1]
                exact .done fetch done.2.2 eq rfl last⟩
            else throw "Invalid title return"
          | other =>
            let (a,remaining) ← match other with
              | .menu .. => do
                let j::js := answers | throw "Missing answer"
                unless j.isDigit do throw "Invalid answer"
                pure (Action.choose (j.toNat - '0'.toNat),js)
              | _ => pure (Action.advance,answers)
            match move : execute ⟨some l,stack,s⟩ f.row.fall f.row.op a with
            | some ⟨some u,us,t⟩ =>
              match vm : transition p.program (state c ks s) a with
              | some ⟨some d,rest,v⟩ =>
                if regs : v = t then
                  let out ← replay idx p u us d rest t remaining fuel
                  have h := Trace.step fetch move (c := c) (ks := ks)
                    ⟨other,by rw [eq]; exact last⟩ (d := d) (rest := rest)
                    (by rw [vm,regs]; rfl) out.trace
                  return ⟨out.exit,_,_,h⟩
                else throw "Collection register mismatch"
              | _ => throw "Rejected compiled action"
            | _ => throw "Rejected raw action"
        else throw "Collection cursor mismatch"
    else throw "Wrong raw fetch"

/-- Clear suppression, identity aliases, idle direct audio, and three ready
timer releases with no cancellation. Only the two bitmap projections survive. -/
def blank : DirectCollections.State := ⟨fun _ => false,fun _ => false,{},fun _ => false,0⟩

structure Input where
  air : Bool
  data : Data
  calls : List Gallery.TaskCall
  report : Report

def direct (x : Input) (c : Gallery.Command) :=
  if Gallery.image c then
    display x.air c {type2 := lookup x.data, limit := x.data.cg.length} blank
  else play c {limit := x.data.count} blank

def task (x : Input) (c : Gallery.TaskCall) :=
  TaskOutcomes.outcomes x.air c
    {ticks := List.replicate 3 {ready := true}, first := x.data.count, second := x.data.count}
    ⟨0,fun id => lookup x.data id.toNat,x.data.cg.length⟩ blank

def writes (x : Input) (spans : Spans) :=
  ((x.data.cmds.filter fun c => spans.any (Gallery.covers c)).map (direct x)) ++
  (Gallery.witnessedTasks x.calls spans).map (task x)

structure Bits where
  cg : Bitmap
  music : Bitmap

def Bits.get (b : Bits) (cg : Bool) := if cg then b.cg else b.music

def bit (cg : Bool) (s : DirectCollections.State) := if cg then s.cg else s.music

def collect (x : Input) (spans : Spans) (b : Bits) : Bits :=
  let hits := writes x spans
  ⟨fun i => b.cg i || hits.any (·.cg i),fun i => b.music i || hits.any (·.music i)⟩

def Hit (x : Input) (spans : Spans) (cg : Bool) (i : Nat) :=
  (∃ c ∈ x.data.cmds, (∃ span ∈ spans, Gallery.covers c span = true) ∧
    bit cg (direct x c) i = true) ∨
  (∃ c ∈ x.calls, (∃ span ∈ spans, c.covers span = true) ∧ bit cg (task x c) i = true)

theorem collect_exact (x spans b cg i) :
    (collect x spans b).get cg i = true ↔ b.get cg i = true ∨ Hit x spans cg i := by
  cases cg <;> simp [collect,Bits.get,bit,writes,Hit,List.any_eq_true,
    Gallery.witnessedTasks_iff,and_assoc]

def pages (x : Input) := cgRows x.report x.data.cg.length

theorem locked (ps : List Eligibility.Rows) (s : Store) (h : s.read 12079 = 0)
    (total : ActiveTotal true ps) :
    active true s 0 = 3 ∧ (ps.take (active true s 0)).flatten.length = 95 ∧
    ∀ bits, galleryTask true ps s 0 bits = false := by
  refine ⟨by simp [active,Unlock.airGalleryPages,h],?_,?_⟩
  · simpa [h] using total s 0
  · simp [galleryTask,active,Unlock.airGalleryPages,h]

/-- A closed title stays closed until the actual SUMMER entry. No later
episode may revert to three pages. -/
def Phase (rows : Array Row) (s t : Store) (scene : String) :=
  (s.read 12079 = 0 ∧ scene ≠ "seen700" ∧ t.read 12079 = 0) ∨
  (s.read 12079 = 0 ∧ scene = "seen700" ∧
    SourceSim.fetch rows ⟨"seen700",0⟩ = some Reset.summerWrite ∧
    s.read 12073 = 1 ∧ s.read 12074 = 1 ∧ s.read 12075 = 1 ∧ t.read 12079 = 1) ∨
  (s.read 12079 = 1 ∧ t.read 12079 = 1)

instance (rows s t scene) : Decidable (Phase rows s t scene) := by
  unfold Phase
  infer_instance

structure Leg (rows : Array Row) (p : Compiled) (g : Graph) (x : Input)
    (s : Store) (e : Exit) (spans : Spans) where
  scene : String
  root : Nat
  start : Cursor
  picks : List Required.Pick
  entry : Admission.enter p g x.air 0 root ⟨none,[],s⟩ (state start [] (reset x.air s)) = true
  origin : Persistence.Point.mk start [] [] ∈ Persistence.initialPoints g
  name : p.scenes[start.scene]? = some scene
  first : start.pc = 0
  trace : Trace rows p e ⟨some ⟨scene,0⟩,[],reset x.air s⟩ start [] (reset x.air s) picks spans
  record : records x.air s e.regs ⟨site p e.pc e.line,picks.contains Air.heardPick⟩ = true
  rule : ∀ k ∈ clearSlots x.air, ∀ old ∈ [0,1],
    clearRule x.air ⟨site p e.pc e.line,picks.contains Air.heardPick⟩ k old = true
  phase : x.air = true → Phase rows s e.regs scene

variable {g : Graph} {x : Input} {s : Store} {spans : Spans}

def Leg.episode (l : Leg rows p g x s e spans) : Episode :=
  ⟨site p e.pc e.line,l.picks.contains Air.heardPick⟩

def Leg.tape (l : Leg rows p g x s e spans) : Tape :=
  ⟨l.root,String.mk (l.picks.map fun pick => Char.ofNat ('0'.toNat + pick.2))⟩

theorem Leg.sound (l : Leg rows p g x s e spans) {xs}
    (prev : Admitted p g x.air xs {live := s}) :
    Plays p l.episode.exit l.start [] (reset x.air s) l.picks ∧
    Admitted p g x.air (xs ++ [.finish l.episode]) {live := e.regs} := by
  obtain ⟨play,run,last⟩ := l.trace.sound .refl
  have h := l.entry
  rw [Admission.correspondence] at h
  exact ⟨play,.finish prev ⟨l.root,(Bool.and_eq_true_iff.mp h).2⟩ l.origin run last l.record l.rule⟩

abbrev Log := List (Persistence.Action Episode)

/-- An uninterrupted sequence. The sole non-story action is optional playback
at the fresh Kanon title. No scenario restore or synthetic bitmap is admitted. -/
inductive Journey (rows : Array Row) (p : Compiled) (g : Graph) (x : Input) :
    Bool → List Tape → Log → Store → Bits → Prop where
  | fresh : Journey rows p g x false [] [] {} ⟨blank.cg,blank.music⟩
  | title (kanon : x.air = false)
      (set : (DirectCollections.title x.data.count blank).music 11 = true)
      (exactWrite : MusicSpec blank (DirectCollections.title x.data.count blank)
        (fun i => i = 11 ∧ 11 < x.data.count)) :
      Journey rows p g x true [] [] {} ⟨blank.cg,(DirectCollections.title x.data.count blank).music⟩
  | finish {played plan xs s b e spans} (prev : Journey rows p g x played plan xs s b)
      (l : Leg rows p g x s e spans) (play : Plays p l.episode.exit l.start [] (reset x.air s) l.picks)
      (gain : ∀ cg i, (collect x spans b).get cg i = true ↔
        b.get cg i = true ∨ Hit x spans cg i) :
      Journey rows p g x played (plan ++ [l.tape]) (xs ++ [.finish l.episode]) e.regs (collect x spans b)

variable {played : Bool} {plan : List Tape} {xs : Log} {b : Bits}

theorem Journey.sound (h : Journey rows p g x played plan xs s b) :
    Admitted p g x.air xs {live := s} := by
  induction h with
  | fresh | title => exact .fresh
  | finish _ l _ _ ih => exact (l.sound ih).2

theorem Journey.title_kept (h : Journey rows p g x played plan xs s b) (title : played = true) :
    x.air = false ∧ b.music 11 = true := by
  induction h with
  | fresh => contradiction
  | title game set _ => exact ⟨game,set⟩
  | finish _ _ _ gain ih =>
    exact ⟨(ih title).1,(gain false 11).mpr (.inl (ih title).2)⟩

theorem Journey.kanon (h : Journey rows p g x played plan xs s b) (game : x.air = false)
    (ok : Kanon.Closure.Certified p g) :
    Kanon.Closure.Consistent s (({} : Persistence.Journal Episode).run xs).live := by
  have a := h.sound
  rw [game] at a
  exact (Kanon.Closure.sound ok a).1

/-- The transition belongs to a prefix of this very log. -/
def Summer (rows : Array Row) (p : Compiled) (g : Graph) (x : Input) (xs : Log) :=
  ∃ played ts prior s b e spans, ∃ l : Leg rows p g x s e spans, ∃ suffix,
    xs = prior ++ [.finish l.episode] ++ suffix ∧ Journey rows p g x played ts prior s b ∧
    l.scene = "seen700" ∧ SourceSim.fetch rows ⟨"seen700",0⟩ = some Reset.summerWrite ∧
    s.read 12079 = 0 ∧ e.regs.read 12079 = 1 ∧
    active true s 0 = 3 ∧ ((pages x).take 3).flatten.length = 95 ∧
    (∀ bits, galleryTask true (pages x) s 0 bits = false) ∧
    active true e.regs 0 = 4 ∧ ((pages x).take 4).flatten.length = 123

theorem Journey.summer (h : Journey rows p g x played plan xs s b) (game : x.air = true)
    (total : ActiveTotal true (pages x)) (flag : s.read 12079 = 1) :
    Summer rows p g x xs := by
  induction h with
  | fresh | title => contradiction
  | @finish played plan xs s b e spans prev l _ _ ih =>
    rcases l.phase game with ⟨_,_,no⟩ | ⟨old,scene,fetch,_,_,_,new⟩ | ⟨old,_⟩
    · rw [no] at flag; contradiction
    · obtain ⟨a,n,off⟩ := locked _ _ old total
      rw [a] at n
      have four : active true e.regs 0 = 4 := by simp [active,Unlock.airGalleryPages,new]
      refine ⟨played,plan,xs,s,b,e,spans,l,[],by simp,prev,scene,fetch,old,new,a,n,off,four,?_⟩
      simpa [four,new] using total e.regs 0
    · obtain ⟨a,ts,ys,t,u,f,ss,k,z,rfl,rest⟩ := ih old
      exact ⟨a,ts,ys,t,u,f,ss,k,z ++ [.finish l.episode],by simp,rest⟩

structure Progress (rows : Array Row) (p : Compiled) (g : Graph) (x : Input) (played : Bool) where
  plan : List Tape
  log : Log
  store : Store
  bits : Bits
  journey : Journey rows p g x played plan log store bits

def step (idx : Replay.Index rows) (prev : Progress rows p g x played) (t : Tape) :
    Except String (Progress rows p g x played) := do
  let some r := g.roots[t.root]? | throw "Missing collection root"
  let c : Cursor := ⟨r.entry,0⟩
  let s := prev.store
  let init := reset x.air s
  if entry : Admission.enter p g x.air 0 t.root ⟨none,[],s⟩ (state c [] init) = true then
  if root : Persistence.Point.mk c [] [] ∈ Persistence.initialPoints g then
  if name : p.scenes[c.scene]? = some r.scene then
    let out ← replay idx p ⟨r.scene,0⟩ [] c [] init t.answers.toList 10000
    let e := out.exit
    let ep : Episode := ⟨site p e.pc e.line,out.picks.contains Air.heardPick⟩
    if record : records x.air s e.regs ep = true then
    if rule : ∀ k ∈ clearSlots x.air, ∀ old ∈ [0,1], clearRule x.air ep k old = true then
    if phase : x.air = true → Phase rows s e.regs r.scene then
      let l : Leg rows p g x s e out.spans :=
        ⟨r.scene,t.root,c,out.picks,entry,root,name,rfl,out.trace,record,rule,phase⟩
      return ⟨_,_,_,_,.finish prev.journey l (l.sound prev.journey.sound).1 (collect_exact _ _ _)⟩
    else throw "Invalid AIR gallery transition"
    else throw "Invalid clear rule"
    else throw "Invalid DREAM record"
  else throw "Wrong scene"
  else throw "Unknown entry"
  else throw "Locked collection root"

def Certified (rows : Array Row) (p : Compiled) (g : Graph) (x : Input) (o : UInt32)
    (played : Bool) (plan : List Tape) :=
  o = 0 ∧ ActiveTotal x.air (pages x) ∧
  (tracks x.report.rows 0 100000 x.data.count).length = (if x.air then 27 else 22) ∧
  ∃ xs s b, Journey rows p g x played plan xs s b ∧ Admitted p g x.air xs {live := s} ∧
    (played = true → x.air = false ∧ b.music 11 = true) ∧
    (x.air = false → Kanon.Closure.Certified p g →
      Kanon.Closure.Consistent s (({} : Persistence.Journal Episode).run xs).live) ∧
    (x.air = true → s.read 12079 = 1 ∧ Summer rows p g x xs) ∧
    (∀ i ∈ bitsOf x.data, b.cg i = true) ∧
    (∀ i ∈ directory x.air, b.music i = true) ∧
    Gallery.request (if x.air then .airGallery else .kanonGallery) (if x.air then 13 else 12)
      (active x.air s o) (bitsOf x.data) b.cg = true ∧
    Gallery.request (if x.air then .airMusic else .kanonMusic) (if x.air then 14 else 13)
      0 (directory x.air) b.music = true ∧
    galleryTask x.air (pages x) s o b.cg = true ∧
    musicTask (tracks x.report.rows 0 100000 x.data.count) o b.music = true

def verify (idx : Replay.Index rows) (p : Compiled) (g : Graph) (x : Input)
    (o : UInt32) (playTitle : Bool) (plan : List Tape) :
    Except String (PLift (Certified rows p g x o playTitle plan)) := do
  if ordinary : o = 0 then
    let start : Progress rows p g x playTitle ←
      if h : playTitle = true then
        if game : x.air = false ∧ 11 < x.data.count then
          let hit := title_exact x.data.count blank
          pure ⟨_,_,_,_,by
            rw [h]
            exact .title game.1 ((hit.1.1 11).mpr (.inl ⟨rfl,game.2⟩)) hit⟩
        else throw "Unexpected AIR title playback"
      else pure ⟨_,_,_,_,by rw [Bool.eq_false_iff.mpr h]; exact .fresh⟩
    let endState ← plan.foldlM (step idx) start
    let s := endState.store
    let b := endState.bits
    let ps := pages x
    let music := tracks x.report.rows 0 100000 x.data.count
    if same : endState.plan = plan then
    if counts : ps.length = (if x.air then 4 else 5) ∧
        (x.air = true → (ps.take 3).flatten.length = 95) ∧
        ps.flatten.length = (if x.air then 123 else 141) ∧
        music.length = (if x.air then 27 else 22) then
    if flag : x.air = true → s.read 12079 = 1 then
    if cg : ∀ i ∈ bitsOf x.data, b.cg i = true then
    if bgm : ∀ i ∈ directory x.air, b.music i = true then
    if grid : Gallery.request (if x.air then .airGallery else .kanonGallery)
        (if x.air then 13 else 12) (active x.air s o) (bitsOf x.data) b.cg = true then
    if allMusic : Gallery.request (if x.air then .airMusic else .kanonMusic)
        (if x.air then 14 else 13) 0 (directory x.air) b.music = true then
    if gallery : galleryTask x.air ps s o b.cg = true then
    if audio : musicTask music o b.music = true then
      have total := active_total counts.1 counts.2.1 counts.2.2.1
      return ⟨ordinary,total,counts.2.2.2,_,s,b,same ▸ endState.journey,endState.journey.sound,
        endState.journey.title_kept,endState.journey.kanon,fun game =>
        ⟨flag game,endState.journey.summer game (game ▸ total) (flag game)⟩,
        cg,bgm,grid,allMusic,gallery,audio⟩
    else throw "Music task failed"
    else throw "Gallery task failed"
    else throw "Music directory incomplete"
    else throw "Gallery directory incomplete"
    else throw "Missing music bit"
    else throw "Missing gallery bit"
    else throw "SUMMER not completed"
    else throw "Invalid collection totals"
    else throw "Answers differ from replay"
  else throw "Nonordinary title"

end KeyGuides.JointCollections
