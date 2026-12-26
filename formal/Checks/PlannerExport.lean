import Air.Catalog
import Kanon.Catalog

open Lean Steam

private def kanon := r#"{"version":1,"game":"Kanon","build":1,"sha256":"abc",
  "roots":{"start/0":0},"clearBits":{"12001":1,"12002":2},"scoreRegister":6005,
  "nodes":{"menu":{"options":["gate","loss"],"score":[2,0]},
    "gate":{"test":["score",2],"yes":"win","no":"loss"},
    "win":{"marker":1},"loss":{"marker":null}},
  "rows":[{"site":"menu","children":[1,2],"score":0},
    {"site":"win","children":[],"score":2},{"site":"loss","children":[],"score":0}]}"#

private def accepts (data : String) := (do
  let source ← Json.parse kanon
  let rows := #[Required.Row.mk "menu" #[1,2], ⟨"win", #[]⟩, ⟨"loss", #[]⟩]
  PlannerExport.verify source source (← source.getObjVal? "roots")
    rows #[0,2,0] Kanon.plannerPolicy (← Json.parse data) : Except String Unit).isOk

#guard accepts kanon
#guard !accepts (kanon.replace r#""start/0":0"# r#""start/0":0,"extra/0":1"#)
#guard !accepts (kanon.replace r#""start/0":0"# r#""start/0":1"#)
#guard !accepts (kanon.replace "[1,2]" "[2,1]")
#guard !accepts (kanon.replace "[1,2]" "[1]")
#guard !accepts (kanon.replace r#"["gate","loss"]"# r#"["gate"]"#)
#guard !accepts (kanon.replace r#""yes":"win","no":"loss""# r#""yes":"loss","no":"win""#)
#guard !accepts (kanon.replace "[2,0]" "[1,0]")
#guard !accepts (kanon.replace r#""score":2"# r#""score":3"#)
#guard !accepts (kanon.replace r#""site":"win""# r#""site":"bogus""#)
#guard !accepts (kanon.replace r#""marker":1"# r#""marker":99"#)

private def air := r#"{"version":1,"game":"AIR","build":2,"sha256":"def","clearBits":{},
  "roots":{"seen170/0":0,"seen163/0":1,"seen163/1":2},
  "nodes":{"seen241+415282":{"marker":null},"end":{"marker":1}},
  "rows":[{"site":"seen241+415282","children":[],"score":0,"carry":"seen163/1"},
    {"site":"end","children":[],"score":0},{"site":"end","children":[],"score":0}]}"#

private def acceptsAir (data : String) := (do
  let source ← Json.parse air
  let policy ← Air.plannerPolicy (← Json.parse r#"{"listened":[0]}"#)
  PlannerExport.verify source source (← source.getObjVal? "roots")
    #[⟨"seen241+415282", #[]⟩, ⟨"end", #[]⟩, ⟨"end", #[]⟩] #[] policy
    (← Json.parse data) : Except String Unit).isOk

#guard acceptsAir air
#guard !acceptsAir (air.replace r#""carry":"seen163/1""# r#""carry":"seen163/0""#)
#guard !acceptsAir (air.replace r#","carry":"seen163/1""# "")
#guard !acceptsAir (air.replace r#""children":[],"score":0,"carry""# r#""children":[2],"score":0,"carry""#)
