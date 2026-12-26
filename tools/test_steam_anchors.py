"""Public checks of localized Steam menu bindings, without private archives."""
from hashlib import sha256
import json
from pathlib import Path
from struct import pack
import unittest

from steam_records import MENU, TEST
from steam_anchors import menu_contexts, prompt_fields, reachable_prompts


ROOT = Path(__file__).resolve().parents[1]


def message(english):
    raw = bytes(6) + pack("<HH", 23, 42)
    for line, encoding in (("@声@質問ですか", "utf-16le"), (english, "utf-8"),
                           ("@声音@有问题吗", "utf-16le")):
        encoded = line.encode(encoding)
        raw += pack("<h", -len(encoded) if encoding == "utf-8" else len(line))
        raw += encoded + "\0".encode(encoding)
    return {0: (0x324, raw + b"\x0b" + pack("<I", 1), 50)}


class AnchorTests(unittest.TestCase):
    def test_predecessor_and_menu_must_be_reachable_on_the_same_history(self):
        # Both messages occur, but the second guard skips the menu after 20.
        program = [
            ["seen050", 0, MENU, [6004, 2], 10],
            ["seen050", 10, TEST, [6004, "==", 0, 30], 20],
            ["seen050", 25, 0x0F, 40, 30],
            ["seen050", 40, TEST, [6004, "==", 1, 60], 50],
            ["seen050", 50, MENU, [6004, 2], 60],
            ["seen050", 60, 0x319, None, 70],
        ]
        candidates = {("seen050", 50): {20, 30}}
        self.assertEqual(reachable_prompts("Kanon", program, candidates),
                         {("seen050", 50): {30}})
        with self.assertRaisesRegex(ValueError, "without a prompt"):
            reachable_prompts("Kanon", program, {("seen050", 50): {20}})

    def test_date_and_message_follow_transfers_and_guard_arms(self):
        records = {
            "first": {0: (0x101, bytes(6) + pack("<Hh", 6001, 19), 10),
                      10: (0x115, bytes(8) + b"next\0", 20)},
            "next": {0: (0x324, b"", 10), 10: (TEST, pack("<I", 30), 20),
                     20: (0x324, b"", 30), 30: (MENU, b"", 40), 40: (0x319, b"", 50)},
        }
        contexts = menu_contexts(records, ["first"], 6001, {"next+10:True"})
        self.assertEqual(contexts["next", 30], ({(None, 19)}, {0}))

    def test_verbatim_prompt_and_serial(self):
        records = message("@Voice@A question?")
        fields = prompt_fields("seen000+50", records, {0})
        self.assertEqual(fields["prompt"], dict(zh="@声音@有问题吗", en="@Voice@A question?", ja="@声@質問ですか"))
        self.assertEqual(fields["messages"], [dict(offset=0, serial=23, sha256=sha256(records[0][1]).hexdigest())])

    def test_ambiguous_or_non_substantive_prompt_keeps_only_evidence(self):
        records = {0: message("Question?")[0], 100: message("Answer?")[0]}
        fields = prompt_fields("seen000+200", records, {0, 100})
        self.assertNotIn("prompt", fields)
        self.assertEqual([m["offset"] for m in fields["messages"]], [0, 100])
        for line in ("@Voice@...", "a" * 97):
            self.assertNotIn("prompt", prompt_fields("seen000+50", message(line), {0}))
        with self.assertRaisesRegex(ValueError, "line"):
            prompt_fields("seen000+50", message("A question?\nAnother."), {0})

    def test_physical_menu_bindings(self):
        for game in ("AIR", "Kanon"):
            folder = ROOT / "data" / "source" / game
            model = json.loads((folder / "vm.json").read_bytes())
            menus = json.loads((folder / "menus.json").read_bytes())
            self.assertEqual(menus.keys(), model["anchors"].keys())
            for site, menu in menus.items():
                self.assertLessEqual(menu.keys(), {"date", "options", "messages", "prompt"})
                for lang in ("zh", "en", "ja"):
                    self.assertEqual([sha256(row[lang].encode()).hexdigest() for row in menu["options"]],
                                     model["anchors"][site][lang], site)
                for m in menu.get("messages", []):
                    self.assertLess(m["serial"], model["entries"][site.split("+")[0]][0])
                    self.assertRegex(m["sha256"], "^[0-9a-f]{64}$")
                if "prompt" in menu:
                    self.assertTrue(menu["messages"])
                    self.assertEqual(menu["prompt"].keys(), {"zh", "en", "ja"})
                    for line in menu["prompt"].values():
                        self.assertEqual([line], line.splitlines())
                        self.assertLessEqual(len(line), 96)
            if game == "AIR":
                self.assertNotIn("prompt", menus["seen233+31358"])
                self.assertNotIn("prompt", menus["seen233+84552"])
                self.assertEqual(menus["seen163+9072"]["date"], {"day": 16})
            else:
                self.assertEqual(menus["seen410+16002"]["date"], {"month": 1, "day": 19})
                self.assertEqual(menus["seen050+106832"]["messages"][0]["serial"], 669)
                self.assertEqual(len(menus["seen120+187676"]["messages"]), 2)
