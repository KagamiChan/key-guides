import KeyGuides.Effects

namespace KeyGuides.Callbacks
open Lean Persistence Reduction

/-- Direct RIP-relative stores and direct calls to the mode setter. -/
def stores (air : Bool) : List Nat :=
  if air then
    [0x232df,0x33ee4,0x8c028,0x9630b,0x1be8fd,0x1be963,0x1bebbd,0x1bef58,0x1bf150,
     0x1bf390,0x1d5063,0x1dc616,0x1dca5c,0x1dcc96,0x1dcf51,0x1dd4c8,0x1de119,0x1e156c,
     0x1e1599,0x1e1650,0x1fd165,0x1fdcd3,0x1fe399,0x1fe8ac,0x1ff138,0x20ad1f,0x212c94,
     0x2171cb,0x217b8c,0x21a3c8,0x2d33bb,0x31867e,0x36030e]
  else
    [0x22c4f,0x33744,0x89a78,0x93c1b,0x1af649,0x1b81cd,0x1b8233,0x1b848d,0x1b8828,
     0x1b8a20,0x1b8c60,0x1ce43d,0x1d5957,0x1d5d9c,0x1d5fc6,0x1d627f,0x1d67e8,0x1d7439,
     0x1daa1c,0x1daa49,0x1dab00,0x1f5b25,0x1f6693,0x1f6d59,0x1f726c,0x1f7b28,0x1f7c7b,
     0x203780,0x20b8c4,0x210554,0x210f0c,0x213694,0x2cdcf3,0x31178e,0x3564a8,0x356b87,
     0x357302,0x357396,0x35742a,0x357515,0x357e93,0x359adb,0x35a609,0x35afbe,0x35b683,
     0x35c7e5,0x35d144,0x35d7ff,0x35e3ab,0x35fb69]

def calls (air : Bool) : List Nat :=
  if air then
    [0x95ede,0x192730,0x192756,0x193253,0x1939ab,0x193a86,0x194137,0x195096,0x19772c,
     0x19774f,0x197816,0x1979b2,0x197a4f,0x197a7e,0x1bf1b9,0x1bf4d4,0x1bfc77,0x1d3e9c,
     0x1d4a39,0x1d836c,0x1d8a6c,0x1d8d8a,0x1d8eb4,0x1d9a15,0x1d9b5f,0x1d9bc7,0x1da367,
     0x1da499,0x1da626,0x1da862,0x1daa96,0x1dae18,0x1db2d6,0x1db2fe,0x1db345,0x200e01,
     0x219dd2,0x2d249c]
  else
    [0x9384f,0x18eae0,0x18eb06,0x18f630,0x18fd8a,0x18fe65,0x190505,0x1913b4,0x1939d9,
     0x1939fb,0x193ab9,0x193c46,0x193ce0,0x193d0e,0x1b8a89,0x1b8da4,0x1b94d7,0x1cd163,
     0x1cdda6,0x1d176c,0x1d1e6f,0x1d216c,0x1d2299,0x1d2d35,0x1d2e4e,0x1d2f8d,0x1d3530,
     0x1d374b,0x1d3871,0x1d3bbd,0x1d3df0,0x1d4171,0x1d462f,0x1d4657,0x1d469e,0x1f9804,
     0x21308a,0x2cd151,0x355b2b,0x35a156,0x35a85b,0x35bb81,0x35c954]

def operands134 (air : Bool) : List (String × Nat × Int) :=
  if air then
    [("seen163",12702,-1),("seen163",13096,-1),("seen170",1852,-1),("seen170",1968,-1),
     ("seen241",399468,-1),("seen420",128204,-1),("seen420",311822,-1),("seen420",336026,-1),
     ("seen420",349460,-1),("seen420",350422,-1),("seen420",355592,-1),("seen610",181412,-1),
     ("seen610",181600,-1),("seen610",181702,-1),("seen800",112228,-1)]
  else
    [("seen236",334500,-1),("seen236",334530,-3),("seen236",334736,-1),("seen236",345842,-1),
     ("seen236",345866,-1),("seen236",345904,-1),("seen236",345920,-1),("seen236",345972,-1),
     ("seen236",345988,-1),("seen248",235576,-1),("seen248",235620,-1),("seen248",235668,-1),
     ("seen288",278516,-1),("seen288",278532,-3),("seen288",278570,-1),("seen288",278616,-1),
     ("seen288",278662,-1),("seen288",278708,-1),("seen288",278754,-1),("seen288",376514,-1),
     ("seen288",376530,-3),("seen288",376568,-1),("seen288",385822,-1),("seen401",340350,-1),
     ("seen412",300232,-1),("seen412",300300,-1),("seen412",300346,-1),("seen424",100652,-1),
     ("seen424",100780,-1),("event269",464,-1),("event269",564,-1),("event424",446,-1)]


/-- Only the mode dword, current music ID and pending music ID are projected. -/
structure Native where
  mode : Nat := 0
  current : Nat := 0
  pending : Nat := 0

inductive Write where
  | direct (value : Nat)
  | setter (value : Nat) (blocked26013 : Bool)
  | message (reset : Bool)
  | operand134 (value : Int)
  | moji269
  | request (id : Nat)
  | activate
  | stop
  | initAudio

def step (s : Native) : Write → Native
  | .direct value => {s with mode := value}
  | .setter n blocked =>
    if s.mode == 0 && n != 0 && blocked then s else {s with mode := n}
  | .message reset => if reset then {s with mode := 0} else s
  | .operand134 n => if n == -1 then {s with mode := 0} else s
  | .moji269 => {s with mode := 0}
  | .request id => {s with pending := id}
  | .activate => {s with current := s.pending, pending := 0}
  | .stop => {s with current := 0}
  | .initAudio => {s with current := 0, pending := 0}

/-- Path conditions in 95240. The early input edge bypasses the mode test.
The last two alternatives distinguish 954CF from the reload at 954C8. -/
structure Gates where
  enabled : Bool := true
  edge : Bool := false
  allowed : Bool := true
  atCF : Bool := false
  reload : Bool := false
  busy : Bool := false
  reloadedBusy : Bool := false

def airValue (s : Native) (g : Gates) :=
  g.enabled && ((!g.busy && g.edge) || (g.allowed &&
    (if g.atCF || s.mode != 0 then !g.busy else g.reload && !g.reloadedBusy)))

def getter (k : Callback) (s : Native) (g : Gates) : Int := match k with
  | .air => truth (airValue s g)
  | .mode => s.mode
  | _ => truth (s.current == 100001)

def pass (k : Callback) (s : Native) (g : Gates) :=
  match k with
  | .air | .mode => getter k s g != 0
  | _ => getter k s g == 0

theorem exact_arms (s : Native) (g : Gates) :
    pass .air s g = airValue s g ∧
    pass .mode s g = (s.mode != 0) ∧
    pass .music160 s g = (s.current != 100001) ∧
    pass .music166 s g = (s.current != 100001) := by
  have mode : ((s.mode : Int) == 0) = (s.mode == 0) := by
    apply Bool.eq_iff_iff.mpr
    simp
    omega
  simp only [pass,getter,truth,bne,mode]
  cases h : airValue s g <;> by_cases a : s.current = 100001 <;> simp [a]

theorem reset_inventory :
    ((operands134 false).filter (·.2.2 == -1)).length = 29 ∧
    ∀ s : Native, ∀ w ∈ operands134 false,
      (step s (.operand134 w.2.2)).mode = if w.2.2 = -3 then s.mode else 0 := by
  refine ⟨by decide,?_⟩
  intro s w hw
  have h : (operands134 false).all (fun x => x.2.2 == -1 || x.2.2 == -3) = true := by decide
  have arg := List.all_eq_true.mp h w hw
  simp at arg
  rcases arg with a | a <;> simp [step,a]

theorem forced (s : Native) (g : Gates) (id : Nat) :
    pass .mode (step s (.message true)) g = false ∧
    pass .mode (step s (.operand134 (-1))) g = false ∧
    pass .mode (step s .moji269) g = false ∧
    pass .air s {g with enabled := false} = false ∧
    pass .air (step s (.setter 0 true)) {g with edge := false, atCF := false, reload := false} = false ∧
    pass .music160 (step s .stop) g = true ∧
    pass .music166 (step (step s (.request id)) .activate) g = (id != 100001) := by
  refine ⟨rfl,rfl,rfl,rfl,?_,rfl,(exact_arms _ g).2.2.2⟩
  simp [pass,getter,airValue,step,truth]

def tracks : Callback → List (Nat × Nat)
  | .music160 => [(63450,100001),(131132,100002)]
  | .music166 => [(219646,100001),(253660,100011)]
  | _ => []

/-- Local witnesses require the indicated external events. No assumption of
unconditional player access or eventual completion of an audio request. -/
inductive Trace : Callback → List Write → Gates → Prop where
  | input (edge : Bool) : Trace .air [.setter 0 false] {edge}
  | ui (reset : Bool) : Trace .mode [.direct 1,.message reset] {}
  | audio {k pc id} (request : (pc,id) ∈ tracks k) :
      Trace k [.initAudio,.request id,.activate] {}

def Attainable (k : Callback) (arm : Bool) :=
  ∃ ws g, Trace k ws g ∧ pass k (ws.foldl step {}) g = arm

theorem both (k : Callback) (arm : Bool) : Attainable k arm := by
  cases k with
  | air => exact ⟨_,_,.input arm,by cases arm <;> rfl⟩
  | mode => exact ⟨_,_,.ui (!arm),by cases arm <;> rfl⟩
  | music160 =>
    cases arm
    · exact ⟨_,_,.audio (pc := 63450) (id := 100001) (by decide),rfl⟩
    · exact ⟨_,_,.audio (pc := 131132) (id := 100002) (by decide),rfl⟩
  | music166 =>
    cases arm
    · exact ⟨_,_,.audio (pc := 219646) (id := 100001) (by decide),rfl⟩
    · exact ⟨_,_,.audio (pc := 253660) (id := 100011) (by decide),rfl⟩

/-- Substitute the sampled native value at the exact slot of the source TEST. -/
def Takes (r : Row) (x : CallbackSite) (s : Native) (g : Gates) (arm : Bool) :=
  ∃ e, r.op = .test e ⟨x.scene,x.target⟩ ∧
    ∀ regs : Store, (e.eval (regs.write x.slot (getter x.kind s g)) != 0) = arm

theorem vm_arm (x : CallbackSite) (s : Native) (g : Gates) :
    Takes x.row x s g (pass x.kind s g) := by
  obtain ⟨k,pc,prior,d⟩ := x
  cases k <;> refine ⟨_,rfl,?_⟩ <;> intro regs <;>
    simp [CallbackSite.slot,Expr.eval,Store.read_write,pass,truth] <;>
    split <;> simp_all

theorem compatible {p : Compiled} {events c dest} {resolve : Loc → Cursor}
    {r : Row} {x : CallbackSite} {n g arm}
    (takes : Takes r x n g arm)
    (fetch : p.program.fetch c = some ⟨r.loc.pc,r.op.relocate resolve⟩)
    (ok : callbackJoin p events c r.loc.pc (resolve ⟨x.scene,x.target⟩) = some dest)
    (ks : List Cursor) (s : Store) :
    let regs := s.write x.slot (getter x.kind n g)
    Reachable p.program (state c ks regs) (state dest ks regs) := by
  intro regs
  obtain ⟨e,op,eval⟩ := takes
  rw [op,Op.relocate] at fetch
  have first : Reachable p.program (state c ks regs)
      (state (if arm then next c else resolve ⟨x.scene,x.target⟩) ks regs) := by
    refine .step (a := .advance) .refl ?_
    specialize eval s
    cases arm <;> simp at eval <;> simp [transition,state,fetch,execute,regs,eval]
  have tail := (callback_join ok ks regs arm).2.2
  generalize state dest ks regs = final at tail ⊢
  induction tail with
  | refl => exact first
  | step _ h ih => exact .step ih h

def testJson (x : CallbackSite) := Json.arr #[.str x.scene,toJson x.pc,toJson 275,
  .arr #[toJson x.slot,.str (if x.slot == 24006 then "==" else "!="),toJson 0,toJson x.target],
  toJson (x.pc+24)]

def evidenceFields (air : Bool) : List (String × Json) :=
  let xs := callbacks air
  [
    ("field",toJson (if air then 0xc03c18 else 0xbed6d8)),
    ("reads",toJson (if air then [0x9546e] else [0x2ed5fb,0x2ed5e9])),
    ("stores",toJson (stores air)),("calls",toJson (calls air)),
    ("audioLayout",toJson (if air then [] else [0xf3af00,0xe8,0x230,100001])),
    ("audioStores",toJson (if air then [] else [0x155663,0x1546ca,0x154d88])),
    ("tests",toJson (xs.map testJson)),
    ("preceding",toJson (xs.map fun x => Json.arr #[.str x.scene,toJson x.prior,
      toJson (if air then 0x137 else 0x324),toJson x.pc])),
    ("operands134",toJson ((operands134 air).map fun (scene,pc,arg) =>
      Json.arr #[.str scene,toJson pc,toJson arg])),
    ("tracks",toJson (xs.flatMap fun x => (tracks x.kind).map fun (pc,id) =>
      Json.arr #[.str x.scene,toJson pc,toJson id]))]

/-- Preserve the audit writer's field order and trailing newline for exact equality. -/
def renderEvidence (entries : List (String × Json)) : String :=
  let fields := entries.map fun (key,value) => (toJson key).compress ++ ":" ++ value.compress
  "{" ++ String.intercalate "," fields ++ "}\n"

def evidence (air : Bool) := renderEvidence (evidenceFields air)

def sourceTests (rows : Array Row) := rows.toList.filter fun r => match r.op with
  | .test e _ => !ordinary e
  | _ => false

def check (air : Bool) (rows : Array Row) (p : Compiled) (events : Array Json) (raw : String) :=
  raw == evidence air && sourceTests rows == (callbacks air).map CallbackSite.row &&
    systemTests p air events

def Certified (air : Bool) (rows : Array Row) (p : Compiled) (events : Array Json) (raw : String) :=
  raw = evidence air ∧ sourceTests rows = (callbacks air).map CallbackSite.row ∧
    systemTests p air events = true ∧
    ∀ r ∈ sourceTests rows, ∃ x ∈ callbacks air, x.row = r ∧
      ∀ arm, ∃ ws g, Trace x.kind ws g ∧ Takes r x (ws.foldl step {}) g arm

theorem classify {air rows p events raw} (h : check air rows p events raw = true) :
    Certified air rows p events raw := by
  simp only [check,Bool.and_eq_true,beq_iff_eq] at h
  refine ⟨h.1.1,h.1.2,h.2,?_⟩
  rw [h.1.2]
  intro r hr
  obtain ⟨x,hx,rfl⟩ := List.mem_map.mp hr
  refine ⟨x,hx,rfl,?_⟩
  intro arm
  obtain ⟨ws,g,t,rfl⟩ := both x.kind arm
  exact ⟨ws,g,t,vm_arm x _ _⟩

def verify (air : Bool) (rows : Array Row) (p : Compiled) (events : Array Json) (raw : String) :
    Except String (PLift (Certified air rows p events raw)) :=
  if h : check air rows p events raw then .ok ⟨classify h⟩
  else .error "Invalid callback evidence, TEST or observable arm"

end KeyGuides.Callbacks
