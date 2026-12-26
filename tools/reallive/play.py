"""Play a Memorial Edition script to a menu or ending and inspect live branches."""
import argparse
import json
from pathlib import Path
import subprocess
import sys

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from reallive.parser import BANKS
from reallive.sites import EVENTS, EXITS
from reallive.state import load_state, save_state
from reallive.vm import HISTORY_LIMIT, Player, load


PROGRESSION = {
    "AIR": {("G", i) for i in (12, 14, 15, 16, 17, 18, 318)},
    "Kanon": {("F", 390), ("F", 391), ("F", 392), ("G", 3), ("G", 4)},
}


def register(value):
    bank, _, index = value.partition(":")
    if bank not in BANKS.values() or not index.isdecimal():
        raise ValueError(f"Expected BANK:INDEX, got {value}")
    return bank, int(index)


def count(value):
    if not value.isdecimal() or not 1 <= int(value) <= HISTORY_LIMIT:
        raise ValueError(f"Expected history count 1–{HISTORY_LIMIT}")
    return int(value)


def dialogue(speaker, text):
    return f"【{speaker}】{text}" if speaker else text


class Session:
    def __init__(self, args, program, entry):
        self.args = args
        self.flow = any((args.flow, args.json, args.interactive, args.history, args.watch))
        self.vm = Player(program, entry, watch=PROGRESSION[args.game].union(args.watch),
                         observe=self.emit if self.flow else None)
        self.saves = []
        self.menus = []

    def emit(self, event, **fields):
        if not self.flow:
            return
        if self.args.json:
            print(json.dumps(dict(event=event, **fields), ensure_ascii=False), flush=True)
        elif event == "history":
            print(f"  [{fields['scene']}+{fields['offset']}]",
                  dialogue(fields["speaker"], fields["text"]), flush=True)
        else:
            options = fields.pop("options", ())
            prompt = fields.pop("prompt", None)
            print(event, *(f"{key}={value}" for key, value in fields.items() if value is not None))
            if prompt:
                print(f"  prompt: {prompt}")
            for index, label in enumerate(options, 1):
                print(f"  {index}. {label}")
            sys.stdout.flush()

    def scene(self):
        self.emit("scene", scene=self.vm.scene, offset=self.vm.pc)

    def reset(self, reason, action, state):
        """Report changes across a rewind or a chapter reset separately from writes."""
        vm = self.vm
        before = {key: vm.read(key) for key in sorted(vm.watch)}
        action(state)
        for key, value in before.items():
            current = vm.read(key)
            if value != current:
                self.emit("watch", scene=vm.scene, offset=vm.pc, register=f"{key[0]}:{key[1]}",
                          before=value, after=current, reason=reason)

    def history(self, n):
        for line in list(self.vm.history)[-n:]:
            self.emit("history", **line._asdict())

    def show(self, site=None):
        vm = self.vm
        if self.args.history:
            self.history(self.args.history)
        if vm.instruction[0] == "menu":
            last = vm.history[-1] if vm.history else None
            self.emit("menu", scene=vm.scene, offset=vm.pc, site=site,
                      prompt=dialogue(last.speaker, last.text) if last else None,
                      options=vm.instruction[1])
        else:
            end = next((key for key, loc in EXITS[self.args.game].items()
                        if loc == (vm.transfer or vm.location)), None)
            self.emit("exit", scene=vm.scene, offset=vm.pc, transfer=vm.transfer, site=end,
                      score=vm.read(("F", 392)))

    def choose(self, pick):
        vm = self.vm
        if vm.instruction[0] != "menu":
            raise ValueError(f"Extra answer after {vm.location}")
        options = vm.instruction[1]
        if not 0 <= pick < len(options):
            raise ValueError(f"Expected choice 1–{len(options)} at {vm.location}")
        self.emit("pick", scene=vm.scene, offset=vm.pc, index=pick + 1, text=options[pick])
        if not self.flow:
            self.menus.append([*vm.location, pick])
        vm.choose(pick)

    def autoplay(self, audit, prior, plan, until):
        vm = self.vm
        self.scene()
        guard = EVENTS[audit.game].get(self.args.guide)
        observed = False
        for i, chapter in enumerate(prior + plan):
            if i:
                self.reset("start", vm.start, chapter.scene)
                self.scene()
            for site, pick in chapter.answers:
                audit.check_menu(vm, site)
                self.show(site)
                if i >= len(prior) and site == until:
                    return
                self.choose(pick)
            audit.finish(vm, chapter.end)
            self.show()
            if i >= len(prior) and guard:
                observed |= any((s, pc if passed else -pc) == guard for _, s, pc, passed in vm.trace)
        if guard and not observed:
            raise ValueError(f"Missing ME event guard for {self.args.guide}")

    def save_file(self, path):
        if path.resolve().is_relative_to(self.args.me_root.resolve()):
            raise ValueError("Save snapshots outside the game directory")
        save_state(path, self.args.game, self.vm)
        self.emit("save-file", path=str(path))

    def command(self, raw):
        vm = self.vm
        cmd, _, arg = raw.partition(" ")
        if cmd == "history":
            self.history(count(arg.strip()) if arg else 20)
        elif cmd == "save-file":
            if not arg.strip():
                raise ValueError("Expected save-file <path>")
            self.save_file(Path(arg.strip()))
        elif raw in ("save", "restore", "drop"):
            if raw == "save":
                self.saves.append(vm.snapshot())
            elif not self.saves:
                raise ValueError("No saved checkpoint")
            elif raw == "drop":
                self.saves.pop()
            else:
                self.reset("restore", vm.restore, self.saves[-1])
            self.emit(raw, depth=len(self.saves), scene=vm.scene, offset=vm.pc)
            if raw == "restore":
                self.show()
        else:
            if vm.instruction[0] != "menu":
                raise ValueError("At ending. Restore a checkpoint or stop.")
            options = vm.instruction[1]
            if raw.isdecimal():
                pick = int(raw) - 1
            elif options.count(raw) == 1:
                pick = options.index(raw)
            else:
                raise ValueError("Expected a choice number or a unique exact label")
            self.choose(pick)
            vm.run()
            self.show()

    def replay(self):
        args, vm = self.args, self.vm
        if args.load_state:
            vm.restore(load_state(args.load_state, args.game, vm.program))
        self.scene()
        vm.run()
        self.show()
        for answer in args.answers:
            self.choose(answer - 1)
            vm.run()
            self.show()

    def finish(self):
        args, vm = self.args, self.vm
        if args.interactive:
            tty = sys.stdin.isatty()
            while True:
                if tty:
                    print(f"{vm.instruction[0]}> ", end="", file=sys.stderr, flush=True)
                raw = sys.stdin.readline().strip()
                if not raw:
                    break
                try:
                    self.command(raw)
                except (ValueError, OSError) as error:
                    if not tty:
                        raise
                    self.emit("input-error", message=str(error))
        if args.save_state:
            self.save_file(args.save_state)
        if not self.flow:
            status = vm.instruction[0]
            print(json.dumps(dict(menus=self.menus, status=status, location=vm.location,
                                  options=len(vm.instruction[1]) if status == "menu" else 0,
                                  transfer=vm.transfer, score=vm.read(("F", 392)))))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--me-root", type=Path, required=True)
    parser.add_argument("--game", choices=["AIR", "Kanon"], required=True)
    start = parser.add_mutually_exclusive_group()
    start.add_argument("--scene", type=int, help="Override the new-game scenario")
    start.add_argument("--load-state", type=Path, help="Resume a saved menu or ending")
    start.add_argument("--guide", help="Replay a compiled exit or event from a clean start")
    parser.add_argument("--until", help="Stop before answering this Steam site or physical menu number")
    parser.add_argument("--save-state", type=Path, help="Save the final menu or ending")
    parser.add_argument("--flow", action="store_true", help="Trace scenes, choices and progression")
    parser.add_argument("--json", action="store_true", help="Emit flow as JSONL")
    parser.add_argument("--interactive", action="store_true", help="Read choices and commands from stdin")
    parser.add_argument("--watch", type=register, action="append", default=[], metavar="BANK:INDEX")
    parser.add_argument("--history", type=count, metavar="N", help="Show the last 1–1000 lines at each stop")
    parser.add_argument("answers", type=int, nargs="*", help="One-based menu choices")
    args = parser.parse_args(argv)
    if args.until and not args.guide:
        parser.error("--until requires --guide")
    if args.guide and args.answers:
        parser.error("Use --interactive to take over a guide at --until")
    try:
        if args.guide:
            from reallive.audit import Audit
            from reallive.planner import guide
            audit = Audit(args.game, args.me_root, capture=True)
            prior, plan, until = guide(audit, args.guide, args.until)
            session = Session(args, audit.program, (prior or plan)[0].scene)
            session.autoplay(audit, prior, plan, until)
        else:
            entry = args.scene if args.scene is not None else (170 if args.game == "AIR" else 50)
            program = load(args.me_root, args.game, capture=True)
            if entry not in program:
                parser.error(f"Unknown scenario {entry}")
            session = Session(args, program, entry)
            session.replay()
        session.finish()
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")
    main()
