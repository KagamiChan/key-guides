"""Run from formal/ with lake env python ../scripts/test_axioms.py after lake build."""

import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory


with TemporaryDirectory() as tmp:
    root = Path(tmp)
    # Resolve Lake's relative search paths before changing the working directory.
    paths = [Path(p).resolve() for p in os.environ["LEAN_PATH"].split(os.pathsep)]
    env = dict(os.environ, LEAN_PATH=os.pathsep.join(map(str, [*paths, root])))
    for directory, dirs, files in os.walk("."):
        if ".lake" in dirs:
            dirs.remove(".lake")
        for file in files:
            if file.endswith(".lean"):
                path = Path(directory, file)
                (root / path).parent.mkdir(parents=True, exist_ok=True)
                (root / path).touch()

    (root / "Unimported.lean").write_text("def uncovered := 1\n")
    (root / "Probe.lean").write_text(
        """import Lean
private unsafe def _spec_1 : Nat := 1
partial def recurse (n : Nat) : Nat := recurse n
opaque hidden : Nat := 1
def replacement : Nat := 1
@[implemented_by replacement] def original : Nat := 1
@[extern "probe"] def foreign : Nat := 1
def slow (n : Nat) := n
def fast (n : Nat) := n
@[csimp] theorem shortcut : slow = fast := rfl
"""
    )
    subprocess.run(["lean", "-o", "Probe.olean", "Probe.lean"], cwd=root, env=env, check=True)
    audit = Path("Axioms.lean").read_text(encoding="utf-8")
    (root / "Axioms.lean").write_text("import Probe\n" + audit, encoding="utf-8")
    result = subprocess.run(
        ["lean", "Axioms.lean"], cwd=root, env=env, capture_output=True, encoding="utf-8"
    )
    expected = [
        "Missing audited module Unimported",
        "Probe: unsafe ",
        "Probe: partial recurse",
        "Probe: opaque hidden",
        "Probe: implemented_by original",
        "Probe: extern foreign",
        "Probe: csimp shortcut",
    ]
    if result.returncode != 1 or not all(msg in result.stdout for msg in expected):
        raise SystemExit(result.stdout + result.stderr + "Unexpected audit result")
