"""Checkpoint claims translated from save-points.json into executable goals.

Numbers are physical Steam menu numbers. Picks are always zero-based.
"""
from .planner import Routes
from .sites import COMMON, DEPARTURE, EVENTS, MISUZU
from .steam import require
from .vm import Player


KANO = "seen501+483426"
MINAGI = "seen610+295948"
SUMMER = "seen703+119682"
MAI = "seen288+385918"
MAKOTO = "seen236+346060"
SHIORI = "seen424+100862"
AYU = "seen412+300626"
NAYUKI = "seen401+340446"
SAYURI = "seen248+235764"
EARLY = "seen203+255008"


# Each tuple lists one or more ending goals per advertised pick.
FORKS = {
    "haruko": ([MISUZU], [MISUZU]),
    "bridge": ([MISUZU], [KANO, MINAGI]),
    "cleaning": ([MISUZU], [MISUZU]),
    "hide-and-seek": (["seen444+22870"], [MISUZU]),
    "doll": ([MINAGI], [KANO]),
    "dinner": ([MISUZU, "seen241+289008"], ["seen241+354840"]),
    "misuzu": ([MISUZU], ["seen241+289008"]),
    "clinic": ([KANO], ["seen285+77772"]),
    "kano": ([KANO, "seen501+354776"], ["seen501+289474"]),
    "shrine": (["seen501+354776"], [KANO]),
    "minagi": (["seen607+261632"], [MINAGI]),
    "footsteps": ([DEPARTURE], ["seen163+10550"]),
    "alley": ([DEPARTURE], [DEPARTURE]),
    "sky": ([DEPARTURE], [EARLY]),
    "memory": ([EARLY], [DEPARTURE]),
    "save-31": ([MAI, MAKOTO], [SHIORI, AYU, NAYUKI]),
    "save-67": ([MAI], [MAKOTO]),
    "save-77": ([SHIORI], [AYU, NAYUKI]),
    "save-97": ([AYU], [NAYUKI]),
    "save-114": (["seen236+228286"], [MAKOTO]),
    "save-118": ([SAYURI], [MAI]),
    "save-124": ([MAI, "seen288+225194"], [COMMON]),
    "save-128": (["seen288+225194"], [MAI]),
    "save-150": ([AYU], ["seen412+307348"]),
    "save-162": ([SHIORI], ["seen424+110620"]),
}


def constraints(key, pick, end):
    if key == "bridge" and pick:
        return dict(choices={93: 1, 94: 1, 98: 0}, via=[95])
    if key == "cleaning" and pick:
        return dict(choices={76: 0}, via=[76])
    if key == "kano" and not pick:
        return dict(choices={120: 1}, via=[122])
    if key == "alley" and pick:
        return dict(choices={45: 0}, via=[46])
    if key in ("save-31", "save-67") and end in (MAI, MAKOTO):
        return dict(choices={37: 0, 39: 1, 58: 0, 70: 1, 119: 0},
                    via=[124 if end == MAI else 114], avoid=[59])
    if key in ("save-31", "save-77") and end in (SHIORI, AYU, NAYUKI):
        return dict(choices={39: 0, 42: 0, 59: 1, 81: 1, 159: 0},
                    via=[162 if end == SHIORI else 97])
    if key == "save-97" and end == AYU:
        return dict(choices={148: 0}, via=[150])
    if key == "save-118" and pick:
        return dict(choices={119: 0}, via=[124])
    return {}


class Checkpoints:
    def __init__(self, audit):
        self.audit = audit
        self.routes = Routes(audit)
        self.vm = Player(audit.program, 170 if audit.game == "AIR" else 50)
        self.clears = {}

    def play(self, answers):
        for site, pick in answers:
            self.audit.check_menu(self.vm, site)
            self.vm.choose(pick)

    def root(self, history=0):
        if self.audit.game == "AIR":
            return self.routes.roots["seen170/0"]
        return self.routes.roots[f"seen050/{history}"]

    def new(self, history=0):
        self.vm.globals = self.clears.get(history, {}).copy()
        self.vm.start(170 if self.audit.game == "AIR" else 50)

    def clear(self, target):
        path, _ = self.routes.find(self.root(), target)
        self.play(path)
        self.audit.finish(self.vm, target)

    def title(self):
        title = Player(self.audit.program, 9032, self.vm.globals)
        title.run()
        return title.globals[12]

    def bird(self, heard):
        self.new()
        path, _ = self.routes.find(self.root(), MISUZU, {28: 1 - heard}, via=[28])
        self.play(path)
        self.audit.finish(self.vm, MISUZU)
        require(self.vm.globals[318] == heard, "July 19")
        self.vm.start(163)
        return self.routes.roots[f"seen163/{heard}"]

    def forks(self):
        results = []
        for point in self.audit.catalog["save-points"]:
            key = point["id"]
            histories = [0, 1] if key in ("footsteps", "sky", "memory") else [int(key == "alley")]
            for history in histories:
                results.append(self.fork(point, history))
        return results

    def fork(self, point, heard):
        key, menu = point["id"], point["menu"]
        history = 2 if key == "save-118" else 0
        self.new(history)
        start = self.root(history)
        options = {
            "haruko": dict(choices={25: 0}),
            "cleaning": dict(choices={51: 0, 53: 0, 54: 1, 57: 0, 63: 0, 67: 0}),
            "doll": dict(choices={65: 1, 93: 1, 94: 1}),
            "save-31": dict(choices={25: 0, 26: 1, 29: 0}, via=[27], scores={31: 9}),
            "save-67": dict(choices={39: 1}, avoid=[59]),
            "save-77": dict(choices={59: 1}, via=[59], scores={77: 17}),
            "save-97": dict(choices={81: 1}, scores={97: 19}),
            "save-124": dict(choices={119: 0, 123: 1}),
            "save-162": dict(choices={159: 0}),
        }.get(key, {})
        if point["chapter"] == "AIR":
            start = self.bird(heard)
        picks = [b["pick"] for b in point["branches"]]
        require(sorted(picks) == list(range(len(FORKS[key]))), key)
        for prefix, state in self.routes.paths(start, menu, **options):
            tails = []
            for pick in picks:
                child = self.routes.rows[state]["children"][pick]
                for end in FORKS[key][pick]:
                    route = next(self.routes.paths(child, end, **constraints(key, pick, end)), None)
                    if route:
                        tails.append((pick, end, route[0]))
            if len(tails) == sum(map(len, FORKS[key])):
                break
        else:
            raise ValueError(f"No joint checkpoint for {key}")
        self.play(prefix)
        self.audit.check_menu(self.vm, menu)
        save = self.vm.snapshot()
        points = self.vm.read(("F", 392))
        if self.routes.scores:
            require(points == self.routes.scores[state], key)
        branches = []
        for pick, end, tail in tails:
            self.vm.restore(save)
            self.vm.choose(pick)
            self.play(tail)
            self.audit.finish(self.vm, end)
            if key in ("haruko", "cleaning"):
                self.vm.start(163)
                listened = self.vm.globals.get(318, 0)
                bird = self.routes.roots[f"seen163/{listened}"]
                choices = {90: pick, 91: 0} if key == "cleaning" else {}
                path, _ = self.routes.find(bird, DEPARTURE, choices)
                self.play(path)
                self.audit.finish(self.vm, DEPARTURE)
                if key == "haruko":
                    require(listened == 1 - pick and
                            (self.routes.number[44] in dict(path)) == (pick == 0), key)
                else:
                    s, p = EVENTS["AIR"][("kitchen", "cards")[pick]]
                    require(any(row[1:] == (s, p, True) for row in self.vm.trace), key)
            if key == "save-128":
                require(self.vm.globals.get(3, 0) == pick, key)
            branches.append([pick, end])
        return dict(id=key, menu=menu, checkpoint=[save.scene, save.pc], history=history,
                    heard=heard, score=points, branches=branches)

    def blocked_forks(self):
        """Replay both replies with a specific earlier prerequisite broken."""
        cases = (
            [(99, {51: 1}, "seen241+354840"), (95, {65: 0}, KANO),
             (122, {118: 0}, "seen501+354776"), (124, {104: 1}, MINAGI),
             (75, {67: 1}, KANO)] if self.audit.game == "AIR" else
            [(124, {94: 1, 123: 0}, COMMON), (162, {159: 1, 160: 0}, "seen424+110620"),
             (97, {81: 1}, NAYUKI)]
        )
        results = []
        for number, earlier, target in cases:
            site = self.routes.number[number]
            scores = {97: 18} if number == 97 else {}
            for prefix, state in self.routes.paths(self.root(), site, earlier, via=earlier, scores=scores):
                children = self.routes.rows[state]["children"]
                later = {100: 0} if number == 99 else {}
                tails = [next(self.routes.paths(child, target, later), None) for child in children]
                if all(tails):
                    break
            else:
                raise ValueError(("No negative control", site))
            self.new()
            self.play(prefix)
            self.audit.check_menu(self.vm, site)
            save = self.vm.snapshot()
            for pick, (tail, _) in enumerate(tails):
                self.vm.restore(save)
                self.vm.choose(pick)
                self.play(tail)
                self.audit.finish(self.vm, target)
            results.append(dict(number=number, earlier=earlier, score=self.vm.read(("F", 392)),
                                end=target))
        return results
