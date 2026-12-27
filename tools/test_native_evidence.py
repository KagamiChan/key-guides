"""Offline consistency checks for the generated native reports."""
import json
import unittest

from audit_native import EVIDENCE, PROFILES


class NativeEvidence(unittest.TestCase):
    def test_reports(self):
        for game, count, cg, guards, sites in [
            ("AIR", 7, 37, [24003], (0x1979BC, 0x6E9FA, 0x83E3A)),
            ("Kanon", 6, 25, [24006, 24007], (0x193C50, 0x6C1BC, 0x81282)),
        ]:
            with self.subTest(game=game):
                native, gallery, persistence = [
                    json.loads((EVIDENCE / game / f"{name}.json").read_bytes())
                    for name in ("native", "gallery", "persistence")
                ]
                self.assertEqual(native["game"], game)
                self.assertEqual(native["build"], persistence["build"])
                self.assertEqual(native["exeSha256"], PROFILES[game][0])
                self.assertEqual(native["archiveSha256"], persistence["sha256"])
                self.assertEqual(native["archiveSha256"], gallery["raw"]["sha256"])
                self.assertEqual(len(native["taskCalls"]), count)
                self.assertEqual(native["taskCalls"], gallery["taskCalls"])
                self.assertEqual(native["callbackGuardIds"], guards)
                self.assertEqual(native["systemDataOffsets"], {"varS1": 8, "cg": cg, "music": cg + 254})
                rvas = native["rvas"]
                self.assertEqual((rvas["opcode17A"], rvas["gallery"], rvas["music"]), sites)
                self.assertEqual(rvas["setter"], PROFILES[game][-1])
                self.assertEqual(rvas["opcode89"], 0x2F755A if game == "AIR" else None)
                self.assertEqual(rvas["selectors"], [0x312D2E, 0x323250] if game == "AIR" else [])
                story = sorted(m[2] for m in persistence["markers"])
                self.assertEqual(native["trophies"], {
                    "format": "ACHIEVEMENT_%03d", "story": story, "completion": 0,
                    "gallery": len(story) + 1, "music": len(story) + 2,
                })


if __name__ == "__main__":
    unittest.main()
