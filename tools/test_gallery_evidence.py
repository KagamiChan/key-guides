"""Offline checks for the checked-in story task evidence."""
import json
import unittest

from audit_gallery import EVIDENCE, task_call
from audit_native import validate_task_calls


def calls(game):
    return json.loads((EVIDENCE / game / "gallery.json").read_bytes())["taskCalls"]


class GalleryEvidence(unittest.TestCase):
    def test_inventory(self):
        for game, count, names in [
            ("AIR", 7, {3: "EndRoll995", 4: "EndRoll900", 7: "EventScroll"}),
            ("Kanon", 6, {12: "Kanon_EndRoll"}),
        ]:
            with self.subTest(game=game):
                records = calls(game)
                self.assertEqual(len(records), count)
                self.assertEqual({r["key"] for r in records}, set(names))
                sites = [(r["scene"], r["pc"]) for r in records]
                self.assertEqual(sites, sorted(set(sites)))
                for r in records:
                    self.assertEqual(set(r), {"scene", "pc", "after", "opcode", "key",
                                              "task", "args", "sha256"})
                    self.assertRegex(r["scene"], r"^seen[0-9]{3}$")
                    self.assertRegex(r["sha256"], r"^[0-9a-f]{64}$")
                    for field in ("pc", "after", "opcode", "key"):
                        self.assertIs(type(r[field]), int)
                    self.assertGreaterEqual(r["pc"], 0)
                    self.assertEqual(r["task"], "task::" + names[r["key"]])
                    self.assertEqual(r["opcode"], 0x17C if r["key"] == 7 else 0x37C)
                    self.assertIsInstance(r["args"], list)
                    self.assertTrue(r["args"])
                    for arg in r["args"]:
                        self.assertIs(type(arg), int)
                        self.assertTrue(-32768 <= arg <= 32767)
                    size = 6 + 2 * ((r["opcode"] >> 8).bit_count() + len(r["args"]))
                    self.assertEqual(r["after"] - r["pc"], size)

    def test_missing_or_truncated_call(self):
        raw = bytes.fromhex("0e 00 7c 03 8b 0d 00 c0 0c 00 01 00 a0 0f")
        tasks = [b""] * 11 + [b"task::Kanon_EndRoll"]
        expected = task_call(tasks, "seen288", 385852, 0x37C, raw, 385866)
        recorded = [r for r in calls("Kanon") if r["scene"] == "seen288"]
        validate_task_calls("Kanon", recorded, [expected])
        with self.assertRaises(ValueError):
            validate_task_calls("Kanon", [], [expected])
        with self.assertRaises(ValueError):
            validate_task_calls("Kanon", [dict(recorded[0], args=[1])], [expected])


if __name__ == "__main__":
    unittest.main()
