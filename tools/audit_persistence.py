"""Audit the pinned PAKs and check literal identifiers in the installed executable offline."""
import argparse
from collections import Counter, defaultdict
from hashlib import sha256
import json
from pathlib import Path
import re
from struct import unpack_from

from extract_source import SOURCE, extract
from pak_search import ADD, CALL, COPY, EXIT, SET, SUB, TEST, TRANSFER
from steam_records import archive_entries, decode

EVIDENCE = SOURCE.parent / "evidence"
MARKER = 0x17A


def variables(chunk):
    pos = 0
    while pos < len(chunk):
        slot, = unpack_from("<H", chunk, pos)
        pos = chunk.index(0, pos + 2) + 1
        yield slot


def marker_tail(records, pc):
    op, raw, after = records[pc]
    mid, _, end = records[after]
    if (op, after - pc, mid, end - after, records[end][0]) != (MARKER, 8, 0x16B, 6, EXIT):
        raise ValueError(f"Unexpected marker tail at {pc}")
    return unpack_from("<H", raw, 6)[0], end


def audit(game, folder):
    data = (folder / "SCRIPT.PAK").read_bytes()
    param = (folder / "PARAM.PAK").read_bytes()
    files = extract(game, data)
    for name, value in files.items():
        if json.loads(json.dumps(value)) != json.loads((SOURCE / game / f"{name}.json").read_bytes()):
            raise ValueError(f"Stale source {game}/{name}")
    vm = files["vm"]
    roots = sorted({e["scene"] for e in files["graph"]["entries"]})
    directory = dict(archive_entries(data))
    slots = sorted(k for k in variables(directory["_varname"]) if 12000 <= k < 13000)
    aux, signals, markers, transfers = {}, defaultdict(list), [], []
    writes, tests, copies = [], [], []
    for scene, chunk in directory.items():
        system = scene.startswith("_")
        if system and not scene.startswith(("_varset_", "_arflag", "_colorbg")):
            continue
        records = decode(chunk)
        if system:
            scene = scene.split("_varset_")[0] or "_varset"
            aux[scene] = Counter(hex(op) for op, _, _ in records.values())
        for pc, (op, raw, after) in records.items():
            site = f"{scene}+{pc}"
            if op == MARKER:
                number, end = marker_tail(records, pc)
                markers.append([scene, pc, number, end])
            elif op in (0x17B, 0x17C, 0x182, 0x377, 0x37C, 0x318) or (system and op == EXIT):
                signals[hex(op)].append(site)
            elif op in (1, SET, ADD, SUB):
                k, = unpack_from("<H", raw, 4 if op == 1 else 6)
                if 12000 <= k < 13000 or (game == "AIR" and k in (19, 61)):
                    if op != SET:
                        raise ValueError(f"Unexpected write at {site}")
                    writes.append([site, k, unpack_from("<h", raw, 8)[0]])
            elif op == TEST:
                k = int(re.match(rb"\(#(\d+)", raw[8:])[1])
                if k >= 12000 or (game == "AIR" and k in (19, 61)):
                    tests.append([site, k])
            elif op == COPY:
                copies.append([site, unpack_from("<H", raw, 6)[0], int(raw[11:-1])])
            elif op in (TRANSFER, CALL):
                dest = (raw[8:-1] if op == TRANSFER else raw[10:-5]).decode("ascii")
                if dest in roots:
                    transfers.append([site, dest])
    if [m[:3] for m in markers] != vm["markers"]:
        raise ValueError("Marker inventory mismatch")
    catalog = json.loads((EVIDENCE / game / "catalog.json").read_bytes())
    # Passive string evidence only. A format string neither identifies its
    # numeric argument nor witnesses a Steamworks call.
    exe = (folder.parent / (game + ".exe")).read_bytes()
    lower = exe.lower()
    literals = [*roots, "ACHIEVEMENT_%03d"]
    binary = dict(sha256=sha256(exe).hexdigest(),
                  asciiOffsets={name: lower.index(name.lower().encode()) for name in literals
                                if name.lower().encode() in lower})

    def present(text):
        return any(text.encode(enc) in archive for enc in ("utf-8", "utf-16le")
                   for archive in (data, param))

    titles = {a["apiKey"]: [lang for lang, text in a["title"].items() if present(text)]
              for a in catalog}
    return dict(build=vm["build"], sha256=vm["sha256"], roots=roots, incomingCallsOrTransfers=transfers,
                namedSlots=slots, writes=writes, tests=tests, copies=copies, markers=markers,
                auxiliaryOpcodes=aux, otherSignals=signals,
                param=dict(sha256=sha256(param).hexdigest(), entries=list(dict(archive_entries(param)))),
                executable=binary,
                literalKeys=[a["apiKey"] for a in catalog if present(a["apiKey"]) or
                             any(a["apiKey"].encode(enc) in exe for enc in ("utf-8", "utf-16le"))],
                literalTitleHits={key: langs for key, langs in titles.items() if langs},
                grants=[], gaps=["titleAdmission", "nativeReset", "diskPersistence", "reloadPrecedence",
                                 "opaqueOpcodeEffects", "steamGrant", "galleryMusicCompletion"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--common", type=Path, default=Path("D:/SteamLibrary/steamapps/common"))
    parser.add_argument("--write", action="store_true", help="Refresh only the evidence inventories")
    args = parser.parse_args()
    for game in ("AIR", "Kanon"):
        result = audit(game, args.common / game / "files")
        path = EVIDENCE / game / "persistence.json"
        if args.write:
            path.write_bytes((json.dumps(result, indent=2, sort_keys=True) + "\n").encode())
        elif json.loads(path.read_bytes()) != result:
            raise ValueError(f"Stale inventory {path}")
        print(game, "four source files match,", len(result["markers"]), "marker tails,",
              len(result["copies"]), "copies, literal keys", result["literalKeys"],
              "title matches", result["literalTitleHits"])


if __name__ == "__main__":
    main()
