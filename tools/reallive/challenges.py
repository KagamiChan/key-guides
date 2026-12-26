"""Adversarial runs beyond the published positive witnesses."""
from itertools import product

from steam_catalog import passes

from .checkpoints import KANO, MAI, MINAGI, NAYUKI, SUMMER
from .sites import COMMON, DEPARTURE, FIREWORKS, MISUZU, QUIET
from .steam import require
from .vm import Player


def air(c):
    vm, routes = c.vm, c.routes
    for bits in product(range(2), repeat=5):
        vm.globals = dict(zip((16, 14, 15, 17, 18), bits))
        expected = sum(all(bits[:n]) for n in (3, 4, 5))
        require(c.title() == expected, bits)
    c.new()
    for end in (KANO, MINAGI):
        vm.start(170)
        c.clear(end)
        require(c.title() == 0, end)
    pairs = []
    for heard in (0, 1):
        vm.start(170)
        path, _ = routes.find(c.root(), MISUZU, {28: 1 - heard}, via=[28])
        c.play(path)
        c.audit.finish(vm, MISUZU)
        require(c.title() == 1 + heard and vm.globals[318] == heard, heard)
        carry = [vm.globals.get(i, 0) for i in range(300, 400)]
        require(carry[52] == 1, "F352")
        if not heard:
            vm.start(700)
            c.audit.finish(vm, SUMMER)
            require(c.title() == 2 and carry == [vm.globals.get(i, 0) for i in range(300, 400)],
                    "SUMMER changed carry")
            # Keep an unlocked profile for independent DREAM replays.
            c.clears[0] = vm.globals.copy()
        vm.start(163)
        c.audit.check_menu(vm, routes.number[1])
        require([vm.read(("F", i)) for i in range(300, 400)] == carry, "AIR carry")
        root = routes.roots[f"seen163/{heard}"]
        first = vm.snapshot()
        for walk in (0, 1):
            vm.restore(first)
            path, _ = routes.find(root, DEPARTURE, {43: walk}, via=[43])
            c.play(path)
            c.audit.finish(vm, DEPARTURE)
            require((routes.number[44] in dict(path)) == bool(heard), "Alley repair")
            require(vm.read(("F", 352)) == 1 and
                    any(t[1:] == (233, 166146, True) for t in vm.trace), "Cake outer guard")
            pairs.append([heard, walk, routes.number[44] in dict(path)])
        require(c.title() == 3, "AIR clear")
        if not heard:
            # Repeat Misuzu after SUMMER, before the first AIR completion.
            vm.globals = first.globals.copy()
    require(c.audit.program[231][63724] == ("write", ("F", 352), 30, 1), "Cake write")
    require(c.audit.program[233][166146][1] == (40, ("F", 352), 1), "Cake guard")
    cake = [r for r in c.audit.runs if (233, 166146) in r.guards]
    require(cake and all((233, -166146) not in r.guards for r in c.audit.runs), "Cake")
    return dict(titleCases=32, levels=[0, 0, 1, 2, 3], alley=pairs, cake=len(cake),
                bedroom=sum((233, 166184) in r.guards for r in cake))


def boundary(c, menu, score, pick, target, *, via=(), choices=None):
    routes = c.routes
    prefix, _ = routes.find(c.root(), routes.number[menu], choices, via=via, scores={menu: score})
    c.new()
    c.play(prefix)
    c.audit.check_menu(c.vm, routes.number[menu])
    require(c.vm.read(("F", 392)) == score, (menu, score))
    c.vm.choose(pick)
    c.audit.check_menu(c.vm, routes.number[target])
    return [menu, score, target]


def post_clear(c):
    tests = []
    for history, end, bank, before, after, absent, options in (
        (1, NAYUKI, 4, 84, 85, 86, [1]),
        (2, MAI, 3, 117, 118, 119, [0, 1]),
    ):
        c.new()
        c.clear(end)
        require(c.vm.globals[bank] == 1, end)
        c.clears[history] = c.vm.globals.copy()
        prefix, _ = c.routes.find(c.root(), c.routes.number[before])
        for h in (0, history):
            c.new(h)
            c.play(prefix)
            c.audit.check_menu(c.vm, c.routes.number[before])
            save = c.vm.snapshot()
            for pick in options:
                c.vm.restore(save)
                c.vm.choose(pick)
                c.audit.check_menu(c.vm, c.routes.number[after if h else absent])
                tests.append([before, pick, h, after if h else absent])
    return tests


def recovery(c):
    cases = c.audit.catalog["events"]["terminals"][COMMON]["retryBySource"]
    results = []
    for source, variants in cases.items():
        for case in variants:
            run = next(r for r in c.audit.runs if r.end == COMMON and r.source == source and
                       ("when" not in case or passes(case["when"], dict(r.answers), 0, r.history)))
            fixes = dict(case["steps"])
            site = case["steps"][0][0]
            pos = next(i for i, (k, _) in enumerate(run.answers) if k == site)
            require(run.answers[pos][1] != fixes[site], source)
            # Recreate the failed run up to the proposed retry, then fork.
            vm = Player(c.audit.program, 50, {4: run.history & 1, 3: run.history >> 1})
            state = c.root(run.history)
            for k, pick in run.answers[:pos]:
                c.audit.check_menu(vm, k)
                vm.choose(pick)
                state = c.routes.rows[state]["children"][pick]
            c.audit.check_menu(vm, site)
            save = vm.snapshot()
            for k, pick in run.answers[pos:]:
                c.audit.check_menu(vm, k)
                vm.choose(pick)
            c.audit.finish(vm, COMMON)
            vm.restore(save)
            changed = {c.routes.by_site[k]: pick for k, pick in fixes.items()}
            # Preserve intervening replies until the last recommended correction.
            for k, pick in run.answers[pos:]:
                if k == case["steps"][-1][0]:
                    break
                changed.setdefault(c.routes.by_site[k], pick)
            for path, last in c.routes.paths(state, None, changed, via=[c.routes.by_site[k] for k in fixes]):
                end = c.routes.rows[last]["site"]
                if end != COMMON:
                    break
            else:
                raise ValueError(("Ineffective retry", source, run.index))
            for k, pick in path:
                c.audit.check_menu(vm, k)
                vm.choose(pick)
            c.audit.finish(vm, end)
            results.append(dict(source=source, witness=run.index, retry=case["steps"], end=end))
    require(len(cases) == 9, "Common sources")
    return results


def kanon(c):
    scores = []
    for score, target in ((14, 84), (15, 81)):
        scores.append(boundary(c, 79, score, 0, target, via=[59], choices={59: 1}))
    for score, target in ((18, 98), (19, 140)):
        for sunday in (0, 1):
            scores.append(boundary(c, 97, score, 0, target, via=[81], choices={81: sunday, 82: 0}))
    # #78 can jump directly past the comparison. Going via #79 evaluates
    # it, but F450 already forced the Sunday result before that test.
    overrides = {"Shiori": 0, "MaiJump": 0, "MaiFlag": 0}
    for run in c.audit.runs:
        picked = {c.routes.by_site[k] for k, _ in run.answers}
        if not picked.intersection({77, 80}):
            continue
        checked = (160, 198030) in run.guards or (160, -198030) in run.guards
        require(81 in picked and checked == (79 in picked), ("Sunday", run.index))
        if checked:
            require((160, 197971) in run.guards and (160, -198121) in run.guards, run.index)
        overrides["Shiori" if 77 in picked else "MaiFlag" if checked else "MaiJump"] += 1
    require(all(overrides.values()), overrides)
    post = post_clear(c)
    reruns = []
    for run in c.audit.runs:
        if run.index not in c.audit.quiet:
            continue
        answers = [(site, 1 if site == FIREWORKS else pick) for site, pick in run.answers]
        fixed = c.audit.replay(run.index, "seen050", run.history, answers, run.end)
        require((150, -120504) in fixed.guards and (150, 127396) in fixed.guards, QUIET)
        reruns.append(run.index)
    require(reruns, QUIET)
    for text in (c.audit.events[QUIET]["hint"][1], c.audit.catalog["notes"][FIREWORKS]["summary"][1]):
        require("either" in text and "second" in text and "ME" in text, text)
    return dict(boundaries=scores, sundayOverrides=overrides, postClear=post,
                quietCorrections=reruns, recovery=recovery(c))
