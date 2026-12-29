"""Extract dialogue-free gallery tables and script observations from pinned Steam files."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
from struct import calcsize, iter_unpack, unpack_from

from extract_source import SOURCE
from pak_search import TEST, read, search
from steam_records import archive_entries, decode, scenes
from steam_model import BUILDS

EVIDENCE = SOURCE.parent / "evidence"
SYSTEM = "_varset_システムフラグ"


def digest(data):
    return sha256(data).hexdigest()


def directory(path):
    with path.open("rb") as file:
        size, count, base, unit = unpack_from("<4I", file.read(16))
        file.seek(0)
        header = file.read(size)
    if unit != 2048 or len(header) != size:
        raise ValueError(f"Invalid directory for {path.name}")
    return dict(base=base, count=count, sha256=digest(header))


def gallery(data):
    pos = 0

    def take(fmt):
        nonlocal pos
        result = unpack_from("<" + fmt, data, pos)
        pos += calcsize("<" + fmt)
        return list(result)

    def vector():
        count, = take("H")
        return take(f"{count}h")

    header = take("5H")
    pages = []
    for _ in range(header[-1]):
        page = vector()
        if any(take(f"{len(page)}H")):
            raise ValueError("Nonzero gallery padding")
        pages.append(page)
    groups = [vector() for _ in range(take("H")[0])]
    reverse = []
    while pos < len(data):
        base, = take("I")
        reverse.append(dict(base=base, indices=vector()))
    return dict(header=header, pages=pages, groups=groups, reverse=reverse,
                size=len(data), sha256=digest(data))


def system_lists(chunk):
    batches = {0x78: [], 0x7B: []}
    for op, record, _ in decode(chunk).values():
        family = op & 255
        if family in batches:
            if op >= 256:
                batches[family].append([])
            value, = unpack_from("<H" if family == 0x78 else "<I", record, 6 if op >= 256 else 4)
            batches[family][-1].append(value)
    return dict(scene=SYSTEM, sha256=digest(chunk), cg=batches[0x78], music=batches[0x7B])


# Windows for the two selectable traces and both bathroom answers.
WINDOWS = {"seen090": [(224696, 238408), (249330, 253938)],
           "seen198": [(228818, 235072), (220892, 228808)],
           "seen166": [(129686, 137354), (137374, 137840)]}


def task_call(tasks, scene, pc, op, raw, after):
    """Resolve the one-based task key after the optional header words."""
    offset = 4 + 2 * ((op >> 8) & 3).bit_count()
    key, = unpack_from("<h", raw, offset)
    if not 1 <= key <= len(tasks) or not tasks[key - 1]:
        raise ValueError(f"Invalid task at {scene}+{pc}")
    task = tasks[key - 1]
    payload = raw[offset + 2:]
    # Flash has variable-length asset identifiers. Snow reads two bytes and a word.
    if task in (b"task::Flash", b"task::Flash_CHAR"):
        args = list(payload)
    elif task == b"task::Snow":
        args = list(unpack_from("<bbh", payload))
    else:
        args = [value for value, in iter_unpack("<h", payload)]
    return dict(scene=scene, pc=pc, after=after, opcode=op, key=key,
                task=task.decode(), args=args, sha256=digest(raw))


def collection_task(call):
    return call["task"] in ("task::EventScroll", "task::EndRoll900", "task::EndRoll995",
                            "task::Kanon_EndRoll")


def observations(game, script, indexed, music, tasks):
    commands, windows, calls = [], [], []
    for scene, chunk in scenes(script):
        records = decode(chunk)
        if game == "Kanon":
            for start, stop in WINDOWS.get(scene, []):
                if start not in records or stop not in records:
                    raise ValueError("Unaligned event window")
                offsets = [pc for pc, (op, _, _) in records.items() if start <= pc < stop and op == 0x324]
                windows.append(dict(scene=scene, start=start, stop=stop, offsets=offsets,
                                    sha256=digest(chunk[start:stop])))
        for pc, (op, raw, after) in records.items():
            if op & 255 == 0x7C:
                call = task_call(tasks, scene, pc, op, raw, after)
                if collection_task(call):
                    calls.append(call)
                continue
            if op in (0x37, 0x137):
                value, = unpack_from("<H", raw, 6 if op == 0x37 else 8)
                if value not in indexed and not (game == "Kanon" and value in (1039, 10407)):
                    continue
            elif op in (0x16B, 0x17B) and len(raw) >= 10:
                value, = unpack_from("<I", raw, 6)
                if value not in music:
                    continue
            else:
                continue
            commands.append(dict(scene=scene, pc=pc, after=after, opcode=op, resource=value, sha256=digest(raw)))
    return commands, windows, calls


def reached_commands(script, commands):
    """Observe skipped fetches in the retained model without changing their successor."""
    game, code, _ = read(script)
    for cmd in commands:
        key = cmd["scene"], cmd["pc"]
        if key in code:
            raise ValueError("Expected skipped command")
        after = cmd["after"]
        # Both successors continue at the next record. The synthetic slot is outside u16.
        code[key] = TEST, (65536, "==", 0, after), after
    missed = set(search(game, code)["missing_guard_arms"])
    return [c for c in commands if f"{c['scene']}+{c['pc']}:True" not in missed]


def audit(game, folder):
    script = (folder / "SCRIPT.PAK").read_bytes()
    param = (folder / "PARAM.PAK").read_bytes()
    _, build, pin = BUILDS[game]
    persistence = json.loads((EVIDENCE / game / "persistence.json").read_bytes())
    if digest(script) != pin or digest(param) != persistence["param"]["sha256"]:
        raise ValueError("Wrong Steam archives")
    table = gallery(dict(archive_entries(param))["_cggallery"])
    packs = [directory(path) for path in sorted((folder / "image").glob("*.PAK"))]
    reverse = table["reverse"]
    if [(r["base"], len(r["indices"])) for r in reverse] != [(p["base"], p["count"]) for p in packs]:
        raise ValueError("Gallery directory mismatch")
    indexed = {r["base"] + i: n for r in reverse for i, n in enumerate(r["indices"]) if n >= 0}
    auxiliary = {k: v for k, v in archive_entries(script) if k in (SYSTEM, "_task")}
    system = system_lists(auxiliary[SYSTEM])
    music = directory(folder / "music/MUSIC.PAK")
    tracks = list(range(music["base"], music["base"] + music["count"]))
    if system["cg"] != [sorted(indexed, key=indexed.get)] * 2 or system["music"] != [tracks] * 2:
        raise ValueError("System enumeration mismatch")
    grid = [value for page in table["pages"] for slot in page
            for value in ([slot] if slot > 0 else table["groups"][-slot - 1])]
    commands, windows, calls = observations(game, script, indexed, tracks, auxiliary["_task"].split(b"\0"))
    reached = {c["resource"] for c in reached_commands(script, commands)}
    raw = dict(build=build, sha256=pin, param=digest(param), table=table, images=packs,
               music=music, system=system, commands=commands, windows=windows)
    return dict(raw=raw, grid=grid, missingCG=sorted(set(grid) - reached),
                missingMusic=sorted(set(tracks) - reached), taskCalls=calls)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--common", type=Path, default=Path("D:/SteamLibrary/steamapps/common"))
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    for name in ("AIR", "Kanon"):
        result = audit(name, args.common / name / "files")
        path = EVIDENCE / name / "gallery.json"
        if args.write:
            path.write_bytes((json.dumps(result, ensure_ascii=False, indent=2) + "\n").encode())
        elif result != json.loads(path.read_bytes()):
            raise ValueError(f"Stale gallery evidence for {name}")
        print(name, len(result["grid"]), result["missingCG"], result["missingMusic"],
              digest(json.dumps(result["raw"], sort_keys=True).encode()))
