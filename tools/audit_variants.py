"""Raw, structural TEST arm traces up to their first mandatory common record."""
from functools import cache
from hashlib import sha256
from struct import unpack_from

from pak_search import SKIP, ADD, CALL, COPY, EXIT, JUMPS, MENU, SET, SUB, TEST, TRANSFER, RETURN
from steam_records import decode, scenes, target


def collapses(game, vm, records):
    missing = {s.split(":")[0] for s in vm["with_carry"]["missing_guard_arms"]}
    code = {(s, pc): arg for s, pc, _, arg, _ in vm["program"]}
    # Match Condition.derive's stage domain. Keep the forced prerequisite
    # and omit the separately reported counter tests.
    gates = []
    for s, pc, op, arg, _ in vm["program"]:
        if op != TEST or arg[0] == (6001 if game == "AIR" else 6004):
            continue
        if f"{s}+{pc}" in missing and (s, pc) != ("seen180", 184000):
            continue
        if game == "Kanon" and (arg[0] in (6002, 6003) or arg[0] == 6006 and s != "seen198"):
            continue
        gates.append((s, pc))

    @cache
    def edge(s, pc):
        path, stack = [], []
        while True:
            op, raw, after = records[s][pc]
            if op in (MENU, TEST, EXIT):
                if stack:
                    raise ValueError("Unexpected nested boundary")
                return path, (s, pc)
            path.append((s, pc, tuple(stack)))
            if op in JUMPS:
                pc = target(raw)
            elif op == TRANSFER:
                s, pc = code[s, pc], 0
            elif op == CALL:
                stack.append((s, after))
                s, pc = code[s, pc]
            elif op == RETURN:
                s, pc = stack.pop()
            else:
                pc = after

    @cache
    def edges(loc):
        s, pc = loc
        _, raw, after = records[s][pc]
        return edge(s, after), edge(s, target(raw))

    @cache
    def normalize(loc):
        if loc not in gates:
            return loc
        a, b = (normalize(end) for _, end in edges(loc))
        return a if a == b else loc

    # Ordered postdominators up to the normalized boundary. Intersect before
    # enumerating so an unrelated common suffix never multiplies the traces.
    @cache
    def mandatory(loc):
        if normalize(loc) == loc:
            return [(*loc, ())]
        a, b = (path + mandatory(end) for path, end in edges(loc))
        right = set(b)
        return [(*loc, ())] + [x for x in a if x in right]

    def paths(path, end, join):
        if join in path:
            yield path[:path.index(join)]
        elif join == (*end, ()):
            yield path
        else:
            for branch in edges(end):
                for tail in paths(*branch, join):
                    yield path + [(*end, ())] + tail

    for loc in gates:
        stop = normalize(loc)
        if stop != loc:
            join = mandatory(loc)[1]
            yield loc, stop, join[:2], [list(paths(*e, join)) for e in edges(loc)]


def traces(arms, records, retained):
    # Intern by exact bytes within a site. Zero always means the empty stream.
    # Equal IDs never depend on collision resistance. Each record is self-sized.
    catalog = {b"": 0}
    result = []
    for arm in arms:
        digest = sha256()
        rows = []
        for path in arm:
            streams = [[] for _ in range(8)]
            for s, pc, _ in path:
                op, raw, _ = records[s][pc]
                streams[0].append(raw)
                if op in SKIP:
                    streams[2 if op == 0x324 else 3].append(raw)
                    if op & 255 == 0x7C:
                        streams[6].append(raw)
                    if op in (0x13E, 0x89):
                        streams[7].append(raw)
                elif op in (1, SET, COPY, ADD, SUB):
                    streams[4 if (s, pc) in retained else 5].append(raw)
                else:
                    continue
                streams[1].append(raw)
            row = []
            for stream in streams:
                data = b"".join(stream)
                row.append(catalog.setdefault(data, len(catalog)))
                digest.update(sha256(data).digest())
            rows.append(row)
        result.append(dict(sha256=digest.hexdigest(), paths=rows))
    return result


def report(game, image, pak, vm, events, assignments, calls):
    records = {s: decode(chunk) for s, chunk in scenes(pak)}
    retained = {(s, pc) for s, pc, *_ in vm["program"]}
    rows = []
    covered = set()
    for loc, stop, join, arms in collapses(game, vm, records):
        site = "%s+%d" % loc
        covered.update((s, pc) for arm in arms for path in arm for s, pc, _ in path)
        yes, no = traces(arms, records, retained)
        flags = [e["polarity"] for e in events if e["site"] == site]
        rows.append(dict(target="%s+%d" % stop, site=site, join="%s+%d" % join,
                         fail=no, events=flags, accept=yes))

    writes = []
    if game == "AIR":
        selectors = {}
        for scene, commands in records.items():
            for pc, (op, raw, after) in commands.items():
                if op == 0x13E:
                    if len(raw) != 9 or commands[after][0] != 0x89:
                        raise ValueError("Broken AIR pair")
                    reset = commands[commands[after][2]]
                    if reset[0] != 1 or unpack_from("<HH", reset[1], 4) != (101, 0):
                        raise ValueError("Missing post-pair reset")
                if op in (1, SET, COPY, ADD, SUB):
                    dst = unpack_from("<H", raw, 4 if op == 1 else 6)[0]
                    if dst in (101, 8001, 8002, 26021):
                        selectors[scene, pc] = dst
        if [sum(selectors.get(loc) == k for loc in covered) for k in (101, 8001, 8002)] != [1037, 69, 95]:
            raise ValueError("Changed selector coverage")
        for scene, op, dst, pcs in assignments:
            if dst in (101, 8001, 8002):
                values = []
                for pc in pcs:
                    code, raw, _ = records[scene][pc]
                    if op != 1 or code != op or selectors.pop((scene, pc)) != dst:
                        raise ValueError("Wrong erased selector")
                    values.append(unpack_from("<H", raw, 6)[0])
                writes.append([scene, dst, values])
        if selectors:
            raise ValueError("Unaccounted AIR selector write")
        sites = [0x191832, 0x2F755A, 0x2F7824, 0x2F7848]
        operands = [unpack_from("<I", image, i)[0] for i in
                    (0x2F7534, 0x2F756A, 0x2F7583, 0x2F75A0, 0x2F76F4, 0x2F7820, 0x2F7844)]
    else:
        if any(s == "event269" for s, _ in covered):
            raise ValueError("Moji269 inside a collapse")
        sites = [0x357150, 0x357515, 0x3576CE]
        operands = [0x35751B + unpack_from("<i", image, 0x357517)[0],
                    unpack_from("<I", image, 0x3576D0)[0]]
    moji = [[c["scene"], c["pc"], c["args"]] for c in calls if c["task"] == "task::Moji269"]
    return dict(writes=writes, sites=sites, rows=rows, operands=operands, moji=moji)
