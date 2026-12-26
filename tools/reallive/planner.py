"""Check the website solver and find constrained paths for checkpoint tests."""
from collections import deque
from dataclasses import dataclass
import json
from pathlib import Path
import subprocess

from steam_events import steps_for
from .sites import BIRD, FIREWORKS, MISUZU, QUIET
from .steam import require


def solve(audit):
    bundle = audit.bundle
    rows = [dict(row, score=0) for row in bundle["rows"]]
    for i, score in enumerate(bundle.get("scores", [])):
        rows[i]["score"] = score
    for i, row in enumerate(rows):
        if row["site"] == MISUZU:
            row["carry"] = "seen163/1" if i in bundle["listened"] else "seen163/0"
    events = {k: dict(steps=steps_for(e), exclude=e.get("exclude")) for k, e in audit.events.items()}
    graph = dict(rows=rows, roots=bundle["roots"], events=events, nodes=audit.nodes,
                 prior={}, clearBits={12001: 1, 12002: 2})
    requests = []
    for name in ("goals", "event-goals"):
        for root, targets in audit.catalog[name].items():
            for target, path in targets.items():
                prior = path.get("dreamWitness")
                if prior:
                    graph["prior"].setdefault(root, {})[target] = dict(requires=path["requires"])
                requests.append((root, target, prior))
    result = subprocess.run(
        ["node", str(Path(__file__).with_name("plans.mjs"))],
        input=json.dumps(dict(graph=graph, requests=requests)).encode(), stdout=subprocess.PIPE, check=True)
    times = {}
    for (root, target, prior), plan in zip(requests, json.loads(result.stdout), strict=True):
        name = "event-goals" if target in events else "goals"
        path = audit.catalog[name][root][target]
        require(plan and plan["witness"] == path["witness"] and plan["exit"] == path.get("exit", target),
                ("Planner discrepancy", root, target))
        if target in events:
            times[root, target] = plan["eventDoneAt"] + len(prior or [])
    return times


@dataclass
class Chapter:
    scene: int
    answers: list[tuple[str, int]]
    end: str


def guide(audit, target, until):
    """Select a compiled witness and replay its prerequisites from a clean bank."""
    from .checkpoints import KANO, MAI, MINAGI, NAYUKI, SUMMER

    if until and until.removeprefix("#").isdecimal():
        number = int(until.removeprefix("#"))
        until = Routes(audit).number.get(number)
        require(until, f"Unknown menu number {number}")
    paths = [p for p in audit.bundle["paths"] if "plan" in p and p["entry"] != "seen800"]

    def chapters(path):
        end = "%s+%s" % tuple(path["exit"])
        answers = [(f"{s}+{pc}", pick) for s, pc, pick in path["answers"]]
        if path.get("event") == QUIET:
            # ME checks the fireworks reply earlier than Steam (see challenges.py).
            answers = [(site, 1 if site == FIREWORKS else pick) for site, pick in answers]
        for i, (site, _) in enumerate(answers):
            if site == BIRD:
                return [Chapter(170, answers[:i], MISUZU), Chapter(163, answers[i:], end)]
        return [Chapter(int(path["entry"][4:]), answers, end)]

    candidates = [p for p in paths if p.get("event", "%s+%s" % tuple(p["exit"])) == target]
    require(candidates, f"No Memorial Edition plan for {target}")
    if until:
        candidates = [p for p in candidates if any(
            f"{s}+{pc}" == until for s, pc, _ in p["answers"])]
        require(candidates, f"Menu {until} is not on a plan for {target}")
    path = min(candidates, key=lambda p: (p["history"], len(p["answers"])))
    # The website solver checks the compiled witnesses, including event handoffs.
    solve(audit)
    plan = chapters(path)

    def clear(end):
        return next(chapters(p)[0] for p in paths if not p["history"] and "event" not in p
                    and "%s+%s" % tuple(p["exit"]) == end)

    prior = []
    if audit.game == "Kanon":
        for bit, end in [(1, NAYUKI), (2, MAI)]:
            if path["history"] & bit:
                prior.append(clear(end))
    elif plan[0].scene == 700 or len(plan) == 2:
        prior = [clear(KANO), clear(MINAGI)]
        if plan[0].scene == 700:
            prior.append(clear(MISUZU))
        else:
            plan.insert(1, clear(SUMMER))
    return prior, plan, until


class Routes:
    """Search compiled states without consulting ME successors."""

    def __init__(self, audit):
        from pak_search import MENU
        self.rows = audit.bundle["rows"]
        self.roots = audit.bundle["roots"]
        self.scores = audit.bundle.get("scores")
        sites = [f"{s}+{p}" for (s, p), row in sorted(audit.steam.code.items()) if row[0] == MENU]
        self.number = dict(enumerate(sites, 1))
        self.by_site = {s: i for i, s in self.number.items()}

    def paths(self, start, target, choices=None, *, via=(), scores=None, avoid=()):
        """Yield one prefix per reachable target state, with optional milestones."""
        choices = choices or {}
        scores = scores or {}
        queue = deque([(start, (), frozenset(via))])
        seen = set()
        while queue:
            state, path, needed = queue.popleft()
            if (state, needed) in seen:
                continue
            seen.add((state, needed))
            row = self.rows[state]
            site = row["site"]
            num = self.by_site.get(site)
            if num in avoid or (num in scores and self.scores[state] != scores[num]):
                continue
            needed = needed - {num}
            if site == target or target is None and not row["children"]:
                if not needed:
                    yield path, state
                continue
            for pick, child in enumerate(row["children"]):
                if choices.get(num, pick) == pick:
                    queue.append((child, path + ((site, pick),), needed))

    def find(self, start, target, *args, **kwargs):
        result = next(self.paths(start, target, *args, **kwargs), None)
        require(result is not None, ("No route", start, target, args, kwargs))
        return result
