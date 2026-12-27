"""Compare selectable siblings in the pinned archives, retaining coordinates only."""
import argparse
from collections import deque
from hashlib import sha256
import json
from pathlib import Path
import sys

from steam_records import scenes, decode
from extract_source import SOURCE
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
    windows = []
    for event in events:
        if event["id"] not in spans:
            continue
        scene = event["site"].split("+")[0]
        start, other, stop = spans[event["id"]]
        positive, negative = contrast(decode(chunks[scene]), start, other, stop)
        windows.append(dict(scene=scene, start=start, stop=stop, offsets=positive))
        unique = [pc for pc in positive if pc not in negative]
        proof = dict(answers=witness(graph, event), sibling=0, start=start, other=other, stop=stop,
                     positive=positive, negative=negative)
        update = dict(gap=None, messages=len(unique), first=unique[0], contrast=proof)
        if not write and any(event.get(k) != v for k, v in update.items()):
            raise ValueError(f"Stale evidence for {event['id']}")
        event.update(update)
        print(event["id"], len(unique), "unique messages, first", unique[0])
    if table != dict(build=build, sha256=digest, windows=windows):
        raise ValueError(f"Stale message windows for {game}")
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
