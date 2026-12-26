"""Deterministic RealLive story player for the two ME_ALL builds."""
from bisect import bisect_left
from collections import deque
from dataclasses import dataclass
import operator
from typing import NamedTuple

from .parser import decode
from .seen import archive

OPS = {
    0: operator.add, 1: operator.sub, 2: operator.mul, 3: lambda a, b: int(a / b),
    4: operator.mod, 40: operator.eq, 41: operator.ne, 42: operator.le,
    43: operator.lt, 44: operator.ge, 45: operator.gt, 60: operator.and_, 61: operator.or_,
}


def story_guard(test):
    """Omit repeated display-mode tests from traces only."""
    if not isinstance(test, tuple) or len(test) != 3:
        return True
    left = test[1]
    if isinstance(left, tuple) and left[0] == "B":
        return False
    return left not in (("F", 1107), ("F", 2), ("F", 4))


def load(root, game, *, capture=False):
    program = {}
    for scene, data in archive(root, game):
        if scene < 9000 or scene == 9070:
            program[scene] = decode(scene, data, capture=capture)
        elif scene == 9032 and game == "AIR":
            # Stop after computing G12, before the title transition and input loop.
            program[scene] = decode(scene, data, stop=735, capture=capture)
    return program


HISTORY_LIMIT = 1000


class Line(NamedTuple):
    scene: int
    offset: int
    speaker: str | None
    text: str


@dataclass
class Snapshot:
    scene: int
    pc: int
    stack: list
    story: dict
    globals: dict
    result: int
    steps: int
    transfer: tuple | None
    history: deque[Line]


class Player:
    def __init__(self, program, scene, globals=None, *, watch=(), observe=None):
        self.program = program
        self.offsets = {s: list(rows) for s, rows in program.items()}
        self.globals = dict(globals or {})
        self.watch = watch
        self.observe = observe
        self.start(scene)

    def start(self, scene):
        """Start a new chapter retaining just the persistent bank."""
        self.scene = scene
        self.pc = self.offsets[scene][0]
        self.story = {}
        self.stack = []
        self.result = self.steps = 0
        self.transfer = None
        self.trace = []
        self.history = deque(maxlen=HISTORY_LIMIT)

    def snapshot(self):
        return Snapshot(self.scene, self.pc, self.stack.copy(), self.story.copy(),
                        self.globals.copy(), self.result, self.steps, self.transfer,
                        self.history.copy())

    def restore(self, state):
        self.scene, self.pc = state.scene, state.pc
        self.stack, self.story = state.stack.copy(), state.story.copy()
        self.globals = state.globals.copy()
        self.result, self.steps, self.transfer = state.result, state.steps, state.transfer
        self.history = state.history.copy()
        self.trace = []

    def read(self, expr):
        if isinstance(expr, int):
            return expr
        if expr == "R":
            return self.result
        if len(expr) == 3:
            op, left, right = expr
            return OPS[op](self.read(left), self.read(right))
        bank, index = expr
        index = self.read(index)
        if bank == "G":
            return self.globals.get(index, 0)
        return self.story.get((bank, index), "" if bank == "S" else 0)

    def write(self, dest, value):
        bank, index = dest
        index = self.read(index)
        if self.observe and (bank, index) in self.watch:
            old = self.read((bank, index))
            if old != value:
                self.observe("watch", scene=self.scene, offset=self.pc,
                             register=f"{bank}:{index}", before=old, after=value)
        if bank == "G":
            self.globals[index] = value
        else:
            self.story[bank, index] = value

    @property
    def location(self):
        return self.scene, self.pc

    @property
    def instruction(self):
        return self.program[self.scene][self.pc]

    def choose(self, index):
        ins = self.instruction
        if ins[0] != "menu" or not 0 <= index < len(ins[1]):
            raise ValueError(f"Invalid choice {index} at {self.location}")
        self.result = index
        self.steps += 1
        self.pc = self.offsets[self.scene][bisect_left(self.offsets[self.scene], self.pc) + 1]

    def run(self, limit=200000):
        """Run to a choice or return to title. Observe guards after N answers."""
        scene = self.scene
        offsets = self.offsets[scene]
        code = self.program[scene]
        n = bisect_left(offsets, self.pc)
        for _ in range(limit):
            if n >= len(offsets):
                raise ValueError(f"Fell off scenario {scene}")
            pc = offsets[n]
            ins = code[pc]
            op = ins[0]
            n += 1
            self.scene, self.pc = scene, pc
            if op in ("menu", "exit"):
                if op == "exit" and self.stack:
                    raise ValueError(f"Unbalanced exit {scene}+{pc}")
                return op
            if op == "text":
                self.history.append(Line(scene, pc, ins[1], ins[2]))
            elif op == "write":
                _, dest, action, source = ins
                value = self.read(source)
                if action != 30:
                    value = OPS[action - 20](self.read(dest), value)
                self.write(dest, value)
            elif op == "unless":
                test = ins[1]
                passed = bool(self.read(test))
                if scene < 800 and story_guard(test):
                    self.trace.append((self.steps, scene, pc, passed))
                if not passed:
                    n = bisect_left(offsets, ins[2])
            elif op in ("jump", "gosub"):
                if op == "gosub":
                    self.stack.append((scene, n))
                n = bisect_left(offsets, ins[1])
            elif op == "case":
                cases = ins[2]
                target = cases.get(self.read(ins[1]), cases.get(None))
                if target is not None:
                    n = bisect_left(offsets, target)
            elif op in ("call", "go", "return"):
                if op == "return":
                    if not self.stack:
                        raise ValueError(f"Unmatched return {scene}+{pc}")
                    scene, n = self.stack.pop()
                else:
                    if ins[2] != 0:
                        raise ValueError(f"Unsupported entry point {ins}")
                    if op == "call":
                        self.stack.append((scene, n))
                    elif ins[1] in (8995, 8504):
                        self.transfer = scene, pc
                    scene, n = ins[1], 0
                offsets = self.offsets[scene]
                code = self.program[scene]
                if self.observe and self.scene != scene:
                    self.observe("scene", scene=scene, offset=offsets[n],
                                 source=self.location)
            elif op == "copy":
                _, (src, i), (dst, j), length = ins
                values = [self.read((src, i + k)) for k in range(length)]
                for k, value in enumerate(values):
                    self.write((dst, j + k), value)
            elif op == "setarray":
                bank, start = ins[1]
                for k, expr in enumerate(ins[2:]):
                    self.write((bank, start + k), self.read(expr))
            elif op == "string":
                self.write(ins[1], ins[2])
            elif op == "append":
                self.write(ins[1], self.read(ins[1]) + self.read(ins[2]))
            elif op == "format":
                self.write(ins[1], str(self.read(ins[2])).zfill(ins[3]))
            elif op == "mouse":
                # Advance the final click wait in Kanon's credits.
                for dest, value in zip(ins[1], (0, 0, 2 if (scene, pc) == (8504, 8094) else 0, 0)):
                    self.write(dest, value)
            elif op == "input":
                # No keyboard input. Animation timers have finished.
                self.result = 2**31 - 1 if ins[1] == 114 else 0
            else:
                raise ValueError(f"Unsupported operation {scene}+{pc} {op}")
        raise ValueError(f"Instruction limit at {scene}+{pc}")
