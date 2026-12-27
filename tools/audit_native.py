"""Cross-check local native dispatch tables against the pinned story streams."""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
from struct import unpack_from

from audit_gallery import reached_commands
from pak_search import SKIP
from steam_records import archive_entries, decode, scenes

ROOT = Path(__file__).resolve().parents[1]
# SHA-256, primary map and table, secondary table, signed reader, trophy setter.
PROFILES = {
    "AIR": ("e7376a5c3cd688d43b1c75d4f76d6b544f975f3f07556fca16cc9bdd904eeaa1",
            0x18F2F0, 0x18F260, 0x1980E0, 0x1B2450, 0x2D4010),
    "Kanon": ("489539ed9e2a1c6423d5ad4237af3906ef2e4b4769f08b93690e8054946b0b85",
              0x18B6D4, 0x18B644, 0x194354, 0x1ABCF0, 0x2CE7D0),
}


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
    for scene, chunk in scenes(pak):
        for pc, (op, raw, after) in decode(chunk).items():
            if op not in SKIP:
                continue
            counts[hex(op)] += 1
            offset = 4 + 2 * (op >> 8 & 3).bit_count()
            if op & 255 == 0x7A:
                markers.append([scene, pc, unpack_from("<h", raw, offset)[0]])
            elif op & 255 == 0x7C:
                key, = unpack_from("<h", raw, offset)
                if not 1 <= key <= len(tasks) or not tasks[key - 1]:
                    raise ValueError(f"{game}: invalid task at {scene}+{pc}")
                task = tasks[key - 1]
                if task in (b"task::EventScroll", b"task::EndRoll900", b"task::EndRoll995",
                            b"task::Kanon_EndRoll"):
                    if task + b"\0" not in exe:
                        raise ValueError(f"{game}: missing task name {task!r}")
                    arg, = unpack_from("<h", raw, offset + 2)
                    calls.append(dict(scene=scene, pc=pc, after=after, task=task.decode(), arg=arg))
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
    print(game, counts.total(), "records. RVAs are candidates, not execution traces.")
    print("record  count  primary  game-specific  secondary")
    for name in sorted(counts, key=lambda key: int(key, 16)):
        code = int(name, 16) & 255
        first = hex(target(primary, image[index + code + 1])) if code <= 126 else "-"
        # Only AIR's 0x89 matches a game-specific case among the skipped codes.
        special = "0x2f755a" if game == "AIR" and code == 0x89 else "-"
        last = hex(target(secondary, code - 26)) if 26 <= code <= 134 else "-"
        print(f"{name:6} {counts[name]:6} {first:9} {special:14} {last}")
    print("TROPHY", hex(handler), "->", hex(setter), sorted(m[2] for m in markers))
    bits, octets, words, dwords = unpack_from("<4h", auxiliary["_varnum"], 12)
    # A zero-length leading block, four sized arrays, then two sized bitmaps.
    cg = 4 + 4 * 4 + (bits + 7) // 8 + octets + 2 * words + 4 * dwords + 4
    print(f"Decoded system stream: varS1@8 ({bits} bits), CG@{cg}, music@{cg + 250 + 4}")
    reached = reached_commands(pak, calls)
    for call in calls:
        print(f"{call['scene']}+{call['pc']} {call['task']} arg0={call['arg']}",
              "model witness" if call in reached else "no model witness")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binaries", type=Path, help="Directory with AIR..exe and Kanon..exe")
    parser.add_argument("--common", type=Path, default=Path("D:/SteamLibrary/steamapps/common"))
    args = parser.parse_args()
    for name in PROFILES:
        audit(name, (args.binaries / f"{name}..exe").read_bytes(),
              (args.common / name / "files/SCRIPT.PAK").read_bytes())
