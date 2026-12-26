"""Build-only adapter for the repository's audited public Steam reduction."""
from hashlib import sha256
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "tools"))

from pak_search import EXIT, MENU
from steam_audit import verify_audit
from steam_catalog import location, transitions, verify_graph
from steam_diagram import diagram
from steam_goals import chapters
from steam_paths import contexts
from steam_references import verify_references


def reduce(catalog):
    graph = catalog["graph"]
    audit = catalog["source-audit"]
    game = audit["game"]
    model, code, _, rows, _ = contexts(game)
    verify_audit(model, audit)
    verify_graph(game, graph)
    verify_references(game, catalog["references"])
    if diagram(graph) != catalog["diagram"]:
        raise ValueError("Incorrect drawing groups or hidden joins")
    events = catalog["events"]
    if transitions(graph, events["routes"]) != events["transitions"]:
        raise ValueError("Incorrect route transitions")

    numbers = {}
    for scene, offset, op, _, _ in model["program"]:
        if op == MENU:
            site = location((scene, offset))
            numbers[site] = len(numbers) + 1
    for site, anchor in catalog["anchors"].items():
        for i, locale in enumerate(("zh", "en", "ja")):
            hashes = [sha256(option[i].encode()).hexdigest() for option in anchor["options"]]
            if hashes != model["anchors"][site][locale]:
                raise ValueError(f"Incorrect {locale} answer order at {site}")

    roots, _ = chapters(game)
    names = {row: root for root, row in roots.items()}
    states = []
    for i in range(len(rows)):
        key, children = rows[i]
        terminal = code[key][0] == EXIT
        state = dict(site=location(key), children=[] if terminal else children)
        if terminal and children:
            child, = children
            state["carry"] = names[child]
        states.append(state)
    return dict(app=model["app"], numbers=numbers, roots=roots, rows=states)


if __name__ == "__main__":
    json.dump(reduce(json.load(sys.stdin.buffer)), sys.stdout)
