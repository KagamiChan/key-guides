"""Compare selectable siblings in the pinned archives, retaining coordinates only."""
import argparse
from collections import Counter, deque
from bisect import bisect_left
from struct import unpack_from
from hashlib import sha256
import json
from pathlib import Path
import sys

from steam_records import scenes, decode
from extract_source import SOURCE, arm_window, message_windows, scene_rows
from pak_search import JUMPS, TEST, SET, COPY, ADD, SUB
from steam_model import BUILDS

sys.path.insert(0, str(SOURCE.parents[1] / "formal"))
from candidates import candidate


def witness(graph, event):
    rows = graph["rows"]
    roots = graph["roots"]
    queue = deque([(next(iter(roots.values())), 0, [])])
    seen = set()
    prior = event["prior"]
    while queue:
        i, n, path = queue.popleft()
        if (i, n) in seen:
            continue
        seen.add((i, n))
        site = rows[i]["site"]
        if site == event["pick"][0] and n == len(prior):
            return path
        if site == "seen241+415282":
            queue.append((roots[f"seen163/{int(i in graph['heard'])}"], n, path))
        for j, child in enumerate(rows[i]["children"]):
            advance = n < len(prior) and prior[n] == [site, j]
            queue.append((child, n + advance, path + [j]))
    raise ValueError(event["id"])


def contrast(records, start, other, stop):
    def messages(pc):
        result = []
        while pc < stop:
            op, _, pc_next = records[pc]
            if op == 0x324:
                result.append(pc)
            pc = pc_next
        return result
    positive = messages(start)
    negative = messages(other)
    return positive, negative


def sibling_spans(rows, start, scene, missing):
    """Overapproximate local fetches up to menus, calls, returns or scene changes."""
    pending, visited, spans = [start], set(), []
    while pending:
        cursor = pending.pop()
        if cursor in visited:
            continue
        visited.add(cursor)
        pc, op, arg, after = rows[bisect_left(rows, (cursor,))]
        if cursor < pc:
            spans.append((cursor, pc))
        if op in JUMPS:
            pending.append(arg)
        elif op == TEST:
            for passed, dest in [(True, after), (False, arg[3])]:
                if f"{scene}+{pc}:{passed}" not in missing:
                    pending.append(dest)
        elif op in (SET, COPY, ADD, SUB):
            pending.append(after)
    return spans


def identity(messages, start, stop, spans, images):
    join = min((max(start, lo) for lo, hi in spans if lo < stop and start < hi), default=stop)
    delta = [(pc, serial) for pc, serial in messages if start <= pc < join]
    actions = [[pc, resource] for pc, after, resource in images if start <= pc < after <= join]
    tier = "messagePrefix" if delta else "resourceAction" if actions else "editorial"
    first, serial = messages[0] if messages else (None, None)
    return dict(first=first, messages=len(messages), identity=dict(
        start=start, stop=stop, join=join, serial=serial, distinct=len(delta), images=actions, tier=tier))


def measure(event, vm, rows, windows, commands, records):
    scene, site = event["site"].split("+")
    # The verified zero-counter equivalence relates these two consecutive tests.
    quiet = event["id"] == "quiet-prank-week"
    site, passed = (308516, False) if quiet else (int(site), event["polarity"])
    i = bisect_left(rows, (site,))
    pc, op, arg, after = rows[i]
    if pc != site or op != TEST:
        raise ValueError(event["site"])
    positive, other = (after, arg[3]) if passed else (arg[3], after)
    if f"{scene}+{pc}:{not passed}" in vm["with_carry"]["missing_guard_arms"]:
        # Last dispatch test: compare the preceding selectable arm instead.
        _, op, arg, other = rows[i-2]
        if op != TEST or arg[3] != pc:
            raise ValueError("Missing sibling dispatch")
    start, stop = arm_window(rows, positive)
    images = []
    for c in commands:
        if c["scene"] == scene and c["opcode"] in (0x37, 0x137):
            op, raw, end = records[c["pc"]]
            resource, = unpack_from("<H", raw, 6 if op == 0x37 else 8)
            if (op, end, resource) != (c["opcode"], c["after"], c["resource"]):
                raise ValueError("Stale image command")
            images.append((c["pc"], end, resource))
    messages = windows[scene, start, stop] if start != stop else []
    result = identity(messages, start, stop, sibling_spans(
        rows, other, scene, vm["with_carry"]["missing_guard_arms"]), images)
    if event["id"] == "bathroom-door":
        inside = [[pc, resource] for pc, end, resource in images if 129686 <= pc < end <= 137354]
        if inside != [[130026, 1074]]:
            raise ValueError("Wrong bathroom action")
        result["identity"].update(images=inside, tier="resourceAction")
    return result


def validate(event, update):
    if any(event.get(k) != v for k, v in update.items()):
        raise ValueError(f"Stale evidence for {event['id']}")


def audit(game, folder, write):
    data = (folder / "SCRIPT.PAK").read_bytes()
    vm = json.loads((SOURCE / game / "vm.json").read_bytes())
    _, build, digest = BUILDS[game]
    if sha256(data).hexdigest() != digest or vm["sha256"] != digest:
        raise ValueError("Wrong archive")
    nodes = json.loads((SOURCE / game / "graph.json").read_bytes())["nodes"]
    graph = candidate(game, {(s, p): (op, arg, after) for s, p, op, arg, after in vm["program"]}, nodes)
    chunks = dict(scenes(data))
    path = SOURCE.parent / "evidence" / game / "events.json"
    events = json.loads(path.read_bytes())
    # Start PCs after the two dispatches or the second counter test.
    # Lean replays both from the same menu and checks the raw fetch intervals.
    spans = {"alley": (72568, 83368, 75234), "petition": (178612, 186142, 182060),
             "quiet-prank-week": (308548, 313730, 314210)}
    table = json.loads((SOURCE / game / "messages.json").read_bytes())
    raw = message_windows(vm, data)
    if table != dict(build=build, sha256=digest, windows=raw):
        raise ValueError(f"Stale message windows for {game}")
    windows = {(w["scene"], w["start"], w["stop"]): w["messages"] for w in raw}
    rows = scene_rows(vm)
    commands = json.loads((path.parent / "gallery.json").read_bytes())["raw"]["commands"]
    decoded = {}
    if len(events) != (43 if game == "AIR" else 41) or len({e["id"] for e in events}) != len(events):
        raise ValueError("Incomplete event inventory")
    for event in events:
        scene = event["site"].split("+")[0]
        if scene not in decoded:
            decoded[scene] = decode(chunks[scene])
        update = measure(event, vm, rows[scene], windows, commands, decoded[scene])
        if not write:
            validate(event, update)
        event.update(update)
        if event["id"] not in spans:
            continue
        start, other, stop = spans[event["id"]]
        positive, negative = contrast(decoded[scene], start, other, stop)
        unique = [pc for pc in positive if pc not in negative]
        proof = dict(answers=witness(graph, event), sibling=0, start=start, other=other, stop=stop,
                     positive=positive, negative=negative)
        update = dict(gap=None, contrast=proof)
        if unique[0] != event["first"] or len(unique) != event["identity"]["distinct"]:
            raise ValueError("Wrong contrast")
        if not write:
            validate(event, update)
        event.update(update)
    print(game, Counter(e["identity"]["tier"] for e in events))
    if write:
        lines = [json.dumps(e, separators=(",", ":")) for e in events]
        path.write_bytes(("[\n  " + ",\n  ".join(lines) + "\n]\n").encode())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--common", type=Path, default=Path("D:/SteamLibrary/steamapps/common"))
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    for name in ("AIR", "Kanon"):
        audit(name, args.common / name / "files", args.write)
