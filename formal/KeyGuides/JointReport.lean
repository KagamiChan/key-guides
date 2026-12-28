import KeyGuides.Joint

namespace KeyGuides.Joint.Report

/-- A zero-suppressed decision diagram for counting distinct members of
the certified union. Terminals 0 and 1 denote ∅ and {∅}. The highest
bit is split first, with co-occurrences stored in the lower triangle. -/
structure Node where
  level : Nat := 0
  yes : Nat := 0
  no : Nat := 0
  count : Nat := 0
  live : Nat := 0
  pairs : Nat := 0
  deriving Inhabited

structure Cache where
  nodes : Array Node := #[{}, {count := 1}]
  index : Std.HashMap (Nat × Nat × Nat) Nat := {}
  joins : Std.HashMap (Nat × Nat) Nat := {}
  adds : Std.HashMap (Nat × Nat) Nat := {}
  families : Std.HashMap Family Nat := {}

abbrev M := StateT Cache (Except String)

def node (k yes no : Nat) : M Nat := do
  if yes == 0 then return no
  let key := (k,yes,no)
  if let some n := (← get).index[key]? then return n
  let y := (← get).nodes[yes]!
  let n := (← get).nodes[no]!
  unless y.level ≤ k && n.level ≤ k do throw "Unordered event diagram"
  let id := (← get).nodes.size
  let value := Node.mk (k+1) yes no (y.count+n.count) (2^k ||| y.live ||| n.live)
    (y.pairs ||| n.pairs ||| (y.live <<< (k*64)))
  modify fun s => {s with nodes := s.nodes.push value, index := s.index.insert key id}
  return id

def join (a b : Nat) : Nat → M Nat
  | 0 => throw "Invalid union depth"
  | fuel+1 => do
    if a == b || b == 0 then return a
    if a == 0 then return b
    let key := (min a b,max a b)
    if let some id := (← get).joins[key]? then return id
    let x := (← get).nodes[a]!
    let y := (← get).nodes[b]!
    let id ← if x.level > y.level then node (x.level-1) x.yes (← join x.no b fuel)
      else if x.level < y.level then node (y.level-1) y.yes (← join a y.no fuel)
      else node (x.level-1) (← join x.yes y.yes fuel) (← join x.no y.no fuel)
    modify fun s => {s with joins := s.joins.insert key id}
    return id

def add (bits id : Nat) : Nat → M Nat
  | 0 => throw "Invalid event depth"
  | fuel+1 => do
    if bits == 0 || id == 0 then return id
    if let some n := (← get).adds[(bits,id)]? then return n
    let x := (← get).nodes[id]!
    let k := bits.log2
    let out ← if k+1 < x.level then
        node (x.level-1) (← add bits x.yes fuel) (← add bits x.no fuel)
      else do
        let child ← if k+1 == x.level then join x.yes x.no fuel else pure id
        node k (← add (bits-2^k) child fuel) 0
    modify fun s => {s with adds := s.adds.insert (bits,id) out}
    return out

def diagram (f : Family) : M Nat := do
  if let some id := (← get).families[f]? then return id
  let id ← match f with
    | .unit => pure 1
    | .either _ a b => join (← diagram a) (← diagram b) 65
    | .add _ bits a => add bits (← diagram a) 65
  modify fun s => {s with families := s.families.insert f id}
  return id

def co (n : Node) (i j : Nat) := n.pairs.testBit (max i j * 64 + min i j)

def stats (n : Node) (size : Nat) : String := Id.run do
  let mut together := 0
  for i in [:size] do
    for j in [:i] do
      if co n i j then together := together + 1
  return s!"{n.count} sets, {together} strict, {size*(size-1)/2-together} exclusive, 0 reversible"

/-- Children are interned before their parent. Count the sets containing
one bit without expanding the family into individual members. -/
def containing (nodes : Array Node) (bit : Nat) : Array Nat := Id.run do
  let mut counts : Array Nat := #[]
  for n in nodes do
    let count := if n.level ≤ bit then 0 else if n.level == bit+1 then nodes[n.yes]!.count
      else counts[n.yes]! + counts[n.no]!
    counts := counts.push count
  return counts

def summarize (events : Array Event.Candidate) (linked : List String) (roots : Array (Root × Data)) : M (Array String) := do
  let mut lines := #[]
  let mut all := 0
  let mut exits : Std.HashMap String Nat := {}
  for (r,xs) in roots do
    for b in xs do
      let id ← diagram b.sets
      let n := (← get).nodes[id]!
      lines := lines.push s!"{r.scene}/{r.history} → {b.dest}: {stats n events.size}"
      exits := exits.insert b.dest (← join id (exits.getD b.dest 0) 65)
      all ← join id all 65
  let n := (← get).nodes[all]!
  unless n.live == 2^events.size-1 do throw "Missing joint trigger"
  for (dest,id) in exits.toList.mergeSort (fun a b => a.1 ≤ b.1) do
    lines := lines.push s!"joint {dest}: {stats (← get).nodes[id]! events.size}"
  for h : i in [:events.size] do
    let a := events[i]
    if a.before || a.site == "seen166+129488" then
      let prior := (List.range i).filter fun j => co n i j
      let later := (List.range events.size).filter fun j => i < j && co n i j
      let label := if let some visit := a.visit.filter (fun _ => a.before) then
          s!"{visit} → {a.site}" else s!"{a.site}/{a.polarity}"
      let counts := containing (← get).nodes i
      lines := lines.push s!"{label}: {counts[all]!} sets, {prior.length} earlier, {later.length} later"
    if a.site == "seen190+183140" then
      let nodes := (← get).nodes
      let counts := containing nodes i
      for dest in linked do
        let id := exits[dest]!
        let on := counts[id]!
        lines := lines.push s!"DREAM → seen163 → {dest}: off {nodes[id]!.count-on}, on {on}"
  return lines.push s!"all joint histories: {stats n events.size}"

def verify (p : Compiled) (g : Graph) (air : Bool) (input : Lean.Json) : IO Unit := do
  let (events,linked,roots) ← IO.ofExcept (certify p g air input)
  let (lines,_) ← IO.ofExcept ((summarize events linked roots).run {})
  for line in lines do IO.println line

end KeyGuides.Joint.Report
