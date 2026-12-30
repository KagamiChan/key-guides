"""Untrusted choice DAGs and replay candidates from the extraction library."""
from collections import Counter, deque
from hashlib import sha256
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import air_graph as air
import kanon_graph as kanon
from extract_source import graph_with_kanon
from steam_model import BUILDS, filtered_counts


def site(loc):
    return f"{loc[0]}+{loc[1]}"


def check_source(game, build, vm, flow, menus):
    app, number, digest = BUILDS[game]
    pin = dict(game=game, app=app, build=number, sha256=digest)
    if any(vm[k] != v or build[k] != v for k, v in pin.items()) or vm["compiler"] != 1:
        raise ValueError("Wrong Steam pin or compiler")
    kinds = [node["kind"] for node in flow["nodes"].values()]
    counts = dict(scenes=len(vm["entries"]), menus=len(menus), gates=kinds.count("gate"),
                  exits=kinds.count("exit"), retainedInstructions=len(vm["program"]),
                  options=sum(len(m["options"]) for m in menus.values()))
    if build["schema"] != 1 or build["counts"] != counts:
        raise ValueError("Build inventory mismatch")
    raw = (Path(__file__).resolve().parents[1] / "data" / "evidence" / game / "assignments.json").read_bytes()
    pins = {"AIR": "32483410cb03bc49634609d700f804fb50163a95c08f31f752ef6dd3b924233c",
            "Kanon": "571f89be0afcc74f1c95aa2ec1a2087a5a0118015e58f037b46b28ca9dcc77ad"}
    if sha256(raw.strip()).hexdigest() != pins[game]:
        raise ValueError("Assignment extraction differs from pinned archives")
    callbacks = Path(__file__).resolve().parents[1] / "data" / "evidence" / game / "callbacks.json"
    debug = callbacks.with_name("debug_access.json").read_bytes().replace(b"\r\n", b"\n")
    debug_pins = {"AIR": "1c1983c1119b9ddeb534d195e563563fa471b37debfcfd16258e62adffd0a679",
                  "Kanon": "1911fa184a9dbd311d5879cb009fdfc2f5fc46a2db4cae28e22a3c6413d8c903"}
    if sha256(debug).hexdigest() != debug_pins[game]:
        raise ValueError("Debug access differs from pinned executables and scripts")
    variants = callbacks.with_name("variants.json").read_bytes().replace(b"\r\n", b"\n")
    variant_pins = {"AIR": "05bc3ef25372558773c5a72291ba87b8509d515d615cb68b4e4372bb89326b06",
                    "Kanon": "cc1037e28c2a68355cd0284a954f1221b419391d427cdd6c1af0994aaf01d71e"}
    if sha256(variants).hexdigest() != variant_pins[game]:
        raise ValueError("Variant traces differ from pinned binaries and archives")
    collections = callbacks.with_name("collections.json").read_bytes().replace(b"\r\n", b"\n")
    collection_pins = {"AIR": "d16c1afe49e56442cd83135296643c3a13c99c1d0342f92b0be248190a5c97bc",
                       "Kanon": "b0360e2c832d7e9106c3b0101bf3bc840c474a492f78385f88694f7c24ffb512"}
    if sha256(collections).hexdigest() != collection_pins[game]:
        raise ValueError("Direct collection extraction differs from pinned binaries and archives")
    achievements = callbacks.with_name("achievements.json").read_bytes().replace(b"\r\n", b"\n")
    achievement_pins = {"AIR": "fdcc585d23fb9189a76638cce66d20270d844300117559a6e204e9f696dfc68d",
                        "Kanon": "82677725d5a8af64255a1abe43bb9fba072dd87a62b1f0218a38cebf64ea1d70"}
    if sha256(achievements).hexdigest() != achievement_pins[game]:
        raise ValueError("Achievement requests differ from pinned binaries and archives")
    eligibility = callbacks.with_name("eligibility.json").read_bytes().replace(b"\r\n", b"\n")
    eligibility_pins = {"AIR": "c6a30c8af5b185bcb1a5d215e675b95dbc14d68ca9430d4fdeff3b57ddf9cfae",
                        "Kanon": "a2421d566b926dab1f0e31c6962f77c3748d696cd30ed36cf937e8ef4dd42491"}
    if sha256(eligibility).hexdigest() != eligibility_pins[game]:
        raise ValueError("Eligibility differs from pinned binaries and archives")
    exits = callbacks.with_name("exits.json").read_bytes().replace(b"\r\n", b"\n")
    exit_pins = {"AIR": "907b3ade3303a74e045c79b42b6b38b2afab72798a9575c79a25308c1169eb3e",
                 "Kanon": "964c781b8a953595a40562e9bcaf984cc25e52f5b9e99abd516da6fc904ac6df"}
    if sha256(exits).hexdigest() != exit_pins[game]:
        raise ValueError("EXIT evidence differs from pinned binaries and archives")
    if game == "AIR":
        secondary = callbacks.with_name("secondary_flags.json").read_bytes().replace(b"\r\n", b"\n")
        if sha256(secondary).hexdigest() != "081a944d29e1581657020e2eb4a90e345fbf9bd4780ff1c6078f43582abfd81a":
            raise ValueError("AIR secondary flag extraction differs from pinned inputs")
    admission = callbacks.with_name("admission.json").read_bytes().replace(b"\r\n", b"\n")
    admission_pins = {"AIR": "c1594579c3aeb7e072ed50e9c0695cb62c3fe84d63842ff97b9466481c2920f5",
                      "Kanon": "7315bb2c1ca317a324975f4a7890f7d8cd4b2302e16a93ae039c4cd3bff6a975"}
    if sha256(admission).hexdigest() != admission_pins[game]:
        raise ValueError("Title inventory differs from pinned binaries and archives")
    callback_pins = {"AIR": "d4045b17386e8f105fc73425177369aedc9859e4bddc9fe5eab9a9199dceee32",
                     "Kanon": "6cf4bde025a3755fbaf451532ce6d31028f25244ac12114fec2be6d418c6a924"}
    if sha256(callbacks.read_bytes().strip()).hexdigest() != callback_pins[game]:
        raise ValueError("Callback inventory differs from pinned binaries and archives")
    counts = Counter()
    for _, op, _, offsets in json.loads(raw):
        counts[hex(op)] += len(offsets)
    if counts != filtered_counts(vm):
        raise ValueError("Wrong erased assignment counts")
    computed_flow, kanon_result = graph_with_kanon(vm)
    if computed_flow != flow:
        raise ValueError("Graph differs from retained instructions")
    anchors = {key: {lang: [sha256(opt[lang].encode()).hexdigest()
                            for opt in menu["options"]] for lang in ("en", "ja", "zh")}
               for key, menu in menus.items()}
    if anchors != vm["anchors"]:
        raise ValueError("Menu label digest mismatch")
    return kanon_result


def candidate(game, code, nodes, kanon_result=None):
    if game == "AIR":
        starts, dag = air.graph(code)
        roots = dict(zip((f"{s}/0" for s in air.ENTRIES), starts, strict=True))
        rows = []
        for loc, children in dag:
            if loc == air.SAVE:
                children = ()
            rows.append(dict(site=site(loc), children=children))
        todo = deque([(starts[0], 0)])
        seen = set()
        while todo:
            i, heard = todo.popleft()
            if (i, heard) in seen:
                continue
            seen.add((i, heard))
            loc, children = dag[i]
            if loc == air.SAVE:
                bird, = children
                if roots.setdefault(f"{air.BIRD}/{heard}", bird) != bird:
                    raise ValueError("Ambiguous save projection")
            else:
                for j, child in enumerate(children):
                    todo.append((child, int(j == 0) if loc == ("seen190", 183028) else heard))
        heard = [i for i, (loc, child) in enumerate(dag)
                 if loc == air.SAVE and child == (roots[f"{air.BIRD}/1"],)]
        return dict(rows=rows, roots=roots, heard=heard, scores=[])

    starts, dag, _ = kanon.graph(code) if kanon_result is None else kanon_result
    # Keep distinct running totals even where future choice behavior agrees.
    pending, ids, rows, scores = [], {}, [], []

    def intern(i, total):
        if (i, total) not in ids:
            ids[i, total] = len(pending)
            pending.append((i, total))
        return ids[i, total]

    roots = {f"seen050/{h}": intern(i, 0) for h, i in enumerate(starts)}
    for i, total in pending:
        loc, kids = dag[i]
        key = site(loc)
        children = [intern(child, total + opt["score"])
                    for child, opt in zip(kids, nodes[key].get("options", []), strict=True)]
        rows.append(dict(site=key, children=children))
        scores.append(total)
    return dict(rows=rows, roots=roots, heard=[], scores=scores)


if __name__ == "__main__":
    game = sys.argv[1]
    folder = Path("../data/source") / game
    build, vm, flow, menus = (json.loads((folder / f"{name}.json").read_bytes())
                              for name in ("build", "vm", "graph", "menus"))
    kanon_result = check_source(game, build, vm, flow, menus)
    reset_pin = {"AIR": "24a9e75262e416be9f5562d144b1bccb5fce1cf0e9c3979277593e9d82bf22a8",
                 "Kanon": "799283f893fab425ff871be710a0c558f89983173caee8c3dda8721849d9e239"}
    reset = (folder.parents[1] / "evidence" / game / "reset.json").read_bytes()
    if sha256(reset.replace(b"\r\n", b"\n")).hexdigest() != reset_pin[game]:
        raise ValueError("Reset extraction differs from pinned archives and executables")
    retry_pin = {"AIR": "5e86c46b36ff1f915874206fff8b6b23951867c89da793ca76f618e39956dd89",
                 "Kanon": "c0b7f995046e8faf2d0f882507f1d5072617b3ddcfc1b416f52a53f65f090dee"}
    retry = (folder.parents[1] / "evidence" / game / "retry.json").read_bytes()
    if sha256(retry.replace(b"\r\n", b"\n")).hexdigest() != retry_pin[game]:
        raise ValueError("Retry extraction differs from pinned archives and executables")
    tasks_pin = {"AIR": "c45e6abdb1e33ed7b70ae13de45334921e3974a72e4fdc39586535d860b0581f",
                 "Kanon": "a3818e55563010182bd603f07ade854d2127ce0c57a40c5dee027e98b712d42c"}
    tasks = (folder.parents[1] / "evidence" / game / "tasks.json").read_bytes()
    if sha256(tasks.replace(b"\r\n", b"\n")).hexdigest() != tasks_pin[game]:
        raise ValueError("Task extraction differs from pinned archives and executables")
    outcome_pin = {"AIR": "de67748a58b39502d192717a901287e9f3ade41e2bcdd8ccecbd622e6ae0c5ce",
                   "Kanon": "e6dcdac6c0f1eb90473d892ca15134495c75fc65d9c3c42bfeb9a9beee932b34"}
    outcomes = (folder.parents[1] / "evidence" / game / "task_outcomes.json").read_bytes()
    if sha256(outcomes.replace(b"\r\n", b"\n")).hexdigest() != outcome_pin[game]:
        raise ValueError("Task outcomes differ from pinned archives and executables")
    opaque_pin = {"AIR": "a0c75847320bbf533fd8cc8d506a1abae86905530340e034a9b09d33679b76ec",
                  "Kanon": "25a6c43dda88d798d0af2046ba5a4cc179687eecf17abd798c2f3f46abe535ce"}
    opaque = (folder.parents[1] / "evidence" / game / "opaque.json").read_bytes()
    if sha256(opaque.replace(b"\r\n", b"\n")).hexdigest() != opaque_pin[game]:
        raise ValueError("Opaque extraction differs from pinned archives and executables")
    # Skipped records and PARAM are outside vm.json. Pin the read-only
    # extraction independently of all proposed grid and reachability claims.
    evidence = json.loads((folder.parents[1] / "evidence" / game / "gallery.json").read_bytes())
    message_pin = {'AIR': '4f5ef787727bde2895e61cefa56c9f44f226995d1b6cac2e6346cd7b475296c5',
                   'Kanon': '7e9b3367083ecf65b66277e664afabcbd6a7207b1cec9ec7332f3970685358e7'}
    if sha256((folder / "messages.json").read_bytes().strip()).hexdigest() != message_pin[game]:
        raise ValueError("Message extraction differs from pinned archives")
    raw_pin = {"AIR": "769a953e9896bd8c9c4e8d247c3609bbaff59f606b0a0b48d2f13adb2cc16fdc",
               "Kanon": "59fc776e0a2d77c9e0f3966accc4eba341301c18d717a61a03b17330cb4ab5b4"}
    if sha256(json.dumps(evidence["raw"], sort_keys=True).encode()).hexdigest() != raw_pin[game]:
        raise ValueError("Gallery extraction differs from pinned archives")
    code = {(s, p): (op, arg, after) for s, p, op, arg, after in vm["program"]}
    result = candidate(game, code, flow["nodes"], kanon_result)
    print(json.dumps(result, separators=(",", ":")))
