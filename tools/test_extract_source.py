"""Check the published physical graph against the retained instructions."""
from collections import Counter
import json
import unittest
from unittest.mock import patch

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "formal"))
from candidates import candidate, check_source, kanon
from extract_source import SOURCE, graph
from pak_search import EXIT, TEST
from steam_model import dispatches


class SourceTests(unittest.TestCase):
    def test_kanon_candidate_reuses_verified_graph(self):
        build, vm, flow, menus = (json.loads((SOURCE / "Kanon" / f"{name}.json").read_bytes())
                                  for name in ("build", "vm", "graph", "menus"))
        code = {(s, pc): (op, arg, after) for s, pc, op, arg, after in vm["program"]}
        with patch.object(kanon, "graph", wraps=kanon.graph) as build_graph:
            result = check_source("Kanon", build, vm, flow, menus)
            self.assertIsInstance(result, tuple)
            reused = candidate("Kanon", code, flow["nodes"], result)
            build_graph.assert_called_once()
        self.assertEqual(reused, candidate("Kanon", code, flow["nodes"]))

    def test_graph_inventory_and_targets(self):
        for game in ("AIR", "Kanon"):
            with self.subTest(game=game):
                def load(name):
                    return json.loads((SOURCE / game / f"{name}.json").read_bytes())

                build, flow, model, menus = map(load, ("build", "graph", "vm", "menus"))
                nodes = flow["nodes"]
                kinds = Counter(n["kind"] for n in nodes.values())
                self.assertEqual(build["counts"], dict(
                    scenes=len(model["entries"]), retainedInstructions=len(model["program"]),
                    menus=len(menus), options=sum(len(m["options"]) for m in menus.values()),
                    gates=kinds["gate"], exits=kinds["exit"]))
                for key in ("game", "app", "build", "sha256"):
                    self.assertEqual(build[key], model[key])
                for entry in flow["entries"]:
                    self.assertIn(entry["target"], nodes)
                for site, node in nodes.items():
                    self.assertEqual(site, f"{node['scene']}+{node['offset']}")
                    for key in ("target", "continuation", "yes", "no"):
                        if key in node:
                            self.assertIn(node[key], nodes, site)
                branches = dispatches(model)
                self.assertEqual(branches.keys(), menus.keys())
                for site, offsets in branches.items():
                    options = nodes[site]["options"]
                    self.assertEqual(len(options), len(menus[site]["options"]))
                    if offsets:
                        self.assertEqual([o["offset"] for o in options], offsets)
                    else:
                        self.assertEqual(len({o["target"] for o in options}), 1)
                    for option in options:
                        self.assertIn(option["target"], nodes, site)
                for scene, pc, op, arg, _ in model["program"]:
                    site = f"{scene}+{pc}"
                    if op == TEST and arg[0] != (6001 if game == "AIR" else 6004):
                        self.assertEqual(nodes[site]["predicate"],
                                         dict(left=dict(register=arg[0]), op=arg[1], right=arg[2]))
                    if op == EXIT:
                        self.assertEqual(nodes[site]["exitId"], arg)
                check_source(game, build, model, flow, menus)
                exit_site = "seen163+10550" if game == "AIR" else "seen236+228286"
                nodes[exit_site]["exitId"] = 42
                with self.assertRaisesRegex(ValueError, "Graph differs"):
                    check_source(game, build, model, flow, menus)

    def test_guard_polarity_and_score(self):
        model = dict(game="Kanon", markers=[], program=[
            ["seen050", 0, TEST, [12001, "==", 1, 40], 10],
            ["seen050", 10, 0x103, [6005, 2], 20],
            ["seen050", 20, EXIT, 1, 30],
            ["seen050", 40, EXIT, 2, 50],
        ])
        nodes = graph(model)["nodes"]
        self.assertEqual(nodes["seen050+0"]["yes"], "seen050+10")
        self.assertEqual(nodes["seen050+0"]["no"], "seen050+40")
        self.assertEqual(nodes["seen050+10"]["value"], 2)
