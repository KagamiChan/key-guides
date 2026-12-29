"""Cross-check local native dispatch tables against the pinned story streams."""
import argparse
from collections import Counter, defaultdict
from hashlib import sha256
import json
from pathlib import Path
import re
from struct import unpack_from

import audit_variants
from audit_gallery import EVIDENCE, audit as gallery_audit, collection_task, reached_commands, task_call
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


def achievement_report(game, image, handler, reader, setter, initializer, markers, requests):
    air = game == "AIR"
    end = 0x44E854 if air else 0x44C458
    calls = [m.start() for m in re.finditer(rb"[\xe8\xe9]", image[:end])
             if m.start() + 5 + unpack_from("<i", image, m.start() + 1)[0] == setter]
    if calls != [site for site, _ in requests] + [handler + 21]:
        raise ValueError(f"{game}: unexpected request callers")
    # The image padding maps .text only. Adjust .rdata separately.
    delta = 0x600 if air else 0xA00
    pointer = (0x140000000 + setter).to_bytes(8, "little")
    slots = [m.start() + delta for m in re.finditer(re.escape(pointer), image)]
    fmt = initializer + 0xBE + unpack_from("<i", image, initializer + 0xBA)[0]
    name = image[fmt - delta:fmt - delta + 16].decode("ascii")
    check_call(image, setter + 0x2E, setter + 0x120)
    for pc, code in [
        (reader + 0x60, "0f bf c1"),
        (setter + 9, "85 d2 78 26 3b 91 18 0e 00 00 7d 1e"),
        (setter + 0x33, "80 bb 1c 0e 00 00 00"),
        (setter + 0x99, "ff 50 30 42 80 bc 36 30 01 00 00 00 74 54"),
        (setter + 0xB0, "3b ab 18 0e 00 00 7c b8 80 bb 1c 0e 00 00 00"),
        (setter + 0xC6, "48 8b 78 08 74 2f"),
        (setter + 0xE2, "ff 50 38"), (setter + 0xF8, "ff 50 50"),
        (setter + 0x126, "80 b9 1c 0e 00 00 00"),
        (setter + 0x148, "ff 50 38"), (setter + 0x163, "48 ff 60 50"),
        (setter + 0x1C3, "c6 87 1c 0e 00 00 01"),
        (setter + 0x218, "ff 50 30"),
    ]:
        if not image.startswith(bytes.fromhex(code), pc):
            raise ValueError(f"{game}: unexpected achievement instruction at {pc:#x}")
    def operand(offset):
        return unpack_from("<I", image, setter + offset)[0]
    return dict(handler=handler, reader=reader, setter=setter, initializer=initializer,
                callers=calls, slots=slots, format=name, formatRva=fmt,
                markers=[[s, [pc, k]] for s, pc, k in markers],
                collections=requests, count=unpack_from("<I", image, initializer + 73)[0],
                ready=operand(0x35), output=operand(0x8C), stride=operand(0x22),
                first=operand(0x46), loop=setter + 0x70, callback=setter + 0x1C3,
                completion=(image[setter + 0xC9] - 8) // operand(0x22))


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


def retry_stores(air, image):
    # Locate EAX copies between VM fields, including stack reloads and
    # the task5 epilogue. Match the clear on either side of the copy.
    # Story handler blocks, shared tails, and Kanon task entries only.
    ranges = ([
        (0x18ED3A, 0x18EDAE), (0x18F3B0, 0x18F7D4), (0x1902E2, 0x190A41),
        (0x1924C5, 0x193555), (0x19430C, 0x194F52), (0x195914, 0x1966F0),
        (0x196DD0, 0x197240), (0x1979DB, 0x197B2D),
    ] if air else [
        (0x18B146, 0x18B1BA), (0x18B760, 0x18BB81), (0x18C6BF, 0x18CDF2),
        (0x18D5DB, 0x18D5ED), (0x18E86E, 0x18F940), (0x1906CC, 0x1915A6),
        (0x191C2E, 0x1929C4), (0x19308F, 0x1934F0), (0x193C6F, 0x193DB4),
        (0x355900, 0x35E000),
    ])
    zeros = ([(0x18CE8B, "33 f6"), (0x18F4CC, "45 33 e4")] if air else
             [(site, "33 f6") for site in (0x18938B, 0x18B87C, 0x3572BD)])
    for site, opcode in zeros:
        if not image.startswith(bytes.fromhex(opcode), site):
            raise ValueError(f"Missing zero source at {site:#x}")
    sites = []
    for start, end in ranges:
        for match in re.finditer(rb"(?:\x41)?\x89([\x41-\x43\x45-\x47])\x24", image[start:end]):
            site = start + match.start()
            base = match[1][0]
            rex = match[0][:-3]
            load = rex + bytes([0x8B, base, 0x20])
            before = image[site-16:site]
            if base == 0x43 and before.endswith(bytes.fromhex("488b4424708b4020488b5c2470")):
                load = before[-13:]
            elif base == 0x42 and before.endswith(bytes.fromhex("8b4220488b5c2448488b6c2450")):
                load = before[-13:]
            if not before.endswith(load):
                continue
            after = image[start + match.end():start + match.end() + 24]
            if site == 0x18BA98:  # Reload the VM into RAX.
                if not after.startswith(bytes.fromhex("488b442470")):
                    raise ValueError("Missing VM reload")
                after, base = after[5:], 0x40
            if site == 0x35730B:  # Two intervening ESI stores.
                if after[:2] != b"\x89\x35" or after[6:8] != b"\x89\x35":
                    raise ValueError("Unexpected task3 stores")
                after = after[12:]
            # Zero sources: immediate, SIL (both primary handlers and
            # Kanon secondary/tasks), R12B (AIR secondary).
            reg = 4 if air and site >= 0x18F3B0 else 6
            clears = (rex + bytes([0xC6, base + 64]) + b"\x20\x01\0\0\0",
                      bytes([0x40 + len(rex) + (4 if reg == 4 else 0),
                             0x88, base + 64 + 8 * reg]) + b"\x20\x01\0\0")
            if not (before[:-len(load)].endswith(clears) or after.startswith(clears)):
                raise ValueError(f"Missing retry clear at {site:#x}")
            sites.append(site)
    return sites


def task_report(game, image, tasks, calls, dispatch):
    air = game == "AIR"
    # Registration LEA and constructor vptr LEA, indexed by the one-based directory.
    sites = ({
        3: (0x2F52E3, 0x1E13F), 4: (0x2F5243, 0x1DF0F), 5: (0x2F5383, 0x1E36F),
        6: (0x2F5423, 0x361FA0), 7: (0x2F5563, 0x1E46F), 8: (0x2F54C3, 0x361FA0),
    } if air else {
        2: (0x2EF9A3, 0x1D71F), 3: (0x2EFA43, 0x1D82D), 4: (0x2EFAE3, 0x1D92F),
        5: (0x2EFB83, 0x1DA3D), 6: (0x2EFC23, 0x1DB3D), 7: (0x2EFCC3, 0x1DC3F),
        8: (0x2EFD63, 0x1DD2F), 9: (0x2EFE03, 0x1DE6F), 10: (0x2EFEA3, 0x1DF7D),
        12: (0x2EF7C3, 0x3511DF), 13: (0x2EF903, 0x1E0FF),
    })
    if set(sites) != {c["key"] for c in calls} or tasks[-1]:
        raise ValueError("Unexpected task directory or coverage")
    check_call(image, dispatch + 8, 0x1B21C0 if air else 0x1ABA60)
    check_call(image, dispatch + 58, 0x15F050 if air else 0x15B790)
    for load in ((0x197BE5, 0x197BFD) if air else (0x193E6A, 0x193E80)):
        if not image.startswith(bytes.fromhex("4c8b803001000041ffd0"), load):
            raise ValueError("Expected task +0x130 dispatch")
    shift = 0x600 if air else 0xA00  # .rdata relative to padded .text

    def rip(i, prefix):
        if image[i:i+3] != bytes.fromhex(prefix):
            raise ValueError(f"Unexpected task reference at {i:x}")
        return i + 7 + unpack_from("<i", image, i + 3)[0]

    handlers = []
    for key, (reg, ctor) in sites.items():
        name = rip(reg - (67 if not air and key == 12 else 60), "488d05") - shift
        obj = rip(reg, "4c8d05")
        if air and key in (6, 8):
            init = 0x1E524 if key == 6 else 0x1E544
            check_call(image, init + 7, 0x361F90)
            dest = rip(init, "488d0d")
        else:
            dest = rip(ctor + 7, "488905")
        if obj != dest or not image.startswith(tasks[key-1] + b"\0", name):
            raise ValueError(f"Task registration mismatch {key}")
        table = rip(ctor, "488d05")
        handlers.append([key, reg, table, *[
            unpack_from("<Q", image, table - shift + slot)[0] - 0x140000000
            for slot in (0x130, 0x60, 8, 0x68)]])
    signed = 0x35CF6E if air else 0x351CFE
    field, = unpack_from("<I", image, signed + (2 if air else 3))
    branch = image[signed + 7]
    stores = []
    for site in ((0x35CC17, 0x35CDCA, 0x35D359, 0x35D372, 0x35E6C1, 0x35F109,
                  0x35F22D, 0x35F399, 0x35F583, 0x35FBFE) if air else
                 (0x3515A1, 0x351864, 0x351981, 0x352132, 0x3534BF)):
        op, modrm, displacement, value = unpack_from("<BBIi", image, site + (image[site] == 0x41))
        if op != 0xC7 or modrm not in (0x83, 0x86, 0x87) or displacement != field:
            raise ValueError(f"Expected task state store at {site:x}")
        stores.append([site, value])
    if air:
        check_call(image, 0x3617BD, 0x361650)
        if (not image.startswith(bytes.fromhex("e92bd7dfff83f802"), 0x361810)
                or not image.startswith(bytes.fromhex("83f801"), 0x3617DE)):
            raise ValueError("Unexpected EventScroll control dispatch")
    # Last instruction of each +60 body, in directory-key order. RET has no target.
    tails = []
    for site in ((0x35FF57, 0x35EA6F, 0x36077A, 0x362AA4, 0x361F51, 0x362AA4) if air else
                 (0x3569B9, 0x358122, 0x35915C, 0x359FA3, 0x35A64E, 0x35B4AE,
                  0x35C7FA, 0x35D662, 0x35E873, 0x3554C2, 0x35F842)):
        opcode = image[site]
        if opcode == 0xC3:
            tails.append([site])
        elif opcode in (0xE9, 0xEB):
            size, fmt = (5, "<i") if opcode == 0xE9 else (2, "<b")
            tails.append([site, site + size + unpack_from(fmt, image, site + 1)[0]])
        else:
            raise ValueError(f"Unexpected worker tail at {site:x}")
    return dict(tails=tails, stores=stores, signed=[signed, field, branch], handlers=handlers, dispatch=dispatch,
                directory=[t.decode() for t in tasks[:-1]],
                calls=[dict(sorted(c.items(), reverse=True)) for c in calls])


def retry_report(game, image, counts, operands):
    air = game == "AIR"
    sites = retry_stores(air, image)
    reader = 0x1B24C0 if air else 0x1ABD60
    for call in ((0x18F55C, 0x1979E5) if air else (0x18B90A, 0x193C79)):
        check_call(image, call, reader)
    if image[reader+50:reader+53] != b"\x0f\xbe\x10":
        raise ValueError("Expected signed first byte")
    start, selector, counter = ((0x18ED3A, 0x50EA64, 0x158FF88) if air else
                                (0x18B146, 0x50BD88, 0x14D6ED8))

    def rip(offset, size, disp):
        return start + offset + size + unpack_from("<i", image, start + offset + disp)[0]

    if (rip(16, 7, 2) != selector or rip(42, 6, 2) != counter
            or rip(106, 6, 2) != counter or rip(25, 6, 2) != rip(72, 10, 2)
            or image[start+78:start+82] != bytes.fromhex("02 00 00 00")
            or image[start+104:start+106] != b"\xff\xc8"
            or image[start+112:start+116] != bytes.fromhex("85 c0 7e c0")):
        raise ValueError("Unexpected counter guard or mode write")
    compare = 0x18F56B if air else 0x18B919
    reset = 0x197AB2 if air else 0x193D39
    if (image[compare:compare+3] != bytes([0x83, 0xFF, 9 if air else 8])
            or image[reset:reset+4] != bytes.fromhex("83 ff 01 7c")):
        raise ValueError("Unexpected signed operand guards")
    for call, target in ([(0x18F573, 0x61100), (0x18F57C, 0x962C0), (0x18F6C2, 0x962C0),
                         (0x18F6D1, 0x1F3E40), (0x18F720, 0x1F3E40), (0x197B67, 0x15F050)]
                        if air else
                        [(0x18B921, 0x5E9F0), (0x18B92A, 0x93BD0), (0x18BA6B, 0x93BD0),
                         (0x18BA7A, 0x1EC950), (0x18BACA, 0x1EC950), (0x193DEE, 0x15B790)]):
        check_call(image, call, target)
    if not air:
        # Alternate entry paths converge on some of the same stores.
        for call in (0x355BBF, 0x357219, 0x3574C8, 0x358253, 0x359221, 0x3592A6,
                     0x35A0E9, 0x35A1E9, 0x35BB14, 0x35BC1F, 0x35A8EF, 0x35C9E9, 0x35DC1E):
            check_call(image, call, 0xC42A0)
        for call in (0x355A7C, 0x35A7AC, 0x35C87C):
            check_call(image, call, 0xC35B0)
        for call in (0x3572EF, 0x357383, 0x357417):
            check_call(image, call, 0x3D550)
        for call in (0x357453, 0x35A15B, 0x35BB86):
            check_call(image, call, 0x92EF0)
    codes = {0x18, 0x24, 0x29, 0x2B, 0x2D, 0x2E, 0x34, 0x35, 0x37,
             0x3A, 0x48, 0x4A, 0x6B, 0x6D, 0x71, 0x77, 0x7C}
    records = {op: n for op, n in counts.items() if int(op, 16) & 255 in codes}
    # Lean 4.16 Json.compress emits object keys in descending order.
    return dict(total=sum(records.values()) - records["0x134"], stores=sites,
                records=dict(sorted(records.items(), reverse=True)),
                operands={hex(op): sorted(operands[op].items(), reverse=True)
                          for op in (0x37, 0x137, 0x134)})


def exit_report(game, image, handler, sites, vm):
    load, consume, setter = ((0x182F8A, 0x18B630, 0x15E810) if game == "AIR"
                             else (0x17F51A, 0x187A70, 0x15AF50))
    # MOVSX for the first optional word, MOVZX for the second and two dword stores.
    if (image[load-25:load] != bytes.fromhex("0fbf01 4883c102 48898b30010000 89432c 32c0 41f6c002 741a")
            or image[load:load+24] != bytes.fromhex("0fb701 4883c102 48898b30010000 894344 894340 c6434801")):
        raise ValueError(f"{game}: unexpected EXIT header")
    gate, wrapper, cleanup = ((0x201606, 0x18F455, 0x1FE892) if game == "AIR"
                              else (0x1FA006, 0x18B805, 0x1F7252))
    if (image[gate:gate+12] != bytes.fromhex("81e100c00000 81f900800000")
            or image[wrapper:wrapper+10] != bytes.fromhex("894324 c6832001000000")):
        raise ValueError(f"{game}: unexpected EXIT group or wrapper retry")
    check_call(image, cleanup, consume)
    # Main VM mode range, alternate object call and common stop stores.
    retry = handler + 29 + unpack_from("<i", image, handler + 25)[0]
    if (image[handler+18:handler+25] != bytes.fromhex("ffc8 83f804 0f86")
            or image[retry+30:retry+38] != bytes.fromhex("418b4520 41894524")
            or image[handler+53:handler+71] != bytes.fromhex("41c6852001000000 41c6852201000000 b001")
            or image[consume+0x87:consume+0x95] != bytes.fromhex("8bc1 81e1ff3f0000 c1f80e 83e003")):
        raise ValueError(f"{game}: unexpected EXIT branches")
    check_call(image, handler + 48, 0x312B60 if game == "AIR" else 0x30CC70)
    check_call(image, consume + 0xB7, setter)
    rows = [[r["scene"], r["pc"], 793, r["word"], r["pc"] + 8] for r in sites]
    nodes = json.loads((ROOT / "data/source" / game / "graph.json").read_bytes())["nodes"]
    if (rows != [r for r in vm["program"] if r[2] == 793]
            or {f"{s}+{pc}": w for s, pc, _, w, _ in rows} !=
            {k: v["exitId"] for k, v in nodes.items() if v["kind"] == "exit"}):
        raise ValueError(f"{game}: EXIT inventory mismatch")
    return dict(sites=sites, setter=setter, retry=retry, modeLimit=image[handler+22],
                load=load, handler=handler, consume=consume)


def reset_report(game, image, varnum, spans):
    air = game == "AIR"
    clear = 0x1040B0 if air else 0x102280
    memset = 0x43DBD0 if air else 0x43B5B0
    calls = ([(0x321EFA, 0x1FD180), (0x1FD606, 0x17FA20), (0x17FE85, clear),
              (0x1C0982, 0x1EA8D0), (0x1C09AC, 0x1E7ED0), (0x18CF24, 0x104690),
              (0x201641, 0x18F3B0)] if air else
             [(0x31BC29, 0x1F5B40), (0x1F5FC6, 0x17C180), (0x17C5DC, clear),
              (0x1BA252, 0x1E37D0), (0x1BA27C, 0x1E0CF0), (0x193CE0, 0x899E0),
              (0x355323, 0x102860)])
    for site, target in calls:
        check_call(image, site, target)
    # BackToTitle stops Script via +0xc8, distinct from the +0x68 task teardown.
    stop, handler, dispatch, table, script, method = (
        (0x1C05CD, 0xC4C50, 0xC4CAF, 0x487960, 0x1580DD0, 0x1FF200) if air else
        (0x1B9EAD, 0xC2C60, 0xC2CBF, 0x4847E0, 0x14C7E10, 0x1F7BF0))
    check_call(image, stop, handler)
    # Table positions include the same 0xc00 padding as the text view above.
    if (stop + unpack_from("<i", image, stop - 4)[0] != script
            or image[dispatch:dispatch+6] != bytes.fromhex("ff 90 c8 00 00 00")
            or unpack_from("<Q", image, table)[0] != 0x140000000 + method):
        raise ValueError("Unexpected Script stop dispatch")
    gate = 0x321EAB if air else 0x31BBDA
    if (unpack_from("<I", image, gate)[0] != (0x6105 if air else 0x5D6D)
            or image[gate+4:gate+8] != bytes.fromhex("00 0f 94 c3")):
        raise ValueError("Unexpected fresh-start gate")
    music = 0x195D31 if air else 0x192047
    if image[music:music+7] != bytes.fromhex("c6 87 20 01 00 00 00"):
        raise ValueError("Unexpected music yield")
    if not air and (image[0x355318:0x355323] != bytes.fromhex("ba a3 65 00 00 41 b8 01 00 00 00")
                    or image[0x35157C:0x351585] != bytes.fromhex("66 c7 87 20 01 00 00 00 00")):
        raise ValueError("Unexpected EndRoll gate or suspension")
    # Match each guarded zero fill to its _varnum loader via the RIP-relative global.
    fills = []
    for guard, call in [(6, 33), (38, 59), (64, 88), (93, 117), (122, 146), (151, 175)]:
        site = clear + call
        check_call(image, site, memset)
        if image[site-8:site-4] != bytes.fromhex("33 d2 41 b8"):
            raise ValueError("Unexpected fill arguments")
        count = clear + guard + 7 + unpack_from("<i", image, clear + guard + 2)[0]
        for i in range(6):
            loader = (0x874CE if air else 0x8490E) + 36*i
            if loader + 6 + unpack_from("<i", image, loader + 2)[0] == count:
                break
        else:
            raise ValueError("Unbound scenario count")
        offset = image[site-9] if call == 59 else unpack_from("<I", image, site-12)[0]
        fills.append([offset, unpack_from("<I", image, site-4)[0], i])
    check_call(image, clear + 0x120, memset)
    for pos, size, index in ((0xC2, 8, 13), (0xD5, 32, 14), (0xEF, 64, 15), (0x114, 4000, 11)):
        fills.append([unpack_from("<I", image, clear + pos)[0], size, index])
    gates = []
    for site in ((0x1D9890, 0x1DA0DE) if air else
                 (0x1D2C9A, 0x1D34A6, 0x1D515C, 0x20D065, 0x211EAB)):
        if unpack_from("<BI", image, site) != (0xBA, 26019):
            raise ValueError("Unexpected menu gate")
        call = site + (8 if site < 0x200000 else 12)
        check_call(image, call, 0x15F170 if air else 0x15B8B0 if site < 0x200000 else 0x1023C0)
        if image[call+5:call+8] == bytes.fromhex("85 c0 75"):
            gates.append([site, call + 9 + unpack_from("<b", image, call+8)[0]])
            continue
        if image[call+5:call+9] != bytes.fromhex("85 c0 0f 85"):
            raise ValueError("Unexpected menu branch")
        gates.append([site, call + 13 + unpack_from("<i", image, call+9)[0]])
    return dict(varnum=unpack_from("<16h", varnum), spans=spans, gates=gates, fills=fills, calls=calls)


def reset_record(pc, op, raw, after):
    if op == 0x324:
        return [pc, after, op]
    start = 4 + 2 * (op >> 8 & 3).bit_count()
    fmt = {1: "hh", 0x101: "hh", 0x17A: "h", 0x134: "b", 0x37C: "hhh",
           0x135: "bb", 0x37: "bbh", 0x148: "h", 0x4A: "h", 0x10B: "hhh",
           0x1A: "", 0x1B: "", 0x29: "", 0x48: "", 0x319: "", 0x129: "",
           0x35: "bb", 0x13E: "hb", 0x89: "", 0x318: ""}.get(op)
    if op == 0x16B:
        fmt = "ihb" if len(raw) > start else ""
    if fmt is None:
        raise ValueError(f"Unexpected reset span opcode {op:#x}")
    fields = unpack_from("<" + fmt, raw, start)
    if op == 0x319:
        fields = unpack_from("<H", raw, 6)
    return [pc, after, op, *fields]


def reverse_indices(raw):
    return {r["base"] + i: v for r in raw["table"]["reverse"]
            for i, v in enumerate(r["indices"]) if v >= 0}


def image_types(folder):
    rows = []
    for path in sorted((folder / "image").glob("*.PAK")):
        with path.open("rb") as stream:
            header = stream.read(128)
        count, base = unpack_from("<II", header, 4)
        types = header[34:34 + 6 * header[32]:6]
        if len(types) != header[32] or 0 in types:
            raise ValueError(f"Unexpected image directory in {path}")
        rows.append([base, count, *types])
    return rows


def collections_report(game, image, folder, gallery, target, story):
    """Re-extract the pinned PARAM reverse segments, directories and story commands."""
    if gallery_audit(game, folder) != gallery:
        raise ValueError(f"{game}: stale gallery extraction")
    air = game == "AIR"
    raw = gallery["raw"]
    reverse = reverse_indices(raw)
    types = image_types(folder)
    ops = defaultdict(set)
    for c in raw["commands"]:
        ops[c["resource"]].add(c["opcode"])
    # Check the operand defaults used by the direct-command model.
    for _, chunk in scenes((folder / "SCRIPT.PAK").read_bytes()):
        for op, record, _ in decode(chunk).values():
            if op == 0x6B and unpack_from("<i", record, 4)[0] != 0:
                raise ValueError("Unexpected unprefixed playback")
            if op in (0x37, 0x137):
                layer, slot, key = unpack_from("<bbH", record, 4 if op == 0x37 else 6)
                if key in gallery["grid"] and (layer != 0 or slot not in (0, 1)):
                    raise ValueError("Unexpected direct image layer or slot")
            if op in (0x16B, 0x17B) and len(record) >= 10:
                key, = unpack_from("<I", record, 6)
                if key in ops and record[10:] and not (
                        op == 0x16B and key == 100023 and record[10:] == bytes.fromhex("000002003d")):
                    raise ValueError("Unexpected direct track operands")
    base = raw["music"]["base"]
    cg = [[k, reverse[k], *sorted(ops[k])] for k in gallery["grid"] if k in ops]
    music = [[k, k-base, *sorted(ops[k])] for k in range(base, base+raw["music"]["count"]) if k in ops]

    handlers = [target(PROFILES[game][3], op-26) for op in (0x37, 0x6B, 0x7B)]
    setter = 0x15E810 if air else 0x15AF50
    lookup = 0xCE5A0 if air else 0xCC5B0
    track = 0x15B5A0 if air else 0x157CE0
    for site, dest in ([(0x18F785, 0x1982D0), (0x19905F, 0x1F5ED0), (0x1F60A2, lookup),
                        (0x1F60AF, 0x79330), (0x79343, lookup), (0x1990CF, lookup),
                        (0x1990F3, setter), (0x195AC8, track), (0x196DC6, track),
                        (0x9AEB0, setter), (0x9B05D, setter)] if air else
                       [(0x18BB32, 0x194540), (0x1952CF, 0x1EE9E0), (0x1EEBB2, lookup),
                        (0x1EEBBF, 0x76AD0), (0x76AE3, lookup), (0x19533F, lookup),
                        (0x195363, setter), (0x191DDA, track), (0x193085, track),
                        (0x987B0, setter), (0x9895D, setter)]):
        check_call(image, site, dest)

    def relative(end):
        return end + unpack_from("<i", image, end-4)[0]

    limit = relative(track+16)
    if relative(track+38) != setter or relative(0x79370 if air else 0x76B10) != setter:
        raise ValueError("Wrong bitmap tail jump")
    gates = [unpack_from("<I", image, pos)[0] for pos in (
        (0x1F6089, 0x1F60C6, 0x1990B3, 0x199106, 0x195A9A) if air else
        (0x1EEB99, 0x1EEBD6, 0x195323, 0x195376, 0x191DAB))]
    title = []
    if not air:
        check_call(image, 0x31A109, 0x31D3F0)
        for site in (0x31D4A3, 0x31D5AD):
            check_call(image, site, setter)
            if relative(site-19) != limit or relative(site-102) != relative(track+6):
                raise ValueError("Mismatched title music bounds")
        title = [0x31A104, unpack_from("<I", image, 0x31A105)[0], 0x31D3F0, 0x31D4A3, 0x31D5AD]
    direct = dict(title=title, music=music, handlers=handlers + [lookup, track, setter,
                relative(0x79358 if air else 0x76AF8), limit] + gates, cg=cg)
    return direct, outcome_report(game, image, gallery, story, reverse, types if air else [])


def outcome_report(game, image, gallery, story, reverse, types):
    """Record literal operands, switch destinations, relative references and PARAM indices."""
    air = game == "AIR"
    table, selectors = (0x35FF58, 0x35FF8C) if air else (0x3554C4, 0x3554E8)
    switch = [table, selectors, *[unpack_from("<I", image, table + 4 * image[selectors+i])[0]
                                  for i in (100, 101, 102, 0)]]
    operands = ([0x361A5D, 0x361A6A, 0x35F62A, 0x1F6089, 0x1F60C6, 0x7933F,
                 0x35CF82, 0x35F33A, 0x35F595, 0x35F5A0] if air else
                [0x351C22, 0x351C2E, 0x351E23, 0x351EB9, 0x353E33])
    calls = ([0x361A6E, 0x361A92, 0x35F63F, 0x1F608D, 0x1F60A2, 0x1F60AF,
              0x1F60CA, 0x79343, 0x7936B, 0x35CFE2, 0x35CFFE, 0x35D02C,
              0x35F363, 0x35F5F8, 0x35F614] if air else
             [0x351E32, 0x351EC7, 0x353E37, 0x35597A, 0x35599B])
    # End of each RIP-relative load, including the skip-mode comparisons' final byte.
    loads = ([0x361A83, 0x79358, 0x35CF81, 0x35CF8C, 0x35D00A, 0x35D010,
              0x35F345, 0x35F351, 0x35F5AB, 0x35F5E6, 0x35CFEE, 0x35F604] if air else
             [0x355914, 0x355967, 0x355986])
    guards = ([0x35CB2C, 0x35CB31, 0x35CF75, 0x35F033, 0x35F035, 0x1F6094,
               0x1F60AB, 0x361A83, 0x79358, 0x35CFD0, 0x35D019, 0x35F351, 0x35F5E6]
              if air else [0x351751, 0x35175A, 0x351CF8, 0x355967])

    def relative(end):
        offset = 5 if end in (0x35CFEE, 0x35F604, 0x355986) else 4
        return end + unpack_from("<i", image, end - offset)[0]

    for site in calls:
        if image[site] != (0xE9 if site in (0x7936B, 0x35599B) else 0xE8):
            raise ValueError(f"Unexpected task branch at {site:x}")
    # .data shift relative to padded .text in each pinned PE.
    limit = 0x501A7C if air else 0x4FEDCC
    limits = [limit, *unpack_from("<II", image, limit - (0xC00 if air else 0x1200))]
    raw = gallery["raw"]
    direct = {c["resource"] for c in raw["commands"]}
    rows = [[key, reverse[key]] for key in sorted(set(gallery["grid"]) - direct)]
    rows.extend([key, key - raw["music"]["base"]] for key in raw["system"]["music"][0]
                if key not in direct)
    return dict(types=types, switch=switch, story=story, rows=rows,
                operands=[[i, unpack_from("<I", image, i)[0]] for i in operands],
                loads=[[i, relative(i)] for i in loads], limits=limits,
                guards=[[i, image[i]] for i in guards], calls=[[i, relative(i+5)] for i in calls])


def eligibility_report(game, image, gallery, requests):
    air = game == "AIR"
    table = gallery["raw"]["table"]
    pages, groups = table["pages"], table["groups"]
    reverse = {r["base"] + i: v for r in table["reverse"] for i, v in enumerate(r["indices"])}
    flags = [[reverse[k] for slot in page
              for k in (groups[~slot] if slot < 0 else [slot])] for page in pages]

    def word(at):
        return unpack_from("<I", image, at)[0]

    def relative(at):
        return at + 4 + unpack_from("<i", image, at)[0]

    # Static row initializer, including the leading zero omitted by the copy loop.
    zero, end, alloc, first, stride = ((0x1C761, 0x1D1A2, 0x1D1B5, 0x1F0, 144) if air else
                                       (0x1C2DB, 0x1CA75, 0x1CA88, 0x170, 128))
    if not image.startswith(bytes.fromhex("33 db 89 9d" if air else "33 db 48 89 9d"), zero):
        raise ValueError("Wrong music row zero")
    stores = {word(m.end()): m.end()+4 for m in
              re.compile(bytes.fromhex("c7 85")).finditer(image, zero, end)}
    rows = [0] + [word(stores[first+i]) for i in range(stride, word(alloc), stride)]
    copy = 0x1C0D91 if air else 0x1BA643
    start = word(copy+1)
    loop = 0x84780 if air else 0x81CA0
    music = [zero, word(alloc), copy, start, word(copy+(37 if air else 16)),
             0x828B0 if air else 0x7FE90, loop, relative(loop-16), image[loop+11],
             unpack_from("<b", image, loop+17)[0], relative(loop-28), relative(loop-4),
             relative(loop-40), relative(loop+41), relative(loop+46)]
    variant = 0x1F55C if air else 0x6B338
    count = 0x6D50A if air else 0x6ABAA
    cg = [count, relative(count+1), variant, relative(variant+1),
          word(variant+17), relative(variant+22), relative(variant+38), relative(variant+47),
          relative(variant+52)]
    gate = ([0x6DA99, word(0x6DA9F), word(0x6DAB2), relative(0x6DAC1)+1,
             image[0x6DAC5], word(0x6DACE), 0x6E9A5, image[0x6E9AC]] if air else
            [0x6B138, relative(0x6B13A), relative(0x741B2), relative(0x74262)])
    checks = []
    for (site, _), vtable in zip(requests, (0x47ED10, 0x47FF10) if air else (0x47C1B0, 0x47D388)):
        # .rdata has a different RVA-to-file delta from .text.
        methods = unpack_from("<QQ", image, vtable - (0x600 if air else 0xA00))
        checks.append([site, word(site-11), relative(site+1), word(site-69), word(site-55),
                       *[m-0x140000000 for m in methods], word(site-64), word(site-48),
                       word(site-33), image[site-35], image[site-18], image[site-15]])
    return dict(pages=pages, groups=groups, flags=flags, counts=list(map(len, flags)),
                rows=rows, total=sum(k != 0 for k in rows[start:]), music=music,
                cg=cg, gate=gate, checks=checks)


def secondary_report(image, pak):
    """AIR only. Classify unaligned word matches before projecting register operands."""
    writes, names, aux = [], [], []
    streams = messages = menus = 0
    pattern = re.compile(rb"[0-9]/|\xb16|1208[0-9]|14001")
    for name, data in archive_entries(pak):
        if name.startswith("_"):
            aux.append(name.split("_", 2)[1])
            hits = [m.start() for m in pattern.finditer(data)]
            if name == "_varname":
                names = [unpack_from("<H", data, i)[0] for i in hits]
            elif hits != ([4251] if name == "_varstr" else []):
                raise ValueError(f"Unexpected secondary auxiliary operand in {name}")
            if name.startswith("_varset"):
                debug = [list(unpack_from("<HH", raw, 4)) for op, raw, _ in decode(data).values() if op == 1]
            if name == "_varnum":
                counts = list(unpack_from("<HH", data, 12))
            continue
        streams += 1
        for pc, (op, raw, end) in decode(data).items():
            for m in pattern.finditer(raw):
                i = m.start()
                if op == 0x324 and i >= 8:
                    # Voice ID, localized text, or a match straddling the two fields.
                    messages += 1
                elif op == 0x128 and i >= 16:
                    menus += 1
                elif op == 0x101 and i == 6 and len(raw) == 10:
                    writes.append([int(name[4:]), pc, *unpack_from("<HH", raw, i), end])
                else:
                    raise ValueError(f"Unexpected operand at {name}+{pc}:{i}")

    def word(pc):
        return unpack_from("<I", image, pc)[0]

    def relative(pc, size=7):
        return pc + size + unpack_from("<i", image, pc + size - 4)[0]

    def require(pc, code):
        if not image.startswith(bytes.fromhex(code), pc):
            raise ValueError(f"Unexpected secondary instruction at {pc:#x}")

    # All 32-bit matches in .text, including incidental displacements.
    text = image[:0x44E854]
    literals = [[m.start(), word(m.start())] for m in re.finditer(
        rb"(?=([0-9]/|\xb16)\x00\x00)", text)]
    calls = []
    for site in (0x323267, 0x32328D, 0x3232B3, 0x3232CF, 0x3232EB,
                 0x32332C, 0x323352, 0x32336E, 0x32338A, 0x3233A6, 0x3233C3,
                 0x3233DF, 0x323403, 0x32341F, 0x31F8FC, 0x31F918):
        store = site == 0x31F918
        operand = site - (8 if store else 4)
        require(operand - 1, "ba")
        check_call(image, site, 0x104690 if store else 0x1041F0)
        calls.append([site, word(operand), relative(site, 5)])
    require(0x31F914, "44 8d 40 01")
    require(0x31F8E1, "84 c0 0f 84")
    require(0x3233AB, "83 f8 01 7c 39")
    require(0x3233E4, "83 f8 02 7d 07")
    require(0x323424, "83 f8 03 0f 9c c0")
    require(0x104392, "42 0f b6 8c 08")
    require(0x104831, "46 88 9c 10")
    targets = [[i, relative(i, 5)] for m in re.finditer(b"[\xe8\xe9]", text)
               if relative(i := m.start(), 5) in (0x323250, 0x323310, 0x31E3F0)]
    stage = [relative(0x31F8E3, 6), image[0x31F917], image[0x3233AD], image[0x3233E6],
             image[0x323426], *unpack_from("<4I", image, relative(0x31E4F3, 8) - 0x600)]
    if relative(0x31F91D, 8) != relative(0x31E4F3, 8):
        raise ValueError("Title resource tables differ")
    require(0x31E715, "8b d8 b8 02 00 00 00 83 fb 03 0f 4d d8")
    require(0x31F8C1, "45 33 ff")
    require(0x31F93B, "8d 48 ff 41 8b c7 85 c9 0f 49 c1")
    # One coincidental match straddles a displacement and an immediate.
    offsets = [m.start() for m in re.finditer(rb"[\x28\x2c]\x00\x01\x00", text)]
    if offsets != [0x23D304, 0x31E471, 0x31E48C, 0x322E8B, 0x322E9D]:
        raise ValueError("Unexpected optional resource field reference")
    require(0xE68BF, "8b c3 2b 82 04 01 00 00 3b 82 00 01 00 00 0f 83")
    require(0xE68D3, "48 8d 0c 80 48 8b 82 f8 00 00 00 80 3c 88 00")
    require(0x31D650, "33 f6")
    require(0x31DC5F, "48 89 35")
    require(0x31DC40, "89 35")
    require(0x31E465, "83 bf 00 61 00 00 00 75 36")
    require(0x31E46E, "44 8b 87 28 00 01 00 45 85 c0 74 0f")
    require(0x31E489, "44 8b 87 2c 00 01 00 45 85 c0 74 0f")
    require(0xE6907, "48 89 70 f0 89 58 f8 49 3b f6 0f 85")
    base = relative(0x31D616)
    table = relative(0x31D62B)
    entry = unpack_from("<Q", image, table - 0x600 + 0xF8)[0] - 0x140000000
    labels = [base, table, entry, 0x31DC40, relative(0x31DC40, 6) - base,
              0x31DC5F, relative(0x31DC5F) - base, word(0x31E467), relative(0xE687A)]
    for pc, cleanup, release in [(0x31E46E, 0x322E89, 0x322E96), (0x31E489, 0x322E9B, 0x322EAD)]:
        check_call(image, pc + 22, 0xE6870)
        labels.extend([pc, word(pc + 3), relative(pc + 12), relative(pc + 22, 5),
                       word(cleanup + 2), relative(cleanup + 6), relative(release, 5)])
    return dict(writes=writes, streams=[streams, len(aux), messages, menus], names=names,
                debug=debug, banks=counts + [word(i) for i in (0x1043D9, 0x104871, 0x104397,
                                                               0x104835, 0x15B745, 0x15B7F3)],
                literals=literals, calls=calls, targets=targets, stage=stage, labels=labels)



def debug_report(game, image, pak, target):
    air = game == "AIR"
    _, index, primary, secondary, *_ = PROFILES[game]
    counter, gate, key, end, delta = (
        (0x57D584, 0x108B5B8, 0x2DA9D0, 0x44E854, 0x600) if air else
        (0x57A9C4, 0x102BDE8, 0x2D4FF0, 0x44C458, 0xA00))

    def relative(pc):
        return pc + 4 + unpack_from("<i", image, pc)[0]

    # Both globals are in the uninitialized suffix of .data.
    pe = 0xC00 + unpack_from("<I", image, 0xC3C)[0]
    sections = pe + 24 + unpack_from("<H", image, pe + 20)[0]
    data = next(p for p in range(sections, sections + 40 * unpack_from("<H", image, pe + 6)[0], 40)
                if image.startswith(b".data\0", p))
    size, base, raw = unpack_from("<III", image, data + 8)
    if not base + raw <= counter < gate < base + size:
        raise ValueError("Debug globals outside zero-fill range")

    literal = image.index(b"_varset\0_varset_\0") + delta
    ones, zeros, loads, stores, launch, refs = [], [], [], [], [], []
    for pc in range(0x1000, end - 3):
        addr = relative(pc)
        if addr == counter - 4 and image[pc-2:pc] == b"\xc7\x05":
            raise ValueError("Unexpected direct counter assignment")
        if addr == counter - 1 and image[pc-2:pc] == b"\x83\x3d":
            {0: zeros, 1: ones}[image[pc+4]].append(pc-2)
        elif addr == counter:
            op = image[pc-2:pc]
            if op == b"\x39\x1d":
                zeros.append(pc-2)  # EBX cleared at 1BF083 / 1B8953
            elif op[0] == 0x39:
                ones.append(pc-2-int(image[pc-3] == 0x44))
            elif op[0] in (0x8B, 0x89):
                (loads if op[0] == 0x8B else stores).append(pc-2-int(image[pc-3] == 0x44))
            elif op != b"\xc7\x05":  # imm32 follows disp32, addresses counter+4
                raise ValueError(f"Unexpected counter reference at {pc:x}")
        elif addr == gate and image[pc-2] == 0x89:
            launch.append(pc-3)
        elif addr in (literal, literal+8) and image[pc-2] == 0x8D:
            refs.append([pc-3, addr])
    # Read the subtract chain and final comparison on WPARAM. R9B is
    # also the mask in TEST. The increment wraps on signed EAX > 3.
    if (relative(key+207) != gate or image[key+155:key+207] != bytes.fromhex(
            "4983e944 0f84200d0000 4983e934 0f84e80c0000 4983e901 7447 "
            "4983f901 0f851d0d0000 4181f800010000 0f85100d0000 44840d") or
            image[key+211:key+219] != bytes.fromhex("0f84030d0000 8b05") or
            image[key+223:key+227] != bytes.fromhex("ffc0 8905") or
            image[key+231:key+243] != bytes.fromhex("83f803 0f8eec0c0000 44893d")):
        raise ValueError("Unexpected key handler")
    cmd, match = (0x24BFC1, 0x2B6A60) if air else (0x247A58, 0x2B1900)
    guards = [cmd, relative(cmd+2), unpack_from("<I", image, key+194)[0],
              sum(image[key+j] for j in (158,168,178,184)), image[key+184], image[key+233]]
    tails = []
    for site in (match, match+430):
        addr = relative(site+3)
        value = image[addr-delta:image.index(b"\0", addr-delta)]
        tails.append([addr, sha256(value).hexdigest()])
    # The first two MOV consumers compare with one. The next four
    # compare against consecutive screen modes. The last is INC.
    if (image[loads[0]+27:loads[0]+31] != bytes.fromhex("41 83 fe 01") or
            image[loads[1]+11:loads[1]+14] != bytes.fromhex("83 f9 01")):
        raise ValueError("Unexpected loaded override comparison")
    for mode, site in enumerate(loads[2:6], 1):
        offset = site + (9 if mode == 4 else 6)
        if image[offset:offset+3] != bytes([0x83, 0xF8, mode]):
            raise ValueError("Unexpected mode comparison")
    slot = image.index((0x140000000+key).to_bytes(8, "little")) + delta
    handlers = [target(primary, image[index+op+1]) for op in (31,126,25)]
    cg, music = [target(secondary, op-26) for op in (120,123)]
    handlers.extend([cg, music])
    for site in (cg+0x4E, music+0x3C):
        handlers.append(relative(site+1))
        check_call(image, site, handlers[-1])

    aux, flow, blocks = [], [], []
    story = dict(scenes(pak))
    for idx, (name, chunk) in enumerate(archive_entries(pak)):
        if not name.startswith("_"):
            for op, b, _ in decode(chunk).values():
                if op in (0x115, 0x116) and (b[8:-1] if op == 0x115 else b[10:-5]).decode() not in story:
                    raise ValueError("Transfer outside story")
            continue
        aux.append([idx, [len(chunk), sha256(chunk).hexdigest()]])
        if not name.startswith("_varset_"):
            continue
        for pc, (op, b, after) in decode(chunk).items():
            payload = b[6 if op > 255 else 4:]
            if op & 255 in (120,123):
                width = 2 if op & 255 == 120 else 4
                if op > 255:
                    blocks.append([])
                    flow.append([pc, op, after, len(payload)-width])
                if (op & 255 != (120 if len(blocks) <= 2 else 123) or
                        payload[width:] != (b"\0" if len(blocks) % 2 else b"")):
                    raise ValueError("Unexpected bitmap command")
                blocks[-1].append(int.from_bytes(payload[:width], "little"))
                continue
            if op == TEST:
                test = re.fullmatch(rb"\(#(\d+)==(\d+)\)\0", payload[2:-4])
                args = [*map(int, test.groups()), jump_target(b)]
            elif op == 0x17E:
                args = [*unpack_from("<HH", payload), payload[6:].decode("utf-16le").count("\n")+1]
            elif op == 15:
                args = [jump_target(b)]
            elif op in (1, 0x11F, 0x319):
                args = unpack_from("<H" if op == 0x319 else "<HH", payload)
            else:
                raise ValueError(f"Unexpected auxiliary opcode {op:x}")
            flow.append([pc, op, after, *args])
    return dict(guards=guards, tails=tails, counter=counter, gate=gate, key=key, slot=slot, zeroFill=[base+raw,base+size],
                ones=ones, zeros=zeros, loads=loads, stores=stores, launch=launch, refs=refs,
                handlers=handlers, aux=aux, flow=flow, blocks=blocks)


def audit(game, exe, folder):
    pak = (folder / "SCRIPT.PAK").read_bytes()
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
    operands = {op: Counter() for op in (0x134, 0x37, 0x137)}
    indexed = []
    pairs = 0
    exits = []
    markers = []
    auxiliary = {k: v for k, v in archive_entries(pak) if k in ("_task", "_varnum")}
    # Record count, text matches, prefix length, indexed prefix records, then inbound PCs.
    story = [0, 0, 0, 0] if game == "AIR" else []
    if story and any(b"\x46\x75" in v for k, v in archive_entries(pak) if k.startswith("_")):
        raise ValueError("Unexpected auxiliary 30022 word")
    all_calls = []
    tasks = auxiliary["_task"].split(b"\0")
    calls = []
    guards = set()
    windows = ({"seen420": (355734, 355798), "seen700": (0, 244)} if game == "AIR" else
               {"seen288": (385802, 385918), "seen401": (340330, 340446)})
    spans = {scene: [] for scene in sorted(windows, reverse=True)}
    for scene, chunk in scenes(pak):
        previous = None
        for pc, (op, raw, after) in decode(chunk).items():
            if story:
                story[0] += 1
                if b"\x46\x75" in raw:
                    if op != 0x324:
                        raise ValueError("Unexpected 30022 operand")
                    # All six byte matches are inside the second localized string.
                    start = 16 + 2 * unpack_from("<H", raw, 10)[0]
                    stop = start - unpack_from("<h", raw, start - 2)[0]
                    if raw.count(b"\x46\x75") != raw[start:stop].count(b"\x46\x75"):
                        raise ValueError("Unexpected non-text 30022 word")
                    story[1] += 1
                if scene == "seen420" and pc < 355608:
                    if op not in SKIP | {1, 0x101, 0x103, 0x104}:
                        raise ValueError("Nonlinear EndRoll995 prefix")
                    story[2] += 1
                    story[3] += op == 0x10B
                if (op == 0x115 and raw[8:-1] == b"seen420") or (op == 0x116 and raw[10:-5] == b"seen420"):
                    if scene != "seen400" or op != 0x115:
                        raise ValueError("Unexpected seen420 entry")
                    story.append(pc)
            if op == 0x319:
                if len(raw) != 8:
                    raise ValueError(f"{game}: unexpected EXIT width")
                exits.append(dict(word=unpack_from("<H", raw, 6)[0], scene=scene, pc=pc))
            if scene in windows and windows[scene][0] <= pc <= windows[scene][1]:
                spans[scene].append(reset_record(pc, op, raw, after))
            if game == "AIR" and op in (1, 0x101, 0x103, 0x104):
                if unpack_from("<H", raw, 4 if op == 1 else 6)[0] == 98:
                    raise ValueError("Unexpected story write to AIR 98")
            if op in operands:
                offset = 4 + 2 * (op >> 8 & 3).bit_count()
                operands[op][unpack_from("<b", raw, offset)[0]] += 1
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
                all_calls.append(call)
                if collection_task(call):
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
    exit_evidence = exit_report(game, image, target(primary, image[index + 0x19 + 1]), exits, vm)
    if game == "AIR":
        if target(secondary, 0x3E - 26) != 0x191832:
            raise ValueError("Wrong AIR pair handler")
        check_call(image, 0x19183C, 0x1B24C0)
        for site in (0x2F76B3, 0x2F780D):
            check_call(image, site, 0x1F5ED0)
    else:
        for site in (0x35716F, 0x35717C):
            check_call(image, site, 0x1ABCF0)
        if (image[0x357513:0x357517] != bytes.fromhex("33 f6 89 35")
                or image[0x3576CE:0x3576D0] != bytes.fromhex("89 ab")):
            raise ValueError("Wrong Moji269 mode or selection store")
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
    print(game, counts.total(), "records,", len(all_calls), "task calls,",
          len(calls), "gallery anchors. Table RVAs are candidates.")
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
    collections, outcomes = collections_report(game, image, folder, gallery, target, story)
    return retry_report(game, image, counts, operands), opaque_report(game, image, auxiliary, counts, indexed, pairs), {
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
    }, collections, callbacks, admission_evidence(game, image, pak), reset_report(game, image, auxiliary["_varnum"], spans), exit_evidence, task_report(
        game, image, tasks, all_calls, target(secondary, 0x7C - 26)), outcomes, eligibility_report(game, image, gallery, requests), achievement_report(
            game, image, handler, reader, setter, initializer, markers, requests), (
                secondary_report(image, pak) if game == 'AIR' else None), audit_variants.report(
                game, image, pak, vm, json.loads((EVIDENCE / game / "events.json").read_bytes()),
                json.loads((EVIDENCE / game / "assignments.json").read_bytes()), all_calls), debug_report(game, image, pak, target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binaries", type=Path, help="Directory with AIR..exe and Kanon..exe")
    parser.add_argument("--common", type=Path, default=Path("D:/SteamLibrary/steamapps/common"))
    parser.add_argument("--write", action="store_true", help=(
        "Regenerate achievements.json, admission.json, callbacks.json, collections.json, debug_access.json, eligibility.json, exits.json, native.json, "
        "opaque.json, reset.json, retry.json, task_outcomes.json, tasks.json and variants.json for both games, plus AIR/secondary_flags.json"))
    args = parser.parse_args()
    print("Automated static binary and story checks with symbolic model witnesses.")
    print("One-off Unicorn probes in docs/native-runtime.md are not run here.")
    reports = [audit(name, (args.binaries / f"{name}..exe").read_bytes(),
                     args.common / name / "files") for name in PROFILES]
    for retry, opaque, report, collections, callbacks, admission, reset, exits, tasks, outcomes, eligibility, achievements, secondary, variants, debug in reports:
        # Lean Json.compress emits object keys in descending order.
        files = {
            "debug_access.json": json.dumps(dict(sorted(debug.items(), reverse=True)), separators=(",", ":")),
            "variants.json": json.dumps(variants, separators=(",", ":")),
            "achievements.json": json.dumps(dict(sorted(achievements.items(), reverse=True)), separators=(",", ":")),
            "admission.json": json.dumps(dict(sorted(admission.items(), reverse=True)), separators=(",", ":")),
            "collections.json": json.dumps(collections, separators=(",", ":")),
            "eligibility.json": json.dumps(dict(sorted(eligibility.items(), reverse=True)), separators=(",", ":")),
            "exits.json": json.dumps(exits, separators=(",", ":")),
            "native.json": json.dumps(report, indent=2),
            "opaque.json": json.dumps(opaque, sort_keys=True, separators=(",", ":")),
            "callbacks.json": json.dumps(callbacks, separators=(",", ":")),
            "reset.json": json.dumps(reset, separators=(",", ":")),
            "task_outcomes.json": json.dumps(outcomes, separators=(",", ":")),
            "tasks.json": json.dumps(tasks, separators=(",", ":")),
            "retry.json": json.dumps(retry, separators=(",", ":")),
        }
        if secondary is not None:
            files["secondary_flags.json"] = json.dumps(dict(sorted(secondary.items(), reverse=True)), separators=(",", ":"))
        for filename, content in files.items():
            path = EVIDENCE / report["game"] / filename
            data = (content + "\n").encode("utf-8")
            if args.write:
                path.write_bytes(data)
            elif path.read_bytes() != data:
                raise ValueError(f"{path}: evidence mismatch")
