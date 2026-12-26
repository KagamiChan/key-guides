"""Replay compiled AIR and Kanon plans on the local Memorial Editions."""
import argparse
import json
from pathlib import Path
import sys

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from reallive.audit import Audit
from reallive.challenges import air, kanon
from reallive.checkpoints import Checkpoints
from reallive.planner import solve
from reallive.seen import HASHES
from reallive.sites import EVENTS, EXITS
from reallive.skips import skips
from reallive.steam import require


def verify(game, root):
    audit = Audit(game, root)
    audit.witnesses(solve(audit))
    pairs = skips(audit)
    checkpoints = Checkpoints(audit)
    extra = (air if game == "AIR" else kanon)(checkpoints)
    saves = checkpoints.forks()
    extra["blockedForks"] = checkpoints.blocked_forks()
    points = audit.catalog["save-points"]
    require(len(points) == (15 if game == "AIR" else 10), "Missing saves")
    require(len(pairs) == (19 if game == "AIR" else 46), "Missing skip causes")
    events = {k: dict(steam=audit.events[k]["guard"], me=EVENTS[game][k], plans=v)
              for k, v in audit.events_checked.items()}
    exits = {k: dict(me=EXITS[game][k], paths=count) for k, count in audit.exits.items()}
    counts = dict(audit.counts, paths=len(audit.runs), menus=len(audit.menus),
                  options=len({p for r in audit.runs for p in r.answers}),
                  saves=len(points), branches=sum(len(p["branches"]) for p in points),
                  forks=sum(len(s["branches"]) for s in saves), skips=len(pairs),
                  events=len(events), plans=sum(audit.timings.values()), exits=len(exits))
    return dict(sha256=HASHES[game], counts=counts, timing=audit.timings, saves=saves,
                skips=pairs, events=events, exits=exits, challenges=extra)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--air", type=Path, required=True)
    parser.add_argument("--kanon", type=Path, required=True)
    parser.add_argument("--json", type=Path, help="Write JSON here instead of stdout")
    args = parser.parse_args()
    reports = {}
    for game, root in (("AIR", args.air), ("Kanon", args.kanon)):
        result = reports[game] = verify(game, root)
        c = result["counts"]
        print(f"{game}: {c['paths']} paths, {c['visits']} choices, {c['saves']} saves "
              f"({c['branches']} branches, {c['forks']} continuations), {c['skips']} skip causes, "
              f"{c['events']} events ({c['plans']} plans), {c['exits']} exits. "
              f"Guard vs planner timing: {dict(result['timing'])}", file=sys.stderr)
    print("First Sky excluded. AIR #88 is unreachable. ME quiet-prank-week requires "
          "fireworks index 1. See challenges for corrected replays.", file=sys.stderr)
    payload = json.dumps(reports, indent=2) + "\n"
    if args.json:
        args.json.write_text(payload, encoding="utf-8")
    else:
        sys.stdout.write(payload)


if __name__ == "__main__":
    main()
