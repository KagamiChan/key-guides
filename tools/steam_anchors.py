"""Extract functional Steam menu anchors from the pinned private archive."""
from hashlib import sha256
import re
from struct import unpack_from

from steam_records import JUMPS, MENU, SET, TEST, choices, decode, scenes, target
from pak_search import CALL, EXIT, RETURN, TRANSFER, search

MESSAGE = 0x324


def reachable_prompts(game, program, candidates):
    """Intersect local predecessors with complete histories, including restarts."""
    code = {(s, pc): (op, arg, after) for s, pc, op, arg, after in program}
    # The script uses 16-bit register numbers. A scratch register outside
    # that space records which otherwise inert message was last encountered.
    scratch = 1 << 16
    probes = {}
    for (scene, pc), offsets in candidates.items():
        menu = code.pop((scene, pc))
        if menu[0] != MENU or pc + len(offsets) + 2 >= menu[2]:
            raise ValueError(f"Cannot instrument menu at {scene}+{pc}")
        for i, offset in enumerate(sorted(offsets)):
            code[scene, offset] = SET, (scratch, offset + 1), offset + 1
            # Both guard arms rejoin immediately inside the original menu
            # record, so every original jump still visits the first probe.
            here = pc + i
            code[scene, here] = TEST, (scratch, "==", offset + 1, here + 1), here + 1
            probes[scene, pc, offset] = f"{scene}+{here}:True"
        end = pc + len(offsets)
        code[scene, end] = TEST, (scratch, "==", 0, end + 1), end + 1
        code[scene, end + 1] = SET, (scratch, 0), end + 2
        code[scene, end + 2] = menu
    missing = set(search(game, code)["missing_guard_arms"])
    for (scene, pc), offsets in candidates.items():
        if f"{scene}+{pc + len(offsets)}:True" not in missing:
            raise ValueError(f"Menu reached without a prompt at {scene}+{pc}")
    return {(s, pc): {o for o in offsets if probes[s, pc, o] not in missing}
            for (s, pc), offsets in candidates.items()}


def localized_prompt(site, raw):
    pos = 10
    lines = []
    for codec, width in (("utf-16le", 2), ("utf-8", 1), ("utf-16le", 2)):
        size = unpack_from("<h", raw, pos)[0]
        pos += 2
        end = pos + (size * 2 if width == 2 else -size)
        if end <= pos or raw[end:end + width] != bytes(width):
            raise ValueError(f"Invalid prompt length at {site}")
        line = raw[pos:end].decode(codec)
        if line.splitlines() != [line]:
            raise ValueError(f"Expected one prompt line at {site}")
        lines.append(line)
        pos = end + width
    if len(raw) != pos + 5 or raw[pos] != 11:
        raise ValueError(f"Invalid prompt trailer at {site}")
    return dict(zip(("ja", "en", "zh"), lines))


def prompt_fields(site, records, sources):
    messages = []
    prompts = []
    for pc in sorted(sources):
        raw = records[pc][1]
        messages.append(dict(offset=pc, serial=unpack_from("<H", raw, 6)[0],
                             sha256=sha256(raw).hexdigest()))
        prompts.append(localized_prompt(site, raw))
    fields = dict(messages=messages)
    if prompts and all(lines == prompts[0] for lines in prompts):
        lines = prompts[0]
        if all(len(line) <= 96 and any(c.isalnum() for c in re.sub(r"^@[^@]+@", "", line))
               for line in lines.values()):
            fields["prompt"] = lines
    return fields


def menu_contexts(records, entries, day_register, missing=()):
    """Collect physical predecessors on both arms, including unreachable menu sites."""
    contexts = {}
    pending = [(scene, 0, None, None, None) for scene in entries]
    visited = set()
    while pending:
        state = pending.pop()
        if state in visited:
            continue
        visited.add(state)
        scene, pc, previous, month, day = state
        op, raw, after = records[scene][pc]
        if op in (RETURN, 0x119, EXIT, 0x19):
            continue
        if op == MESSAGE:
            previous = pc
        elif op == 0x32B:
            length = unpack_from("<H", raw, 11)[0]
            caption = raw[13:13 + length * 2].decode("utf-16le")
            if match := re.match(r"(\d+)月(\d+)日", caption):
                month, day = map(int, match.groups())
        elif op == SET:
            reg, value = unpack_from("<Hh", raw, 6)
            if reg == day_register and value != day:
                month, day = None, value
        elif op == MENU:
            dates, sources = contexts.setdefault((scene, pc), (set(), set()))
            dates.add((month, day))
            sources.add(previous)
            previous = None
        elif op == TRANSFER:
            scene, after, previous = raw[8:-1].decode("ascii"), 0, None
        elif op == CALL:
            # No called routine in these builds contains menus or day writes.
            previous = None
        elif op in JUMPS:
            after = target(raw)
        elif op == TEST:
            if f"{scene}+{pc}:False" not in missing:
                pending.append((scene, target(raw), previous, month, day))
            if f"{scene}+{pc}:True" in missing:
                continue
        pending.append((scene, after, previous, month, day))
    return contexts


def extract(data, model):
    records = {scene: decode(chunk) for scene, chunk in scenes(data)}
    entries = model["with_carry"]["entries"].copy()
    if model["game"] == "AIR":
        entries.append("seen163")
    day_register = 6003 if model["game"] == "AIR" else 6001
    contexts = menu_contexts(records, entries, day_register, set(model["with_carry"]["missing_guard_arms"]))
    if model["with_carry"]["missing_menus"]:
        physical = menu_contexts(records, entries, day_register)
        for key in physical.keys() - contexts.keys():
            contexts[key] = physical[key]
    anchors, candidates = {}, {}
    for scene, rows in records.items():
        for pc, (op, raw, _) in rows.items():
            if op != MENU:
                continue
            site = f"{scene}+{pc}"
            labels = choices(raw)
            anchors[site] = dict(options=[dict(zh=z, en=e, ja=j) for z, e, j in
                                         zip(labels["zh"], labels["en"], labels["ja"], strict=True)])
            dates, sources = contexts[scene, pc]
            if len(dates) == 1:
                month, day = next(iter(dates))
                if day is not None:
                    anchors[site]["date"] = dict(day=day)
                    if month is not None:
                        anchors[site]["date"]["month"] = month
            if site not in model["with_carry"]["missing_menus"] and None not in sources:
                candidates[scene, pc] = sources
    for (scene, pc), sources in reachable_prompts(model["game"], model["program"], candidates).items():
        site = f"{scene}+{pc}"
        anchors[site].update(prompt_fields(site, records[scene], sources))
    return anchors
