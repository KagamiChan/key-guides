"""Replay fresh Python witnesses and compare both complete Lean reports."""
import argparse
from contextlib import ExitStack
import json
from pathlib import Path
import subprocess
import sys
from tempfile import NamedTemporaryFile


ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check-planners", action="store_true",
                        help="Also compile both TypeScript planners and verify their JSON in Lean.")
    args = parser.parse_args()
    with ExitStack() as stack:
        def json_path():
            temp = stack.enter_context(NamedTemporaryFile(dir=ROOT, suffix=".json", delete_on_close=False))
            temp.close()
            return temp.name

        bundle = json_path()
        subprocess.run(
            [sys.executable, "-B", "tools/steam_witnesses.py", "--output", bundle],
            cwd=ROOT, check=True,
        )
        command = ["lake", "exe", "steam-verify", bundle]
        if args.check_planners:
            planners = json_path()
            subprocess.run(["node", "formal/export-planners.mjs", planners], cwd=ROOT, check=True)
            command.append(planners)
        result = subprocess.run(
            command,
            cwd=ROOT / "formal", check=True, stdout=subprocess.PIPE, encoding="utf-8",
        )
    for game, line in zip(("Kanon", "AIR"), result.stdout.splitlines(), strict=True):
        path = ROOT / "data" / "steam" / game / "verification.json"
        report = json.loads(line)
        expected = json.loads(path.read_bytes())
        if json.dumps(report, sort_keys=True) != json.dumps(expected, sort_keys=True):
            raise SystemExit(f"{game} report differs from {path}")
        print(f"{game} matched build {report['build']} with {report['executableWitnesses']} witnesses")


if __name__ == "__main__":
    main()
