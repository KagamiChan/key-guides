import KeyGuides.Reduction

namespace Checks
open KeyGuides KeyGuides.Reduction

def expect (name : String) (positive : Bool) (invalid : List Bool) : Except String Unit := do
  unless positive do throw s!"Rejected valid {name}"
  if invalid.contains true then throw s!"Accepted corrupted {name}"

def source (cmp : Bin) : Array Row := #[
  ⟨⟨"s",10⟩,.menu 6004 2,15⟩,
  ⟨⟨"s",20⟩,.test (.bin cmp (.read 6004) (.lit 0)) ⟨"s",36⟩,25⟩,
  ⟨⟨"s",30⟩,.returnmenu,35⟩,
  ⟨⟨"s",40⟩,.returnmenu,45⟩]

def rows : Rows := #[⟨"s+10",#[1,2]⟩,⟨"s+30",#[]⟩,⟨"s+40",#[]⟩]

end Checks
