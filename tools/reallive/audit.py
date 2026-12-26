"""Play public Steam witnesses with independent ME control flow."""
from collections import Counter, defaultdict
from dataclasses import dataclass
import json
import unicodedata

from steam_catalog import passes
from steam_events import ROOT, steps_for
from steam_witnesses import bundle

from .sites import BIRD, EVENTS, EXITS, FIREWORKS, MISUZU, QUIET
from .steam import Steam, require
from .vm import load, Player


def normalize(label):
    return unicodedata.normalize("NFKC", label).replace("「", "『").replace("」", "』")


@dataclass
class Run:
    index: int
    history: int
    answers: list
    end: str
    guards: dict
    gates: dict
    source: str


class Audit:
    def __init__(self, game, root, *, capture=False):
        self.game = game
        self.program = load(root, game, capture=capture)
        self.bundle = bundle(game)
        self.steam = Steam(game)
        self.catalog = {k: json.loads((ROOT / game / (k + ".json")).read_bytes())
                        for k in ("anchors", "events", "notes", "goals", "event-goals",
                                  "graph", "save-points", "skip-causes")}
        self.nodes = self.catalog["graph"]["nodes"]
        self.events = self.catalog["events"]["events"]
        self.anchors = self.catalog["anchors"]
        require(self.anchors.keys() == self.catalog["notes"].keys(), "Missing menu notes")
        require(self.events.keys() == EVENTS[game].keys(), "Unmapped events")
        self.menus = {}
        self.runs = []
        self.counts = Counter()
        self.events_checked = defaultdict(list)
        self.timings = Counter()
        self.quiet = []
        self.exits = Counter()

    def check_menu(self, vm, site):
        require(vm.run() == "menu", (site, vm.location))
        if site not in self.menus:
            labels = [x[2] for x in self.anchors[site]["options"]]
            actual = vm.instruction[1]
            require(list(map(normalize, actual)) == list(map(normalize, labels)), (site, vm.location))
            require(len(actual) == len(self.nodes[site]["options"]) ==
                    len(self.catalog["notes"][site]["options"]), site)
            self.menus[site] = vm.location
        require(self.menus[site] == vm.location, (site, vm.location))

    def finish(self, vm, end):
        require(vm.run() == "exit", ("Extra menu", end, vm.location))
        require((vm.transfer or vm.location) == EXITS[self.game][end], (end, vm.location, vm.transfer))
        if vm.transfer:
            require(vm.location == ((8995, 7108) if self.game == "AIR" else (8504, 9254)), end)

    def replay(self, index, entry, history, answers, end):
        scores, guards, expected, regs = self.steam.replay(entry, history, answers, end)
        flags = {4: history & 1, 3: history >> 1} if self.game == "Kanon" else {}
        vm = Player(self.program, int(entry[4:]), flags)
        site = self.catalog["graph"]["entries"][entry]
        picks, gates, observed = {}, {}, {}
        score = 0

        def collect():
            for step, scene, pc, ok in vm.trace:
                observed[scene, pc if ok else -pc] = step + offset

        def carry():
            values = [vm.globals.get(i, 0) for i in range(300, 369)]
            require(values[52] == 1 and expected[52] == 0 and
                    values[:52] + values[53:] == expected[:52] + expected[53:], "Carry mismatch")
            self.counts["projections"] += 1

        source = entry
        offset = 0
        for n, (menu, pick) in enumerate(answers):
            if site == MISUZU:
                self.finish(vm, MISUZU)
                carry()
                collect()
                offset = n
                vm.start(163)
                site = BIRD
                self.counts["restores"] += 1
            require(menu == site, (index, n, menu, site))
            self.check_menu(vm, menu)
            if n == offset and offset:
                require(all(vm.read(("F", i)) == vm.globals.get(i, 0) for i in range(300, 400)),
                        "Incomplete restore")
            if self.game == "Kanon":
                actual = tuple(vm.read(("F", i)) for i in (392, 390, 391))
                require(actual == scores[n] and score == actual[0], (menu, n, actual, scores[n]))
            vm.choose(pick)
            picks[menu] = pick
            node = self.nodes[menu]
            if "score" in node:
                score += node["score"][pick]
            source, site = menu, node["options"][pick]
            while "test" in self.nodes[site]:
                gate = self.nodes[site]
                arm = passes(gate["test"], picks, score, history)
                gates[site] = (n + 1, arm)
                source, site = site, gate["yes" if arm else "no"]
        require(site == end, (index, site, end))
        self.finish(vm, end)
        if end == MISUZU:
            carry()
        collect()
        if self.game == "Kanon":
            for i, j in [(392, 6005), (390, 6002), (391, 6003)]:
                require(vm.read(("F", i)) == regs[j], (end, i))
            require(score == regs[6005] and vm.read(("G", 4)) == regs[12001] and
                    vm.read(("G", 3)) == regs[12002], end)
        else:
            for i, j in [(15, 12074), (14, 12075), (17, 12076), (18, 12077)]:
                require(vm.read(("G", i)) == regs[j], (end, i))
            require(vm.read(("G", 16)) == bool(expected), end)
        for name, event in self.events.items():
            steam = guards.get(event["guard"])
            me = observed.get(EVENTS[self.game][name])
            if name == QUIET and steam is not None and picks[FIREWORKS] == 0:
                require(me is None and vm.read(("F", 419)) == 1, (name, index))
                self.quiet.append(index)
            else:
                # ME branches into the help sequence before the evaluation
                # menu. Steam checks the resulting flag after that reply.
                if name == "ayu-unpacking" and me is not None:
                    require(answers[me][0] == event["visit"], (name, index))
                    me += 1
                require(steam == me, (name, index, steam, me))
        return Run(index, history, answers, end, observed, gates, source)

    def witnesses(self, times):
        for index, w in enumerate(self.bundle["paths"]):
            if w["entry"] == "seen800":
                self.counts["steamOnly"] += 1
                continue
            answers = [(f"{s}+{pc}", pick) for s, pc, pick in w["answers"]]
            end = "%s+%s" % tuple(w["exit"])
            run = self.replay(index, w["entry"], w["history"], answers, end)
            self.runs.append(run)
            self.exits[end] += 1
            self.counts["visits"] += len(answers)
            if "event" in w:
                name = w["event"]
                done = times[w["plan"], name]
                last, answer = steps_for(self.events[name])[-1]
                require(answers[done - 1][0] == last and
                        (answer is None or answers[done - 1][1] == answer), (name, done))
                step = run.guards.get(EVENTS[self.game][name])
                require(step is not None or (name == QUIET and index in self.quiet), (index, name))
                self.timings["missing" if step is None else
                             "equal" if step == done else "before" if step < done else "after"] += 1
                prior = self.catalog["event-goals"][w["plan"]][name].get("dreamWitness", [])
                self.events_checked[name].append(dict(
                    root=w["plan"], witness=index, priorAnswers=len(prior),
                    eventDoneAt=done - len(prior), guardAt=step, exit=end))
            elif "plan" in w:
                self.counts["goals"] += 1
        require(self.exits.keys() == EXITS[self.game].keys(), "Uncovered ending")
        require(self.menus.keys() == self.anchors.keys() and
                len(set(self.menus.values())) == len(self.menus), "Incomplete menu mapping")
        require(self.events_checked.keys() == self.events.keys(), "Uncovered event")
