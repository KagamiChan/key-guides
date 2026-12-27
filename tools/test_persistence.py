"""Check archive observations without conflating the two editions."""
from collections import deque
import json
import os
from pathlib import Path
import unittest

import air_graph
import kanon_graph
from audit_persistence import MARKER, marker_tail
from extract_source import SOURCE
from pak_search import EXIT
from reallive.vm import Player, load


class MarkerTests(unittest.TestCase):
    def test_reject_same_distance_with_different_intervening_opcode(self):
        records = {0: (MARKER, bytes(6) + b"\x03\0", 8), 8: (0x16B, b"", 14), 14: (EXIT, b"", 22)}
        self.assertEqual(marker_tail(records, 0), (3, 14))
        records[8] = (0x10F, b"", 14)
        with self.assertRaises(ValueError):
            marker_tail(records, 0)


def routes(game):
    vm = json.loads((SOURCE / game / "vm.json").read_bytes())
    code = {(s, i): (op, arg, after) for s, i, op, arg, after in vm["program"]}
    roots, rows, *_ = (air_graph if game == "AIR" else kanon_graph).graph(code)

    def picks(root, goal, *, after=None):
        pending = deque([(roots[root], [], after is None)])
        seen = set()
        while pending:
            i, path, active = pending.popleft()
            if (i, active) in seen:
                continue
            seen.add((i, active))
            (scene, pc), children = rows[i]
            if f"{scene}+{pc}" == after:
                path, active = [], True
            if active and f"{scene}+{pc}" == goal:
                return path
            pending.extend((child, path + [j], active) for j, child in enumerate(children))
        raise ValueError(goal)

    return picks


@unittest.skipUnless(os.getenv("REAL_LIVE_ME_ROOT"), "Set REAL_LIVE_ME_ROOT for Memorial Edition replay")
class MemorialPersistence(unittest.TestCase):
    def play(self, vm, scene, path=()):
        vm.start(scene)
        for j in path:
            self.assertEqual(vm.run(), "menu")
            vm.choose(j)
        self.assertEqual(vm.run(), "exit")

    def test_air_title_and_record(self):
        vm = Player(load(Path(os.environ["REAL_LIVE_ME_ROOT"]) / "air", "AIR"), 170)
        picks = routes("AIR")
        for goal, flag, level in (("seen241+415282", 16, 0), ("seen501+483426", 15, 0),
                                  ("seen610+295948", 14, 1)):
            self.play(vm, 170, picks(0, goal))
            self.assertEqual(vm.read(("G", flag)), 1)
            self.play(vm, 9032)
            self.assertEqual(vm.read(("G", 12)), level)
        saved = [vm.read(("G", i)) for i in range(300, 400)]
        self.play(vm, 700)
        self.play(vm, 9032)
        self.assertEqual(vm.read(("G", 12)), 2)
        vm.start(163)
        self.assertEqual(vm.run(), "menu")
        self.assertEqual([vm.read(("F", i)) for i in range(300, 399)], saved[:-1])
        self.play(vm, 163, picks(0, "seen420+355798", after="seen241+415282"))
        self.play(vm, 9032)
        self.assertEqual(vm.read(("G", 12)), 3)

    def test_kanon_reentry_and_clear(self):
        vm = Player(load(Path(os.environ["REAL_LIVE_ME_ROOT"]) / "kanon", "Kanon"), 50)
        picks = routes("Kanon")
        self.play(vm, 50, picks(0, "seen288+385918"))
        self.assertEqual(vm.read(("G", 3)), 1)
        self.assertEqual(vm.read(("G", 4)), 0)
        self.play(vm, 50, picks(2, "seen248+235764"))
        self.assertIn((268, 4294, True), [row[1:] for row in vm.trace])
        self.play(vm, 50, picks(2, "seen401+340446"))
        self.assertEqual([vm.read(("G", i)) for i in (3, 4)], [1, 1])
