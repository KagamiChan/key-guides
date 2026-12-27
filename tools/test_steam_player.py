"""Repository-only Steam session checks against pinned exit witnesses."""
from contextlib import redirect_stdout
from io import StringIO
import json
import unittest
from unittest.mock import patch

from reallive.steam import Steam, main


DREAM = "000000000100000000001000110001000000000000100"
KANON = "0000000110100010100000000010000100000000100010000001000100000000000000000001"


class SteamTests(unittest.TestCase):
    def play(self, vm, picks, exit_site):
        for pick in picks:
            self.assertEqual(vm.run(), "menu")
            vm.choose(vm.state.site, int(pick))
        self.assertEqual(vm.run(), "ending")
        self.assertEqual(vm.state.site, exit_site)
        self.assertEqual(vm.run(), "title")

    def test_dream_requires_explicit_bird_restart(self):
        vm = Steam("AIR")
        self.play(vm, DREAM, "seen241+415282")
        self.assertEqual(sum(vm.state.carry), 23)
        self.assertEqual(vm.state.guards["seen241+351948:True"], 45)
        self.assertEqual(vm.run(), "title")
        vm.enter_bird()
        self.assertEqual(set(vm.state.regs), set(range(12001, 12070)))
        self.play(vm, "000010000100", "seen420+355798")
        answers = vm.state.answers
        with self.assertRaises(ValueError):
            vm.replay("seen170", 0, answers, "seen420+355798")
        self.assertEqual(vm.state.site, "seen241+415282")
        result = vm.replay("seen170", 0, answers, "seen420+355798", enter_bird=True)
        self.assertEqual(sum(result[2]), 23)

    def test_kanon_observations_and_restart(self):
        vm = Steam("Kanon")
        self.play(vm, KANON, "seen288+385918")
        scores, guards, carry, regs = vm.replay("seen050", 0, vm.state.answers, "seen288+385918")
        self.assertEqual(scores[-1], (13, 1, 4))
        self.assertEqual(guards["seen288+225386:True"], 76)
        self.assertEqual(carry, [])
        self.assertEqual(regs[12002], 1)
        for mask in range(4):
            vm.start(history=mask)
            self.assertEqual(vm.state.regs, {12001: mask & 1, 12002: mask >> 1})
            self.assertFalse(vm.state.answers)

    def test_branch_checkpoint(self):
        vm = Steam("AIR")
        self.assertEqual(vm.run(), "menu")
        saved = vm.snapshot()
        vm.choose(saved.site, 0)
        self.assertEqual(vm.run(), "menu")
        first = vm.snapshot()
        vm.restore(saved)
        vm.choose(saved.site, 1)
        self.assertEqual(vm.run(), "menu")
        self.assertNotEqual(vm.state.trace, first.trace)
        fresh = Steam("AIR")
        fresh.run()
        fresh.choose(saved.site, 1)
        fresh.run()
        self.assertEqual(vm.state, fresh.state)
        vm.restore(saved)
        vm.choose(saved.site, 0)
        vm.run()
        self.assertEqual(vm.state, first)

    def test_rejection_preserves_pending_menu(self):
        vm = Steam("Kanon")
        vm.run()
        saved = vm.snapshot()
        for site, pick in [(saved.site, -1), (saved.site, saved.pending), ("seen050+40286", 0)]:
            with self.assertRaises(ValueError):
                vm.choose(site, pick)
        with self.assertRaises(ValueError):
            vm.restore(Steam("AIR").snapshot())
        self.assertEqual(vm.state, saved)

    def test_limit_preserves_raw_successor_and_unknown_stops_in_place(self):
        vm = Steam("Kanon")
        self.assertEqual(vm.run(limit=1), "step_limit")
        self.assertEqual(vm.state.site, "event000+32")
        self.assertEqual(vm.state.stack, [("seen050", 10634)])
        saved = vm.snapshot()
        self.assertEqual(vm.run(), "menu")
        key = vm.state.scene, vm.state.pc
        vm.restore(saved)
        vm.code[key] = (0xFFFF, None, key[1] + 4)
        self.assertEqual(vm.run(), "unsupported")
        self.assertEqual(vm.state.site, "seen050+14070")
        self.assertEqual(vm.state.trace[-1][-1], 0xFFFF)

    def test_interactive_rewind_and_numbering(self):
        out = StringIO()
        with redirect_stdout(out), patch("builtins.input", side_effect=["save", "1", "restore", "2", ""]):
            main(["--game", "AIR", "--interactive"])
        summary = json.loads(out.getvalue().splitlines()[-1])
        self.assertEqual(summary["menus"], [["seen170+28458", 1]])
