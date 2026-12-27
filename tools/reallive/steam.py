"""Play retained Steam rows offline. Omitted records require the pinned PAK
and are outside this player. Snapshots are in-memory VM checkpoints.

Use --interactive with one-based choices, save, restore, drop or blank to
stop. At an ending use title, then bird after the DREAM carry exit. Both
that transition and Kanon history seeding are model assumptions.

Steam(game).run() stops at a menu, ending, title, unsupported operation or
step limit. Pass state.site and a zero-based pick to choose(). The trace
records (scene, raw fetch PC, retained PC, opcode) in execution order.
"""
import argparse
from bisect import bisect_left
from collections import Counter, defaultdict
from copy import deepcopy
from dataclasses import dataclass, field
import json
from pathlib import Path
import sys

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from air_graph import BIRD, ENTRIES, SAVE
from kanon_graph import CLEAR_BITS
from pak_search import ADD, CALL, COPY, EXIT, JUMPS, MENU, RETURN, SET, SUB, TEST, TRANSFER
from steam_model import BUILDS, filtered_counts


SOURCE = Path(__file__).resolve().parents[2] / "data" / "source"


@dataclass
class Session:
    digest: str
    scene: str
    pc: int
    regs: Counter
    history: int
    stack: list = field(default_factory=list)
    pending: int | None = None
    stop: str | None = None
    answers: list = field(default_factory=list)
    trace: list = field(default_factory=list)
    scores: list = field(default_factory=list)
    guards: dict = field(default_factory=dict)
    carry: list = field(default_factory=list)

    @property
    def site(self):
        return f"{self.scene}+{self.pc}"


class Steam:
    def __init__(self, game):
        model = json.loads((SOURCE / game / "vm.json").read_bytes())
        if model["game"] != game or (model["app"], model["build"], model["sha256"]) != BUILDS[game]:
            raise ValueError("Wrong Steam build")
        filtered_counts(model)
        self.game = game
        self.digest = model["sha256"]
        self.code = {(s, pc): (op, arg, after) for s, pc, op, arg, after in model["program"]}
        self.offsets = defaultdict(list)
        for scene, pc in sorted(self.code):
            self.offsets[scene].append(pc)
        self.start()

    def start(self, entry=None, history=0):
        """Assume admission and seed only the two modeled Kanon clear bits."""
        entries = ENTRIES if self.game == "AIR" else ("seen050",)
        if entry is None:
            entry = entries[0]
        histories = range(4) if self.game == "Kanon" else (0,)
        if entry not in entries or type(history) is not int or history not in histories:
            raise ValueError(f"Invalid entry or history for {self.game}")
        regs = Counter()
        if self.game == "Kanon":
            regs.update({r: int(bool(history & bit)) for r, bit in CLEAR_BITS.items()})
        self.state = Session(self.digest, entry, 0, regs, history)

    def enter_bird(self):
        """Assume a title restart with only the DREAM projection retained."""
        s = self.state
        if s.stop != "title" or (s.scene, s.pc) != SAVE or not s.carry:
            raise ValueError("Expected title after the DREAM carry exit")
        s.regs = Counter(dict(enumerate(s.carry, 12001)))
        s.scene, s.pc, s.stop = BIRD, 0, None

    def snapshot(self):
        return deepcopy(self.state)

    def restore(self, saved):
        if saved.digest != self.digest:
            raise ValueError("Wrong Steam build")
        self.state = deepcopy(saved)

    def choose(self, site, pick):
        s = self.state
        if (s.pending is None or site != s.site or type(pick) is not int
                or not 0 <= pick < s.pending):
            raise ValueError(f"Invalid choice {site} [{pick}] at {s.site}")
        _, (reg, _), after = self.code[s.scene, s.pc]
        s.scores.append((s.regs[6005], s.regs[6002], s.regs[6003]))
        s.answers.append((site, pick))
        s.regs[reg] = pick
        s.pc, s.pending, s.stop = after, None, None

    def run(self, limit=10000):
        """Pause on EXIT before advancing to title. A step limit is resumable."""
        s = self.state
        if s.stop == "ending":
            s.stop = "title"
        if s.stop in ("menu", "title", "unsupported"):
            return s.stop
        for _ in range(limit):
            s.stop = self._step()
            if s.stop:
                return s.stop
        s.stop = "step_limit"
        return s.stop

    def _step(self):
        s = self.state
        offsets = self.offsets.get(s.scene, ())
        index = bisect_left(offsets, s.pc)
        if index == len(offsets):
            return "unsupported"
        raw = s.pc
        s.pc = offsets[index]
        op, args, after = self.code[s.scene, s.pc]
        s.trace.append((s.scene, raw, s.pc, op))
        regs = s.regs
        if op == MENU:
            s.pending = args[1]
            return "menu"
        if op in (1, SET):
            regs[args[0]] = args[1]
        elif op == COPY:
            regs[args[0]] = regs[args[1]]
        elif op in (ADD, SUB):
            regs[args[0]] += args[1]
        elif op == TEST:
            reg, cmp, value, target = args
            x = regs[reg]
            ok = {"==": x == value, "!=": x != value, "<=": x <= value}.get(cmp)
            if ok is None:
                return "unsupported"
            s.guards[f"{s.site}:{ok}"] = len(s.answers)
            if not ok:
                after = target
        elif op in JUMPS:
            after = args
        elif op == TRANSFER:
            s.scene, after = args, 0
        elif op == CALL:
            s.stack.append((s.scene, after))
            s.scene, after = args
        elif op in (RETURN, 0x119) and s.stack:
            s.scene, after = s.stack.pop()
        elif op == EXIT and not s.stack:
            if (s.scene, s.pc) == SAVE:
                s.carry = [regs[i] for i in range(12001, 12070)]
            return "ending"
        else:
            return "unsupported"
        s.pc = after

    def replay(self, entry, history, answers, end, *, enter_bird=False):
        """Collect differential observations, requiring an explicit chapter transition."""
        self.start(entry, history)
        for site, pick in answers:
            stop = self.run()
            if stop == "ending" and enter_bird:
                self.run()
                self.enter_bird()
                enter_bird = False
                stop = self.run()
            if stop != "menu":
                raise ValueError((stop, self.state.site, site))
            self.choose(site, pick)
        stop = self.run()
        s = self.state
        if stop != "ending" or s.site != end or enter_bird:
            raise ValueError((stop, s.site, end, len(s.answers)))
        return s.scores, s.guards, s.carry, s.regs


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--game", required=True, choices=BUILDS)
    parser.add_argument("--scene", type=int, help="Chapter entry number")
    parser.add_argument("--history", type=int, default=0, help="Kanon clear mask (0–3)")
    parser.add_argument("--interactive", action="store_true")
    parser.add_argument("answers", type=int, nargs="*", help="One-based menu choices")
    args = parser.parse_args(argv)
    vm = Steam(args.game)
    try:
        entry = None if args.scene is None else f"seen{args.scene:03}"
        vm.start(entry, args.history)
        for number in args.answers:
            if vm.run() != "menu":
                parser.error(f"Unexpected answer at {vm.state.site} ({vm.state.stop})")
            vm.choose(vm.state.site, number - 1)
        vm.run()
        if args.interactive:
            menus = json.loads((SOURCE / args.game / "menus.json").read_bytes())
            saves = []
            while vm.state.stop in ("menu", "ending", "title"):
                s = vm.state
                print(s.stop, s.site)
                if s.pending:
                    for i, option in enumerate(menus[s.site]["options"], 1):
                        print(i, option["ja"])
                try:
                    command = input("> ").strip()
                except EOFError:
                    break
                if not command:
                    break
                if command == "save":
                    saves.append(vm.snapshot())
                elif command == "restore" and saves:
                    vm.restore(saves[-1])
                elif command == "drop" and saves:
                    saves.pop()
                elif command == "title" and s.stop == "ending":
                    vm.run()
                elif command == "bird" and s.stop == "title" and s.carry:
                    vm.enter_bird()
                    vm.run()
                elif s.pending and command.isdecimal() and 1 <= int(command) <= s.pending:
                    vm.choose(s.site, int(command) - 1)
                    vm.run()
                else:
                    print("Invalid command or choice")
        s = vm.state
        print(json.dumps(dict(status=s.stop, location=s.site, options=s.pending or 0,
                              menus=s.answers)))
        if s.stop in ("unsupported", "step_limit"):
            raise SystemExit(1)
    except ValueError as error:
        parser.error(str(error))


if __name__ == "__main__":
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")
    main()
