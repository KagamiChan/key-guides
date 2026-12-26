"""Paired, trace-backed explanations of the guide's conditional edges."""
from .steam import require
from .vm import Player

# One discriminating instruction on a pair of real paths per decision.
# A negative offset means the guide's yes edge corresponds to the false arm.
PROBES = {
    "AIR": {
        "seen170+96962/2": (180, 133387), "seen203+1384/0": (203, 161126),
        "seen203+197560/0": (223, -58578), "seen210+187066/0": (220, 26163),
        "seen210+187066/0f": (220, -43748), "seen210+38530/0": (210, 65135),
        "seen220+236156/0": (225, -2504), "seen220+83774/0": (220, 175627),
        "seen230+20734/0": (230, 39605), "seen230+96480/0": (230, -156822),
        "seen230+96480/0f": (230, 156445), "seen230+96480/0ft": (232, 2290),
        "seen241+205452/0": (311, -4948), "seen260+1196/0": (260, -376224),
        "seen260+1196/0f": (260, 26829), "seen501+330448/1": (503, -156327),
        "seen607+1908/0": (609, 17683),
    },
    "Kanon": {
        "jan17-entry": (160, 72524), "jan18-entry": (180, 20795),
        "seen080+84664/1": (80, -133687), "seen090+173082/0": (100, -66248),
        "seen120+116064/0": (120, 121972), "seen120+123378/0": (120, 143234),
        "seen120+18118/0": (120, -87592), "seen120+18118/0f": (120, 31879),
        "seen120+187676/0": (120, 204613), "seen120+187676/1": (120, -229001),
        "seen120+235240/0": (120, 249235), "seen130+147994/1": (130, 183927),
        "seen130+8942/0": (130, 44114), "seen130+94106/0": (130, 124870),
        "seen140+134176/1": (140, -187736), "seen140+220496/1": (150, -81387),
        "seen140+47686/0": (140, -75736), "seen140+47686/0f": (140, 75774),
        "seen160+10176/0": (160, -27182), "seen160+10176/0f": (160, 72524),
        "seen160+165324/0": (160, 197971), "seen160+165324/0f": (160, 198030),
        "seen160+210736/1": (170, -86975), "seen160+210736/1ff": (180, -54982),
        "seen166+37308/1": (186, 10679), "seen166+94086/0": (186, 54403),
        "seen180+150326/0": (190, 27951), "seen180+150326/0t": (190, 55209),
        "seen180+183238/0": (190, 66761), "seen236+115026/0": (266, 17477),
        "seen248+95380/0": (268, 4294), "seen288+128970/0": (308, 8018),
        "seen288+128970/0f": (308, 24319), "seen288+177128/0": (308, -69502),
        "seen401+120402/0": (401, -163612), "seen401+74122/0": (401, -112085),
        "seen420+209758/0": (421, -69558), "seen422+236812/0": (424, 45971),
    },
}

# Standalone symptoms share a causal gate with an indexed decision.
SYMPTOMS = {
    "seen203+72298": "seen203+1384/0",
    "seen160+210736": "seen160+165324/0f",
    "seen166+86984": "seen166+37308/1",
    "seen180+183238": "seen180+150326/0t",
    "seen248+107036": "seen248+95380/0",
    "seen410+16002": "seen180+183238/0",
    "seen422+36618": "seen420+209758/0",
    "seen422+84368": "seen420+209758/0",
    "seen422+170446": "seen422+236812/0",
}


def pair(audit, key):
    probe = SYMPTOMS.get(key, key.removeprefix("gate/"))
    gate = "gate/" + probe
    scene, pc = PROBES[audit.game][probe]
    evidence = {}
    for run in audit.runs:
        if gate not in run.gates:
            continue
        step, yes = run.gates[gate]
        arm = scene, pc if yes else -pc
        if arm not in run.guards:
            continue
        if probe != "jan17-entry" and run.guards[arm] != step:
            continue
        if probe == "jan17-entry" and ((160, 198030) in run.guards or
                                       (160, -198030) in run.guards) == yes:
            continue
        if key in SYMPTOMS:
            picks = dict(run.answers)
            if key == "seen422+170446":
                if picks.get(key) != 0:
                    continue
            elif (key in picks) != yes:
                continue
        next_site = run.answers[step][0] if step < len(run.answers) else run.end
        evidence.setdefault("yes" if yes else "no", [run.index, next_site])
        if len(evidence) == 2 and evidence["yes"][1] != evidence["no"][1]:
            break
    require(len(evidence) == 2 and evidence["yes"][1] != evidence["no"][1], (key, evidence))
    condition = audit.program[scene][abs(pc)][1]
    return dict(probe=[scene, pc], condition=condition, **evidence)


def skips(audit):
    results = {}
    for issue in audit.catalog["skip-causes"]:
        key = issue["id"]
        for ref in issue["refs"]:
            site = ref["menu"]
            require(site in audit.menus and any(
                (site, ref["pick"]) in r.answers if "pick" in ref else site in dict(r.answers)
                for r in audit.runs), (key, site))
        if key == "seen233+31358":
            # No legal positive witness. Both histories must first pass F360 != 0.
            skipped = [r for r in audit.runs if (223, 58578) in r.guards]
            reached = [r for r in audit.runs if (233, 60119) in r.guards]
            code = audit.program[233]
            require(skipped and reached and all((223, -58578) in r.guards for r in reached)
                    and code[79032][0] == "jump" and code[79032][1] > 79956
                    and code[79050][1] == (40, ("F", 360), 0) and code[79956][0] == "menu"
                    and (233, 79956) not in audit.menus.values(), key)
            # Isolate the late block to demonstrate the otherwise impossible
            # positive arm. This probe is not a legal playthrough.
            for flag, target in enumerate(((233, 79956), audit.menus["seen233+78340"])):
                vm = Player(audit.program, 233)
                vm.pc = 60119
                vm.write(("F", 360), flag)
                require(vm.run() == "menu" and vm.location == target, (key, flag))
            results[key] = dict(blocked=skipped[0].index, jumped=reached[0].index,
                                unreachable=[233, 79956], isolatedFlag=0)
        else:
            results[key] = pair(audit, key)
    return results
