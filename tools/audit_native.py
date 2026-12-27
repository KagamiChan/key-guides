"""Cross-check local native dispatch tables against the pinned story streams."""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re
from struct import unpack_from

from audit_gallery import EVIDENCE, reached_commands, task_call
from pak_search import SKIP
from steam_records import TEST, archive_entries, decode, scenes

ROOT = Path(__file__).resolve().parents[1]
# SHA-256, primary map and table, secondary table, signed reader, trophy setter.
PROFILES = {
    "AIR": ("e7376a5c3cd688d43b1c75d4f76d6b544f975f3f07556fca16cc9bdd904eeaa1",
            0x18F2F0, 0x18F260, 0x1980E0, 0x1B2450, 0x2D4010),
    "Kanon": ("489539ed9e2a1c6423d5ad4237af3906ef2e4b4769f08b93690e8054946b0b85",
              0x18B6D4, 0x18B644, 0x194354, 0x1ABCF0, 0x2CE7D0),
}


def check_call(image, site, target):
    if image[site] != 0xE8 or site + 5 + unpack_from("<i", image, site + 1)[0] != target:
        raise ValueError(f"Expected call at {site:#x} to {target:#x}")


def check_air(image):
    # After the 26021 gate, subtract 0x79 and fall through on a difference of 0x10.
    check_call(image, 0x2F7538, 0x1041F0)
    handler = 0x2F755A
    if (image[0x2F7533:0x2F7538] != bytes.fromhex("ba a5 65 00 00")
            or image[0x2F753D:handler] != bytes.fromhex(
                "85 c0 0f 85 6e 03 00 00 8b 4b 28 83 e9 79 0f 84 0e 03 00 00 83 f9 10 0f 85 59 03 00 00")
            or image[handler:handler + 7] != bytes.fromhex("48 8b 8b 50 01 00 00")):
        raise ValueError("AIR: unexpected 0x89 dispatch")

    # Chapter count starts at one. Only this selector compares the override to EDI.
    if (image[0x312D2E:0x312D33] != bytes.fromhex("bf 01 00 00 00")
            or image[0x312D53:0x312D5B] != bytes.fromhex("39 3d 2b a8 26 00 74 7e")
            or image[0x312DD9:0x312DE5] != bytes.fromhex("bf 04 00 00 00 41 89 be 28 b8 00 00")
            or image[0x323250:0x323254] != bytes.fromhex("48 83 ec 28")):
        raise ValueError("AIR: unexpected title selector")
    # The chapter selector loads RCX between the register ID and the getter call.
    for sites, distance in [((0x312D46, 0x312D6E, 0x312D91, 0x312DAD, 0x312DC9), 12),
                            ((0x323267, 0x32328D, 0x3232B3, 0x3232CF, 0x3232EB), 5)]:
        for site, register in zip(sites, (12077, 12076, 12073, 12074, 12075)):
            if unpack_from("<BI", image, site - distance) != (0xBA, register):
                raise ValueError(f"AIR: unexpected selector register at {site:#x}")
            check_call(image, site, 0x1041F0)
    print("AIR verified 0x89 dispatch ->", hex(handler), "and selector reads at 0x312d2e / 0x323250")
    return handler


def validate_task_calls(game, recorded, extracted):
    if json.dumps(recorded, sort_keys=True) != json.dumps(extracted, sort_keys=True):
        raise ValueError(f"{game}: gallery taskCalls differ from _task and story records")


def audit(game, exe, pak):
    digest, index, primary, secondary, reader, setter = PROFILES[game]
    vm = json.loads((ROOT / "data/source" / game / "vm.json").read_bytes())
    if sha256(exe).hexdigest() != digest:
        raise ValueError(f"{game}: unknown executable")
    if sha256(pak).hexdigest() != vm["sha256"]:
        raise ValueError(f"{game}: unknown SCRIPT.PAK")

    # Both pinned .text sections start at RVA 0x1000 and file offset 0x400.
    image = bytes(0xC00) + exe

    def target(table, key):
        return unpack_from("<I", image, table + key * 4)[0]

    counts = Counter()
    markers = []
    auxiliary = {k: v for k, v in archive_entries(pak) if k in ("_task", "_varnum")}
    tasks = auxiliary["_task"].split(b"\0")
    calls = []
    guards = set()
    for scene, chunk in scenes(pak):
        for pc, (op, raw, after) in decode(chunk).items():
            if op == TEST:
                register = int(re.match(rb"\(#(\d+)", raw[8:])[1])
                if register >= 24000:
                    guards.add(register)
            if op not in SKIP:
                continue
            counts[hex(op)] += 1
            if op & 255 == 0x7A:
                offset = 4 + 2 * (op >> 8 & 3).bit_count()
                markers.append([scene, pc, unpack_from("<h", raw, offset)[0]])
            elif op & 255 == 0x7C:
                call = task_call(tasks, scene, pc, op, raw, after)
                if call:
                    if call["task"].encode() + b"\0" not in exe:
                        raise ValueError(f"{game}: missing task name {call['task']}")
                    calls.append(call)
    gallery = json.loads((EVIDENCE / game / "gallery.json").read_bytes())
    validate_task_calls(game, gallery["taskCalls"], calls)
    if counts != vm["assumed_inert"] or markers != vm["markers"]:
        raise ValueError(f"{game}: skipped records or signed trophy operands differ")

    handler = target(secondary, 0x7A - 26)
    # xor edx,edx / mov rcx,[rsp+70h] / call reader / mov edx,eax /
    # lea rcx,[rip+disp32] / call setter. No arithmetic on the returned ID.
    if (image[handler:handler + 8] != bytes.fromhex("33 d2 48 8b 4c 24 70 e8")
            or handler + 12 + unpack_from("<i", image, handler + 8)[0] != reader
            or image[handler + 12:handler + 17] != bytes.fromhex("8b d0 48 8d 0d")
            or image[handler + 21] != 0xE8
            or handler + 26 + unpack_from("<i", image, handler + 22)[0] != setter):
        raise ValueError(f"{game}: unexpected trophy call sequence")
    special_handler = check_air(image) if game == "AIR" else None
    requests = ((0x6E9FA, 13), (0x83E3A, 14)) if game == "AIR" else ((0x6C1BC, 12), (0x81282, 13))
    for label, (site, award) in zip(("GALLERY", "MUSIC"), requests):
        # Signed percentage == 100, mov edx,award, lea rcx,[rip+disp32], call setter.
        if (image[site - 20:site - 12] != bytes.fromhex("99 f7 f9 83 f8 64 75 11")
                or unpack_from("<BI", image, site - 12) != (0xBA, award)
                or image[site - 7:site - 4] != bytes.fromhex("48 8d 0d")):
            raise ValueError(f"{game}: unexpected {label} request at {site:#x}")
        check_call(image, site, setter)
        print(game, label, award, hex(site), "->", hex(setter))
    # The initializer stores N at +0xE18. The completion loop checks entries
    # 1..N-1 and loads the first entry's name at +8 on success.
    initializer = 0x2D3C70 if game == "AIR" else 0x2CE430
    key_format = "ACHIEVEMENT_%03d"
    gallery_id, music_id = (award for _, award in requests)
    story_ids = sorted(m[2] for m in markers)
    if (key_format.encode() + b"\0" not in exe
            or image[initializer + 67:initializer + 73] != bytes.fromhex("c7 86 18 0e 00 00")
            or unpack_from("<I", image, initializer + 73)[0] != music_id + 1
            or bytes.fromhex("bd 01 00 00 00") not in image[setter:setter + 96]
            or bytes.fromhex("48 8b 83 10 0e 00 00 48 8b 78 08") not in image[setter:setter + 224]
            or story_ids != list(range(1, gallery_id)) or music_id != gallery_id + 1):
        raise ValueError(f"{game}: unexpected trophy mapping")
    print(game, counts.total(), "records,", len(calls), "verified taskCalls. Table RVAs are candidates.")
    print("record  count  primary  game-specific  secondary")
    for name in sorted(counts, key=lambda key: int(key, 16)):
        code = int(name, 16) & 255
        first = hex(target(primary, image[index + code + 1])) if code <= 126 else "-"
        # Only AIR's 0x89 matches a game-specific case among the skipped codes.
        special = hex(special_handler) if special_handler and code == 0x89 else "-"
        last = hex(target(secondary, code - 26)) if 26 <= code <= 134 else "-"
        print(f"{name:6} {counts[name]:6} {first:9} {special:14} {last}")
    print("TROPHY", hex(handler), "->", hex(setter), story_ids)
    bits, octets, words, dwords = unpack_from("<4h", auxiliary["_varnum"], 12)
    # A zero-length leading block, four sized arrays, then two sized bitmaps.
    cg = 4 + 4 * 4 + (bits + 7) // 8 + octets + 2 * words + 4 * dwords + 4
    music = cg + 250 + 4
    print(f"Decoded system stream: varS1@8 ({bits} bits), CG@{cg}, music@{music}")
    reached = reached_commands(pak, calls)
    for call in calls:
        print(f"{call['scene']}+{call['pc']} {call['task']} args={call['args']}",
              "model witness" if call in reached else "no model witness")
    return {
        "game": game, "build": vm["build"], "exeSha256": digest, "archiveSha256": vm["sha256"],
        "rvas": {
            "opcode89": special_handler, "selectors": [0x312D2E, 0x323250] if special_handler else [],
            "opcode17A": handler, "setter": setter, "initializer": initializer,
            "gallery": requests[0][0], "music": requests[1][0],
        },
        "trophies": {"format": key_format, "story": story_ids, "gallery": gallery_id,
                     "music": music_id, "completion": 0},
        "taskCalls": calls,
        "systemDataOffsets": {"varS1": 8, "cg": cg, "music": music},
        "callbackGuardIds": sorted(guards),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binaries", type=Path, help="Directory with AIR..exe and Kanon..exe")
    parser.add_argument("--common", type=Path, default=Path("D:/SteamLibrary/steamapps/common"))
    parser.add_argument("--write", action="store_true", help="Regenerate native.json for both games")
    args = parser.parse_args()
    print("Automated static binary and story checks with symbolic model witnesses.")
    print("One-off Unicorn probes in docs/native-runtime.md are not run here.")
    reports = [audit(name, (args.binaries / f"{name}..exe").read_bytes(),
                     (args.common / name / "files/SCRIPT.PAK").read_bytes()) for name in PROFILES]
    if args.write:
        for report in reports:
            path = EVIDENCE / report["game"] / "native.json"
            path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n")
