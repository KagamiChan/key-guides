"""Offline event checks using the same pinned records as the Lean verifier."""
import json
import unittest

from audit_siblings import SOURCE, identity, measure, scene_rows, validate


class EventEvidence(unittest.TestCase):
    def test_shared_tail(self):
        messages = [(12, 1), (24, 2), (40, 3)]
        actions = [(15, 20, 1074), (32, 38, 1075)]
        evidence = identity(messages, 10, 50, [(30, 50)], actions)["identity"]
        self.assertEqual(evidence["distinct"], 2)
        self.assertEqual(evidence["images"], [[15, 1074]])
        shared = identity(messages, 10, 50, [(10, 50)], actions)["identity"]
        self.assertEqual((shared["tier"], shared["distinct"], shared["images"]), ("editorial", 0, []))

    def test_same_scene_substitution(self):
        folder = SOURCE / "Kanon"
        vm = json.loads((folder / "vm.json").read_bytes())
        rows = scene_rows(vm)["seen080"]
        windows = {(w["scene"], w["start"], w["stop"]): w["messages"]
                   for w in json.loads((folder / "messages.json").read_bytes())["windows"]}
        events = json.loads((SOURCE.parent / "evidence/Kanon/events.json").read_bytes())
        event = next(e for e in events if e["id"] == "second-taiyaki")
        expected = measure(event, vm, rows, windows, [], {})
        claim = event["identity"]
        validate(event, expected)
        pc, serial = windows["seen080", claim["start"], claim["stop"]][1]
        with self.assertRaises(ValueError):
            validate(dict(event, first=pc), expected)
        for mutation in [dict(serial=serial), dict(stop=claim["stop"] + 1),
                         dict(distinct=claim["distinct"] + 1), dict(images=[[15, 1075]])]:
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):
                validate(dict(event, identity={**claim, **mutation}), expected)
