"""Public, archive-free regressions for the Steam model exporter."""
from hashlib import sha256
import json
from pathlib import Path
import unittest

from steam_model import compile_model, dispatches, verify

MODELS = Path(__file__).resolve().parents[1] / "data" / "source"


class SteamModelTests(unittest.TestCase):
    def test_unknown_build_is_rejected_before_decoding(self):
        with self.assertRaisesRegex(ValueError, "digest"):
            compile_model(b"unrecognized")

    def test_model_regression(self):
        for game, expected, digest in (
            ("Kanon", (81163, 163, 330, 11, 163, 330),
             "588b7df8e884d4fd9ffecbb5f78409e1beed36b7f3b18ab73ed83d6eb46e6a0f"),
            ("AIR", (155021, 124, 266, 15, 123, 264),
             "4a99735b9fd0ab7e92dee61c8e30357ab237d005207d781c5417312f5964207a"),
        ):
            with self.subTest(game=game):
                data = (MODELS / game / "vm.json").read_bytes()
                model = json.loads(data)
                self.assertEqual(model["game"], game)
                self.assertEqual(verify(model), expected)
                self.assertEqual(sha256(data).hexdigest(), digest)

    def test_missing_guard_evidence_rejected(self):
        model = json.loads((MODELS / "AIR" / "vm.json").read_bytes())
        model["exclusion"]["values_at_guards"]["seen233+21712"] = [0, 1]
        with self.assertRaisesRegex(ValueError, "exclusion"):
            verify(model)

    def test_wrong_dispatch_at_excluded_menu_is_still_rejected(self):
        model = json.loads((MODELS / "AIR" / "vm.json").read_bytes())
        rows = model["program"]
        index = next(i for i, r in enumerate(rows) if r[:2] == ["seen233", 31358])
        rows[index + 1][3][2] = 1
        with self.assertRaisesRegex(ValueError, "dispatch"):
            verify(model)

    def test_dispatch_destinations_and_unused_selection(self):
        kanon = dispatches(json.loads((MODELS / "Kanon" / "vm.json").read_bytes()))
        self.assertEqual(kanon["seen050+14070"], [14256, 16986])
        air = dispatches(json.loads((MODELS / "AIR" / "vm.json").read_bytes()))
        self.assertEqual(air["seen190+102110"], [102378, 110094, 112518])
        self.assertEqual([loc for loc in air if not air[loc]], ["seen230+145892"])

    def test_external_jump_into_dispatch_rejected(self):
        model = json.loads((MODELS / "Kanon" / "vm.json").read_bytes())
        jump = next(r for r in model["program"] if r[:2] == ["seen050", 16976])
        jump[3] = 14224
        with self.assertRaisesRegex(ValueError, "External jump"):
            verify(model)

    def test_removed_opcode_inventory_rejected(self):
        model = json.loads((MODELS / "AIR" / "vm.json").read_bytes())
        del model["assumed_inert"]["0x171"]
        with self.assertRaisesRegex(ValueError, "skipped opcode inventory"):
            verify(model)

    def test_marker_drift_rejected(self):
        model = json.loads((MODELS / "AIR" / "vm.json").read_bytes())
        model["markers"][0][1] += 2
        with self.assertRaisesRegex(ValueError, "marker"):
            verify(model)
