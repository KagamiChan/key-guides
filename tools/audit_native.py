"""Cross-check local native dispatch tables against the pinned story streams."""
import argparse
from collections import Counter, defaultdict
from hashlib import sha256
import json
from pathlib import Path
import re
from struct import unpack_from

from audit_gallery import EVIDENCE, reached_commands, task_call
from pak_search import SKIP
from steam_records import JUMPS, TEST, archive_entries, decode, scenes, target as jump_target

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


def callback_evidence(game, image, pak):
    """Extract only instruction coordinates, scalar operands and record extents."""
    air = game == "AIR"
    field, helper, end = ((0xC03C18, 0x8BF90, 0x44E854) if air else
                          (0xBED6D8, 0x899E0, 0x44C458))
    stores, calls = [], []
    # MOV [RIP+disp32], r32/imm32. Include the immediate in next RIP.
    for match in re.finditer(rb"(?=\x89[\x05\x0d\x15\x1d\x25\x2d\x35\x3d]|\xc7\x05)", image[:end]):
        pc = match.start()
        imm = image[pc] == 0xC7
        if pc + (10 if imm else 6) + unpack_from("<i", image, pc + 2)[0] == field:
            stores.append(pc - (not imm and image[pc - 1] == 0x44))
    for match in re.finditer(rb"\xe8", image[:end]):
        pc = match.start()
        if pc + 5 + unpack_from("<i", image, pc + 1)[0] == helper:
            calls.append(pc)
    if air:
        check_call(image, 0x2F3E15, 0x95240)
        getters = [(0x9546E, 7, field)]
    else:
        getters = [(0x2ED5FB, 6, field), (0x2ED5E9, 10, 0xF3AFE8)]
        if unpack_from("<I", image, 0x2ED5EF)[0] != 100001:
            raise ValueError("Unexpected audio comparison")
    for pc, size, addr in getters:
        if pc + size + unpack_from("<i", image, pc + 2)[0] != addr:
            raise ValueError("Unexpected getter target")
    audio = []
    layout = []
    if not air:
        # Current and pending instances of the same 0x148-byte record.
        for pc, prefix in [(0x155663, "488981"), (0x1546CA, "8986"), (0x154D88, "4489be")]:
            if not image.startswith(bytes.fromhex(prefix + "e8000000"), pc):
                raise ValueError("Unexpected audio store")
            audio.append(pc)
        base = 0x191EF2 + unpack_from("<i", image, 0x191EEE)[0]
        current = unpack_from("<I", image, 0x1546CC)[0]
        pending = unpack_from("<I", image, 0x1546C6)[0]
        if (base + current != 0xF3AFE8 or pending - current != 0x148
                or image[0x1546C4:0x1546C6] != b"\x8b\x86"
                or image[0x2ED5F3:0x2ED5F6] != bytes.fromhex("0f94c0")
                or image[0x152357:0x15235D] != bytes.fromhex("899f30020000")):
            raise ValueError("Unexpected music object or getter")
        layout = [base, current, pending, 100001]
        for pc, target in [(0x151DE6, 0x155610), (0x151DF2, 0x155610), (0x154772, 0x155610),
                           (0x191F92, 0x98740), (0xA4E66, 0x152090), (0x98A3D, 0x152610)]:
            check_call(image, pc, target)
    tests, before, resets, tracks = [], [], [], []
    for scene, chunk in scenes(pak):
        previous = None
        records = decode(chunk)
        incoming = defaultdict(list)
        for pc, (op, raw, after) in records.items():
            if op not in JUMPS:
                incoming[after].append(pc)
            if op in JUMPS or op == TEST:
                incoming[jump_target(raw)].append(pc)
        for pc, (op, raw, after) in records.items():
            if op == TEST and re.match(rb"\(#24\d{3}", raw[8:]):
                key, cmp, value = re.fullmatch(rb"\(#(\d+)(!=|==)(\d+)\)\0", raw[8:-4]).groups()
                tests.append([scene, pc, op, [int(key), cmp.decode(), int(value),
                              jump_target(raw)], after])
                before.append(previous)
            if op == 0x134:
                resets.append([scene, pc, unpack_from("<b", raw, 6)[0]])
            if op == TEST and raw[8:].startswith(b"(#24006"):
                # Local predecessor closure, stopping at the first music command per path.
                pending, seen = [pc], set()
                while pending:
                    cursor = pending.pop()
                    if cursor in seen:
                        continue
                    seen.add(cursor)
                    code, record, _ = records[cursor]
                    if code & 255 == 0x6B:
                        if code != 0x16B:
                            raise ValueError("Unexpected music record")
                        tracks.append([scene, cursor, unpack_from("<I", record, 6)[0]])
                    else:
                        pending.extend(incoming[cursor])
            previous = [scene, pc, op, after]
    return dict(field=field, reads=[pc for pc, _, _ in getters], stores=stores,
                calls=calls, audioLayout=layout, audioStores=audio, tests=tests, preceding=before,
                operands134=resets, tracks=sorted(tracks))


def opaque_report(game, image, auxiliary, counts, indexed, pairs):
    air = game == "AIR"
    reader = PROFILES[game][4]
    for site in ([0x18DB8D, 0x18DB9B, 0x18DBDE] if air else [0x18A099, 0x18A0A7, 0x18A0F2]):
        check_call(image, site, reader)
    load, compare = (0x876FA, 0x18DBC0) if air else (0x84B3A, 0x18A0BF)

    def relative(site):
        return site + 6 + unpack_from("<i", image, site + 2)[0]

    if (image[load:load + 2] != bytes.fromhex("89 05")
            or image[compare:compare + 2] != bytes.fromhex("3b 0d")
            or relative(load) != relative(compare)):
        raise ValueError("Indexed bound differs from _varnum loader")
    loads = ([(0x18DBE8, "49 8b 95"), (0x18DBFC, "49 8b 8d")] if air else
             [(0x18A110, "4d 8b 85"), (0x18A13A, "49 8b 85")])
    bases = []
    for site, opcode in loads:
        if image[site:site + 3] != bytes.fromhex(opcode):
            raise ValueError(f"Unexpected indexed base load at {site:#x}")
        bases.append(unpack_from("<I", image, site + 3)[0])
    reads, clears, child = [], [], None
    if air:
        for site, call in [(0x2F7533, 0x2F7538), (0x2F7569, 0x2F7573),
                           (0x2F7582, 0x2F7589), (0x2F759F, 0x2F75A4), (0x2F76F3, 0x2F76F8)]:
            check_call(image, call, 0x1041F0)
            if image[site] != 0xBA:
                raise ValueError(f"Expected register ID in EDX at {site:#x}")
            reads.append(unpack_from("<I", image, site + 1)[0])
        for call in [0x2F7824, 0x2F7848]:
            check_call(image, call, 0x104690)
            if image[call-8:call-4] != bytes.fromhex("45 33 c0 ba"):
                raise ValueError("Expected zero setter")
            clears.append(unpack_from("<I", image, call - 4)[0])
        for site, target in [(0x190129, 0x180100), (0x1901D8, 0x180100),
                             (0x180155, 0x180390), (0x1801B3, 0x43D530),
                             (0x181F5F, 0x43D530), (0x19022B, 0x15B550),
                             (0x19761C, 0x15B550)]:
            check_call(image, site, target)
        # LEA RCX at both setup and fetch sites, then the saved/restored
        # pointer and the two memcpy operands (RCX destination, RDX source).
        objects = (0x190122, 0x190143, 0x1901D1, 0x1901E0)
        if any(image[site:site + 3] != bytes.fromhex("48 8d 0d") for site in objects):
            raise ValueError("Expected child object in RCX")
        if (image[0x18019F:0x1801A1] != bytes.fromhex("41 b8")
                or image[0x1801A5:0x1801A8] != bytes.fromhex("49 8b 8d")
                or image[0x1801AC:0x1801AF] != bytes.fromhex("48 8b 97")
                or image[0x18012B:0x18012E] != bytes.fromhex("4c 8b b9")
                or image[0x180164:0x180167] != bytes.fromhex("4d 89 bd")
                or image[0x1801C5:0x1801C8] != bytes.fromhex("4c 89 28")):
            raise ValueError("Unexpected child pointer preservation")
        child = dict(
            objects=[relative(site + 1) for site in objects],
            offsets=[unpack_from("<I", image, site + 3)[0]
                     for site in (0x18012B, 0x180164, 0x1801A5, 0x1801AC)],
            copyBytes=unpack_from("<I", image, 0x1801A1)[0],
            copyBases=[(image[site] & 1) * 8 + (image[site + 2] & 7)
                       for site in (0x1801A5, 0x1801AC)],
            setters=[site + 5 + unpack_from("<i", image, site + 1)[0]
                     for site in (0x19022B, 0x19761C)])
    return dict(counts=counts, indexed=indexed, pairs=pairs, bases=bases,
                bound=unpack_from("<h", auxiliary["_varnum"], 32)[0],
                reads=reads, clears=clears, child=child)


def admission_evidence(game, image, pak):
    def u32(pc):
        return unpack_from("<I", image, pc)[0]

    def rip(pc, length=7, displacement=3):
        return pc + length + unpack_from("<i", image, pc + displacement)[0]

    names = [name for name, _ in scenes(pak)]
    if game == "AIR":
        # .rdata has a 0x1200 RVA bias, versus 0xC00 for .text.
        sites = [0x312D46, 0x312D6E, 0x312D91, 0x312DAD, 0x312DC9]
        strings = [rip(pc) for pc in (0x3132FC, 0x31330A, 0x313318, 0x313326)]
        starts = [image[rva - 0x600:rva - 0x600 + 8].removesuffix(b"\0").decode("ascii")
                  for rva in strings]
        if not set(starts) <= set(names):
            raise ValueError("Unknown AIR start")
        for pc, target in [(0x6DAB6, 0x1041F0), (0x313511, 0x24590),
                           (0x313F75, 0x238CF0), (0x314272, 0x22420)]:
            check_call(image, pc, target)
        return dict(registers=[u32(pc - 11) for pc in sites], strings=strings, starts=starts,
                    counts=[u32(pc + 1) for pc in (0x312D2E, 0x312DD2, 0x312D77, 0x312DD9)],
                    field=u32(0x312DE1), overrides=[rip(0x312D53, 6, 2), rip(0x6DABF, 7, 2)],
                    gallery=[u32(0x6DAB2), image[0x6DAC5], u32(0x6DA9F), u32(0x6DACE)],
                    extras=[rip(0x31EA46), rip(0x31EB30)])

    for pc, target in [(0x31A132, 0x3174D0), (0x317CBA, 0x224E90), (0x318397, 0x224E90),
                       (0x3181CF, 0x3158F0), (0x3185C0, 0x3158F0), (0x31562C, 0x235720),
                       (0x317CF5, 0xCBC60), (0x31BC0F, 0x23EB0), (0x31BC29, 0x1F5B40)]:
        check_call(image, pc, target)
    sites = [0x317DEF, 0x317ECF, 0x317FAC, 0x31808C, 0x318169, 0x31847D, 0x31855A]
    for pc in sites:
        check_call(image, pc, 0x315410)
    # Kanon .rdata RVA bias is 0x1600. Vtable slot 12 is the title update.
    table = rip(0x31663B)
    update = unpack_from("<Q", image, table - 0xA00 + 12 * 8)[0] - 0x140000000
    # EDX comes from +0x448 (payload +8), not the adjacent +0x44C sentinel.
    if image[0x317511:0x317514] != bytes.fromhex("45 33 ed"):
        raise ValueError("Unexpected title zero register")
    args = []
    for pc in (0x317D91, 0x317E6E, 0x317F4E, 0x31802B, 0x31810B, 0x31841F, 0x3184FC):
        if image[pc:pc + 3] == bytes.fromhex("44 89 ad"):
            args.append(0)
        elif image[pc:pc + 2] == bytes.fromhex("c7 85"):
            args.append(u32(pc + 6))
        else:
            raise ValueError(f"Unexpected descriptor argument at {pc:#x}")
    return dict(args=args, title=[rip(0x2CFF13), table, update], spans=[u32(0x31817D), u32(0x31856E)],
                stride=u32(0x315ACD), offsets=[u32(pc - 4) for pc in sites],
                targets=[rip(pc) for pc in (0x317D10, 0x317E08, 0x317EE8, 0x317FC5,
                                             0x3180A5, 0x3183B2, 0x318496)],
                items=[image[0x31544A], image[0x235E2C], image[0x235E2D]],
                page=[u32(0x23B40D), u32(0x23B41F), u32(0x23B4DC)],
                dispatch=[rip(0x31B935), image[0x31BD46], image[0x31BD4B]],
                resource=u32(0x317CE3), first=names[0])


def audit(game, exe, pak):
    digest, index, primary, secondary, reader, setter = PROFILES[game]
    vm = json.loads((ROOT / "data/source" / game / "vm.json").read_bytes())
    if sha256(exe).hexdigest() != digest:
        raise ValueError(f"{game}: unknown executable")
    if sha256(pak).hexdigest() != vm["sha256"]:
        raise ValueError(f"{game}: unknown SCRIPT.PAK")

    # Both pinned .text sections start at RVA 0x1000 and file offset 0x400.
    image = bytes(0xC00) + exe

    callbacks = callback_evidence(game, image, pak)

    def target(table, key):
        return unpack_from("<I", image, table + key * 4)[0]

    counts = Counter()
    indexed = []
    pairs = 0
    markers = []
    auxiliary = {k: v for k, v in archive_entries(pak) if k in ("_task", "_varnum")}
    tasks = auxiliary["_task"].split(b"\0")
    calls = []
    guards = set()
    for scene, chunk in scenes(pak):
        previous = None
        for pc, (op, raw, after) in decode(chunk).items():
            if op == 0x10B:
                # Skip the optional header word. Preserve all signed operands in order.
                indexed.append(list(unpack_from("<" + ("3h" if game == "AIR" else "5h"), raw, 6)))
                if len(raw) != 6 + 2 * len(indexed[-1]):
                    raise ValueError("Unexpected indexed record length")
            if op == 0x89 and previous == 0x13E and len(raw) == 4:
                pairs += 1
            previous = op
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
        # 0x79 is absent from both story inventories.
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
    return opaque_report(game, image, auxiliary, counts, indexed, pairs), {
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
    }, callbacks, admission_evidence(game, image, pak)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binaries", type=Path, help="Directory with AIR..exe and Kanon..exe")
    parser.add_argument("--common", type=Path, default=Path("D:/SteamLibrary/steamapps/common"))
    parser.add_argument("--write", action="store_true", help="Regenerate admission.json, callbacks.json, native.json and opaque.json for both games")
    args = parser.parse_args()
    print("Automated static binary and story checks with symbolic model witnesses.")
    print("One-off Unicorn probes in docs/native-runtime.md are not run here.")
    reports = [audit(name, (args.binaries / f"{name}..exe").read_bytes(),
                     (args.common / name / "files/SCRIPT.PAK").read_bytes()) for name in PROFILES]
    for opaque, report, callbacks, admission in reports:
        # Lean Json.compress emits object keys in descending order.
        files = {
            "admission.json": json.dumps(dict(sorted(admission.items(), reverse=True)), separators=(",", ":")),
            "native.json": json.dumps(report, indent=2),
            "opaque.json": json.dumps(opaque, sort_keys=True, separators=(",", ":")),
            "callbacks.json": json.dumps(callbacks, separators=(",", ":")),
        }
        for filename, content in files.items():
            path = EVIDENCE / report["game"] / filename
            data = (content + "\n").encode("utf-8")
            if args.write:
                path.write_bytes(data)
            elif path.read_bytes() != data:
                raise ValueError(f"{path}: evidence mismatch")
