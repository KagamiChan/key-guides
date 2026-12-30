import KeyGuides.Verify

namespace KeyGuides.Published
open Lean Reduction

def field := Json.getObjValD
def str (o : Json) (k : String) := (field o k).getStr?
def arr (o : Json) (k : String) := (field o k).getArr?
def option (a : Required.Pick) := s!"{a.1}:{a.2}"
def branch (s : String) (b : Bool) := s!"{s}:{b.toNat}"
def eventId (e : Json) : Except String String := do
  let t := field e "trigger"
  return "event:" ++ branch (← str t "site") (← (field t "pass").getBool?)

/-- Transfer the checked policy through equality of the published columns.
The next choice may be read at any compatible row, including deviations. -/
theorem published_policy_sound {p rows post c ks i s goal rank nextPick published}
    (m : Matches p rows post (c,ks,i) s)
    (ok : Guidance.certified rows (Commit.target rows goal) rank = true)
    (guide : StepPlan.checked rows rank nextPick = true)
    (equal : ∀ j, published j = nextPick j)
    (b : i < rows.size) (pos : 0 < rank i) :
    ∃ path, StepPlan.Recommended rows published i path ∧ Plays p goal c ks s path := by
  rw [funext equal]
  exact StepPlan.suffix_plan m ok guide b pos

def readJson (dir : System.FilePath) (name : String) : IO Json := do
  IO.ofExcept (Json.parse (← IO.FS.readFile (dir / (name ++ ".json"))))

end KeyGuides.Published
