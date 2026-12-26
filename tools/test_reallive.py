"""Synthetic RealLive regressions. Set REAL_LIVE_ME_ROOT for disc smoke tests."""
from io import StringIO
import json
import os
from pathlib import Path
import struct
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from reallive import play
from reallive.parser import decode
from reallive.seen import archive, expand, MASK
from reallive.vm import load, Player


def command(t, module, op, count=0, variant=0):
    return b"#" + struct.pack("<BBHHB", t, module, op, count, variant)


def number(n):
    return b"$\xff" + struct.pack("<i", n)


def reg(bank, i):
    return b"$" + bytes([bank]) + b"[" + number(i) + b"]"


def write(dest, expr, op=30):
    return dest + b"\\" + bytes([op]) + expr


def packed(body, length):
    data = struct.pack("<II", len(body) + 8, length) + body
    return bytes(b ^ MASK[i % 256] for i, b in enumerate(data))


MENU = command(0, 2, 1, 2) + b"{\n\0\0left\n\0\0right\n\0\0}"
EXIT = command(1, 4, 1203)
F = reg(5, 318)
G = reg(6, 318)


class SeenTests(unittest.TestCase):
    def test_overlap_and_directory(self):
        block = packed(b"\x03ab\x24\x00", 8)
        header = struct.pack("<11I", 464, 10002, 0, 0, 0, 0, 0, 0, 464, 8, len(block))
        record = header.ljust(464, b"\0") + block
        index = bytearray(80000)
        struct.pack_into("<II", index, 42 * 8, 80000, len(record))
        path = Path("synthetic-Seen.txt")
        with patch.object(Path, "read_bytes", return_value=index + record):
            self.assertEqual(list(archive(path)), [(42, b"abababab")])
        with patch.object(Path, "read_bytes", return_value=index + record[:-1]):
            with self.assertRaisesRegex(ValueError, "extent"):
                list(archive(path))

    def test_bad_tokens(self):
        for body in (b"", b"\1", b"\0\0", b"\0\0\0", b"\0\x10\0", b"\1x\x1f\0"):
            with self.subTest(body=body), self.assertRaises(ValueError):
                expand(packed(body, 2), 2)
        with self.assertRaisesRegex(ValueError, "header"):
            expand(packed(b"\1x", 1), 2)


class PlayerTests(unittest.TestCase):
    def test_no_embedded_commands(self):
        data = b"\n#\0" + b'"\x81\x40#$"' + write(F, b"$\xff#\0\1\0") + EXIT
        code = decode(1, data)
        self.assertEqual([op[0] for op in code.values()], ["write", "exit"])
        vm = Player({1: code}, 1)
        self.assertEqual(vm.run(), "exit")
        self.assertEqual(vm.read(("F", 318)), 65571)

    def test_exact_branch_boundaries(self):
        for target in (1, 13, 15, 100):
            with self.subTest(target=target), self.assertRaisesRegex(ValueError, "branch"):
                decode(1, command(0, 1, 0) + struct.pack("<I", target) + MENU + EXIT)
        code = decode(1, command(0, 1, 0) + struct.pack("<I", 12) + b"\n\0\0" + EXIT)
        self.assertEqual(Player({1: code}, 1).run(), "exit")

    def test_reject_unknown_and_truncated_commands(self):
        for bad in (command(0, 1, 99), command(1, 11, 99), command(1, 4, 133),
                    write(F, number(1), 29), write(reg(17, 1), number(1)),
                    command(0, 1, 2) + b"(" + number(0), MENU[:-1], EXIT[:-1]):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                decode(1, EXIT + bad)

    def test_checkpoint_in_call_and_global_restart(self):
        call = command(0, 1, 12, 1) + b"(" + number(2) + b")"
        copy = command(1, 11, 2, 3) + b"(" + F + G + number(2) + b")"
        sub = MENU + write(F, b"$\xc8") + write(reg(5, 319), number(7)) + command(0, 1, 13)
        vm = Player({1: decode(1, call + copy + EXIT), 2: decode(2, sub)}, 1)
        self.assertEqual(vm.run(), "menu")
        self.assertEqual(vm.location, (2, 0))
        save = vm.snapshot()
        for pick in (1, 0, 1):
            vm.restore(save)
            self.assertEqual(vm.globals, {})
            vm.choose(pick)
            self.assertEqual(vm.run(), "exit")
            self.assertEqual(vm.globals, {318: pick, 319: 7})
            self.assertEqual(vm.steps, 1)
        vm.start(2)
        self.assertEqual(vm.read(("F", 318)), 0)
        self.assertEqual(vm.read(("G", 318)), 1)
        self.assertEqual(vm.stack, [])

    def test_score_and_goto_unless(self):
        op = command(0, 1, 2) + b"(" + F + b"\\" + bytes([44]) + number(15) + b")"
        body = write(F, number(18)) + write(F, number(3), 21) + write(F, b"$\xc8", 21)
        prefix = MENU + body + op
        code = decode(1, prefix + struct.pack("<I", len(prefix) + 4 + len(MENU)) + MENU + EXIT)
        vm = Player({1: code}, 1)
        for pick, status in enumerate(("menu", "exit")):
            vm.start(1)
            vm.choose(pick)
            self.assertEqual(vm.run(), status)
            self.assertEqual(vm.trace[-1][-1], not pick)
            self.assertEqual(vm.read(("F", 318)), 15 - pick)

    def test_case_and_string_banks(self):
        case = command(0, 1, 4, 2) + b"(" + F + b"){(" + number(0) + b")"
        skip = len(case) + 11
        body = case + struct.pack("<I", skip) + b"()" + struct.pack("<I", skip + len(MENU)) + b"}"
        vm = Player({1: decode(1, body + MENU + EXIT)}, 1)
        self.assertEqual(vm.run(), "menu")
        vm.start(1)
        vm.write(("F", 318), 1)
        self.assertEqual(vm.run(), "exit")
        string = command(1, 10, 0, 2) + b"(" + reg(18, 5) + b',"file")'
        vm = Player({1: decode(1, string + write(reg(25, 2), number(5)) + EXIT)}, 1)
        vm.run()
        self.assertEqual(vm.read(("S", 5)), "file")
        self.assertEqual(vm.read(("Z", 2)), 5)

    def test_invalid_picks_loops_and_returns(self):
        vm = Player({1: decode(1, MENU + EXIT)}, 1)
        for pick in (-1, 2):
            with self.assertRaises(ValueError):
                vm.choose(pick)
        for data in (command(0, 1, 0) + bytes(4), command(0, 1, 13)):
            with self.assertRaises(ValueError):
                Player({1: decode(1, data)}, 1).run(limit=5)


class ProbeTests(unittest.TestCase):
    def setUp(self):
        self.question = "【空】「どこへ？」".encode("cp932")
        self.menu = MENU.replace(b"left", "左".encode("cp932")).replace(b"right", "右".encode("cp932"))
        call = command(0, 1, 12, 1) + b"(" + number(171) + b")"
        self.scenes = [
            (170, write(F, number(7)) + write(G, number(3)) + call + EXIT),
            (171, b'"#@"' + self.question + self.menu + write(F, b"$\xc8") +
             write(G, F, 20) + write(F, number(7)) + "到着。".encode("cp932") + command(0, 1, 13)),
        ]

    def cli(self, *args, commands=""):
        out = StringIO()
        with (patch("reallive.vm.archive", return_value=self.scenes),
              patch("sys.stdin", StringIO(commands)), patch("sys.stdout", out)):
            play.main(["--game", "AIR", "--me-root", "synthetic", *args])
        return out.getvalue()

    def events(self, *args, **kwargs):
        return [json.loads(line) for line in self.cli("--json", *args, **kwargs).splitlines()]

    def test_interactive_flow_and_rewind_at_exit(self):
        out = self.cli("--interactive", "--flow", "--watch", "F:318", "--watch", "G:318",
                       commands="history 1\nsave\n右\nhistory\nrestore\nhistory 1\ndrop\n1\n\n2\n")
        self.assertIn("prompt: 【空】「どこへ？」\n  1. 左\n  2. 右", out)
        self.assertIn("scene scene=171", out)
        self.assertEqual(out.count("[171+4] 【空】「どこへ？」"), 3)
        self.assertEqual(out.count("到着。"), 1)
        self.assertIn("save depth=1", out)
        self.assertIn("restore depth=1", out)
        self.assertIn("drop depth=0", out)
        self.assertIn("index=2 text=右", out)
        self.assertIn("index=1 text=左", out)
        self.assertEqual(out.count("exit scene=170"), 2)
        self.assertIn("register=G:318 before=3 after=4", out)
        self.assertIn("register=F:318 before=7 after=1", out)
        self.assertIn("register=F:318 before=1 after=7", out)
        self.assertIn("register=F:318 before=7 after=0", out)

    def test_disk_snapshots_resume_call_and_reject_tampering(self):
        with TemporaryDirectory() as folder:
            menu = Path(folder) / "menu state.json"
            end = Path(folder) / "end.json"
            self.cli("--interactive", commands=f"save-file {menu}\n")
            rows = self.events("--load-state", str(menu), "--watch", "G:318", "--watch", "F:318",
                               "--history", "1", "--save-state", str(end), "2")
            self.assertEqual(rows[1], dict(event="history", scene=171, offset=4,
                                           speaker="空", text="「どこへ？」"))
            self.assertEqual(rows[2]["options"], ["左", "右"])
            self.assertEqual([(r["register"], r["before"], r["after"]) for r in rows
                              if r["event"] == "watch"],
                             [("F:318", 7, 1), ("G:318", 3, 4), ("F:318", 1, 7)])
            self.assertEqual([r["event"] for r in rows[-2:]], ["exit", "save-file"])
            resumed = self.events("--load-state", str(end), "--interactive", commands="history 1\n")
            self.assertEqual(resumed[-1]["text"], "到着。")
            data = json.loads(end.read_bytes())
            data["state"]["globals"][0][1] += 1
            end.write_text(json.dumps(data), encoding="utf-8")
            with patch("sys.stderr", new_callable=StringIO) as err, self.assertRaises(SystemExit):
                self.cli("--load-state", str(end))
            self.assertIn("SHA-256 mismatch", err.getvalue())

    def test_history_bounds_and_skipped_text(self):
        prefix = b"".join(f'"{i}"'.encode() for i in range(1001))
        jump = command(0, 1, 0) + struct.pack("<I", len(prefix) + 12 + len(self.question))
        body = prefix + jump + self.question + MENU + EXIT
        vm = Player({1: decode(1, body, capture=True)}, 1)
        self.assertEqual(vm.run(), "menu")
        self.assertEqual(len(vm.history), 1000)
        self.assertEqual((vm.history[0].text, vm.history[-1].text), ("1", "1000"))
        with self.assertRaisesRegex(ValueError, "branch"):
            decode(1, command(0, 1, 0) + struct.pack("<I", 13) + self.question + EXIT, capture=True)
        for bad in ("0", "1001"):
            with patch("sys.stderr", StringIO()), self.assertRaises(SystemExit):
                self.cli("--interactive", commands=f"history {bad}\n")
        with patch("sys.stderr", StringIO()), self.assertRaises(SystemExit):
            self.cli("0")

    def test_guide_handoff_by_site_and_physical_number(self):
        from pak_search import MENU as STEAM_MENU
        from reallive.audit import Audit
        from reallive.sites import MISUZU

        first, second = "seen170+30", "seen170+60"
        audit = Audit.__new__(Audit)
        audit.game = "AIR"
        audit.program = {170: decode(170, MENU + self.question + MENU + EXIT, capture=True)}
        audit.bundle = dict(rows=[], roots={}, paths=[dict(
            entry="seen170", plan="seen170/0", history=0, exit=("seen241", 415282),
            answers=[("seen170", 30, 1), ("seen170", 60, 0)])])
        audit.menus = {}
        audit.anchors = {k: dict(options=[["", "", "left"], ["", "", "right"]]) for k in (first, second)}
        audit.nodes = audit.anchors
        audit.catalog = {"notes": audit.nodes}
        with (patch("reallive.audit.Audit", return_value=audit),
              patch("reallive.planner.solve") as solve, patch.object(audit, "steam", create=True) as steam):
            steam.code = {("seen170", n): (STEAM_MENU,) for n in (30, 60)}
            for until in ("2", second):
                rows = self.events("--guide", MISUZU, "--until", until, "--interactive", commands="2\n")
                self.assertEqual([r["index"] for r in rows if r["event"] == "pick"], [2, 2])
                self.assertEqual(rows[3]["site"], second)
                self.assertEqual(rows[3]["prompt"], "【空】「どこへ？」")
                self.assertEqual(rows[-1]["event"], "exit")
            solve.assert_called_with(audit)
            with patch("sys.stderr", StringIO()), self.assertRaises(SystemExit):
                self.cli("--guide", MISUZU, "--until", "seen170+99")


class MemorialTests(unittest.TestCase):
    def test_local_archives(self):
        root = os.environ.get("REAL_LIVE_ME_ROOT")
        if not root:
            self.skipTest("Set REAL_LIVE_ME_ROOT to the parent of air/ and kanon/")
        for game, entry, count in (("AIR", 170, 124), ("Kanon", 50, 163)):
            with self.subTest(game=game):
                program = load(Path(root) / game.lower(), game)
                self.assertEqual(sum(i[0] == "menu" for code in program.values()
                                     for i in code.values()), count)
                self.assertEqual(Player(program, entry).run(), "menu")
