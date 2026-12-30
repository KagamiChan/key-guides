"""Extract the two pinned Steam scripts into data/source."""
import argparse
from bisect import bisect_left
from collections import Counter, defaultdict
from hashlib import sha256
import json
from struct import unpack_from
from pathlib import Path

import air_graph
import kanon_graph
import steam_anchors
from pak_search import ADD, CALL, COPY, EXIT, JUMPS, MENU, RETURN, SET, SUB, TEST, TRANSFER
from steam_model import BUILDS, compile_model, dispatches, filtered_counts
from steam_records import decode, scenes

SOURCE = Path(__file__).resolve().parents[1] / "data" / "source"


def assignment_evidence(model, data):
    """Recover the complement of the retained rows. Lean quantifies over all literals."""
    if sha256(data).hexdigest() != BUILDS[model["game"]][2]:
        raise ValueError("Unexpected assignment archive")
    retained = {(s, pc) for s, pc, *_ in model["program"]}
    groups = defaultdict(list)
    counts = Counter()
    for scene, chunk in scenes(data):
        for pc, (op, raw, after) in decode(chunk).items():
            if op not in (1, SET, ADD, SUB) or (scene, pc) in retained:
                continue
            if op not in (1, SET) or after - pc != (8 if op == 1 else 10):
                raise ValueError(f"Unsupported erased record at {scene}+{pc}")
            dst = unpack_from("<H", raw, 4 if op == 1 else 6)[0]
            groups[scene, op, dst].append(pc)
            counts[hex(op)] += 1
    if counts != filtered_counts(model):
        raise ValueError("Assignment inventory mismatch")
    rows = [[*key, pcs] for key, pcs in sorted(groups.items())]
    return (json.dumps(rows, separators=(",", ":")) + "\n").encode()


def arm_window(rows, start):
    """Follow immediate jumps, stopping at the first raw interval or retained action."""
    seen = set()
    while start not in seen:
        seen.add(start)
        pc, op, arg, _ = rows[bisect_left(rows, (start,))]
        if pc != start or op not in JUMPS:
            return start, pc
        start = arg
    raise ValueError("Cyclic dispatch")


def scene_rows(model):
    result = defaultdict(list)
    for scene, pc, op, arg, after in model["program"]:
        result[scene].append((pc, op, arg, after))
    return result


def message_windows(model, data):
    """Index physical test arms independently of any guide or event inventory."""
    chunks = dict(scenes(data))
    windows = []
    for scene, rows in scene_rows(model).items():
        spans = {arm_window(rows, start) for _, op, arg, after in rows if op == TEST
                 for start in (after, arg[3])}
        if not spans:
            continue
        records = decode(chunks[scene])
        for start, stop in sorted(spans):
            if start == stop:
                continue
            pc = start
            messages = []
            while pc < stop:
                op, raw, after = records[pc]
                if op == steam_anchors.MESSAGE:
                    messages.append([pc, unpack_from("<H", raw, 6)[0]])
                pc = after
            if pc != stop:
                raise ValueError("Unaligned message window")
            windows.append(dict(scene=scene, start=start, stop=stop, messages=messages))
    return windows


def graph(model):
    """Resolve jumps and validated selection dispatches, keeping register effects explicit."""
    return graph_with_kanon(model)[0]


def graph_with_kanon(model):
    """Return the flow and the Kanon graph used to compute option scores, if any."""
    game = model["game"]
    code = {(s, pc): (op, arg, after) for s, pc, op, arg, after in model["program"]}
    offsets = defaultdict(list)
    for scene, pc in code:
        offsets[scene].append(pc)

    def target(scene, pc=0):
        seen = set()
        while True:
            points = offsets[scene]
            pc = points[bisect_left(points, pc)]
            if (scene, pc) in seen:
                raise ValueError(f"Jump cycle at {scene}+{pc}")
            seen.add((scene, pc))
            op, arg, _ = code[scene, pc]
            if op in JUMPS:
                pc = arg
            elif op == TRANSFER:
                scene, pc = arg, 0
            else:
                return f"{scene}+{pc}"

    def entry(scene, **fields):
        return dict(scene=scene, offset=0, target=target(scene), **fields)

    if game == "Kanon":
        entries = [entry("seen050", history=h, registers={str(r): int(bool(h & bit))
                         for r, bit in kanon_graph.CLEAR_BITS.items()}) for h in range(4)]
        kanon_result = kanon_graph.graph(code)
        _, _, scores = kanon_result
    else:
        kanon_result = None
        entries = [entry(s) for s in air_graph.ENTRIES]
        scene, pc = air_graph.SAVE
        entries.append(entry(air_graph.BIRD, carry=dict(source=f"{scene}+{pc}", first=12001, last=12069)))

    branches = dispatches(model)
    markers = {(s, pc + 14): m for s, pc, m in model["markers"]}
    nodes = {}
    for (scene, pc), (op, arg, after) in code.items():
        site = f"{scene}+{pc}"
        if op in JUMPS or op == TRANSFER:
            continue
        if op == MENU:
            destinations = branches[site] or [after] * arg[1]
            options = []
            for i, dest in enumerate(destinations):
                option = dict(offset=dest, target=target(scene, dest))
                if game == "Kanon":
                    option["score"] = scores[scene, pc][i]
                options.append(option)
            node = dict(kind="menu", register=arg[0], options=options)
        elif op == TEST:
            reg, cmp, value, jump = arg
            if reg == (6004 if game == "Kanon" else 6001):
                continue
            predicate = dict(op=cmp, left=dict(register=reg), right=value)
            node = dict(kind="gate", predicate=predicate, yes=target(scene, after), no=target(scene, jump))
        elif op == EXIT:
            if type(arg) is not int or not 0 <= arg < 65536:
                raise ValueError("Invalid exit operand")
            node = dict(kind="exit", exitId=arg)
            if (scene, pc) in markers:
                node["marker"] = markers[scene, pc]
        elif op == CALL:
            node = dict(kind="call", target=target(*arg), continuation=target(scene, after))
        elif op in (RETURN, 0x119):
            node = dict(kind="return")
        elif op == 0x19:
            node = dict(kind="stop")
        elif op in (1, SET, COPY, ADD, SUB):
            kind = {1: "set", SET: "set", COPY: "copy", ADD: "add", SUB: "add"}[op]
            value = dict(register=arg[1]) if op == COPY else arg[1]
            node = dict(kind=kind, register=arg[0], value=value, target=target(scene, after))
        else:
            raise ValueError(f"Unsupported opcode at {site}")
        nodes[site] = dict(scene=scene, offset=pc, **node)
    return dict(entries=entries, nodes=nodes), kanon_result


def extract(game, data):
    app, build, digest = BUILDS[game]
    if sha256(data).hexdigest() != digest:
        raise ValueError(f"Expected {game} build {build} SCRIPT.PAK SHA-256 {digest}")
    model = compile_model(data)
    flow = graph(model)
    menus = steam_anchors.extract(data, model)
    counts = Counter(node["kind"] for node in flow["nodes"].values())
    summary = dict(scenes=len(model["entries"]), menus=len(menus),
                   options=sum(len(m["options"]) for m in menus.values()),
                   gates=counts["gate"], exits=counts["exit"], retainedInstructions=len(model["program"]))
    metadata = dict(game=game, app=app, build=build, sha256=digest, schema=1, counts=summary)
    messages = dict(build=build, sha256=digest, windows=message_windows(model, data))
    return dict(build=metadata, graph=flow, menus=menus, vm=model, messages=messages)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--common", type=Path, default=Path("D:/SteamLibrary/steamapps/common"),
                        help="Steam steamapps/common directory containing AIR and Kanon")
    args = parser.parse_args()
    for game in ("AIR", "Kanon"):
        data = (args.common / game / "files" / "SCRIPT.PAK").read_bytes()
        files = extract(game, data)
        evidence = SOURCE.parent / "evidence" / game / "assignments.json"
        evidence.parent.mkdir(parents=True, exist_ok=True)
        evidence.write_bytes(assignment_evidence(files["vm"], data))
        folder = SOURCE / game
        folder.mkdir(parents=True, exist_ok=True)
        for name, obj in files.items():
            style = dict(separators=(",", ":")) if name in ("vm", "messages") else dict(indent=2)
            payload = json.dumps(obj, sort_keys=True, ensure_ascii=False, **style)
            (folder / f"{name}.json").write_bytes((payload + "\n").encode())
        print(game, files["build"]["counts"])


if __name__ == "__main__":
    main()
