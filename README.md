# key-guides

Python 3.12 or 3.13, standard library only. Keep archives, saves, snapshots
and dialogue logs outside the checkout. Both readers open game files read-only.

## Steam source data

Run from the repository root. The default input folder is
`D:/SteamLibrary/steamapps/common`. Use `--common PATH` for another library.
The extractor checks the SHA-256 of each `<game>/files/SCRIPT.PAK` against
the pins for AIR build 25389580 and Kanon build 25386434.

```sh
python -B tools/extract_source.py
git diff --exit-code -- data/source
python -m unittest discover -s tools
```

Each directory under `data/source/{AIR,Kanon}/` contains four deterministic
UTF-8 JSON files. Site IDs use the scene name and decimal byte offset.
Option indices start at zero.

- `build.json` records the build, archive hash, schema and physical counts.
- `graph.json` resolves jumps and selection dispatches. Menu options store the
  script destination offset and the next node. Kanon `score` is the net change
  to register 6005 before the next menu or exit, already accounted for by the
  graph's signed additions. A true gate falls through to `yes`. Calls push
  `continuation` and returns pop it. Exit nodes retain the raw 16-bit operand
  and any preceding marker.
- `menus.json` preserves the three localized labels for every physical menu,
  including AIR's unreachable `seen233+31358`. Dates follow script captions
  and day registers. A missing month stays unspecified. Message evidence
  includes the offset, serial and SHA-256 of the raw record. A prompt appears
  only when all reachable predecessors agree on one line per language, each
  at most 96 characters with alphanumeric content outside speaker markup.
  All text retains its original markup.
- `vm.json` is the output of `steam_model.py`. Each program row holds the
  scene, offset, opcode, operands and fallthrough offset. The model records
  skipped opcode counts and guard reachability under the pinned entry and
  carry assumptions. Kanon admits four combinations of registers 12001–12002.
  AIR carries 12001–12069 from `seen241+415282` to `seen163`. These entry
  assumptions do not establish title-screen unlocks.

## Lean verification

Use the pinned Lean 4.16.0 toolchain and the same Python installation as
the extractor. Run from `formal/` with `python` on PATH.

```sh
lake build
lake env lean Axioms.lean
lake exe key-guides-verify-tests
lake exe key-guides-verify --strict-gaps
lake exe key-guides-verify --strict-gaps --emit certified-facts.json
```

The verifier reads only the four source files per game. The Python helper
rechecks label digests and the extracted graph, then proposes a choice DAG.
Lean checks instruction relocation, all legal continuations, guard exclusions,
scores and carry against the retained VM before replay. Every remaining guard
outcome needs a concrete execution. Strict mode also checks the pinned missing
menu inventory and the independent AIR exclusion evidence. A title return
ends a run. The entry and inert-opcode assumptions above still apply.

The optional export contains one object per game. Row, root, plan and option
indices start at zero. `plannerGraph.rows[i].children[j]` selects the next
row after option `j`. `guidance.nodes[i]` gives the available exits, choice
exclusions and binary fork effect at that occurrence. A carry fork changes
the set of possible AIR handoff histories while keeping the same exits.
`guidance.targets` links roots to shared shortest plans and their required
and optional choices. `terminals` binds marker numbers to physical exits.
The raw exit operand comes from the graph alone.

`skipCauses` contains sufficient reasons for a skip. Evaluate `when` over
the completed prefix before the target, within its root if specified.
Unknown history cannot establish a negation. Each listed bypass independently
precludes subsequent entrance. The gate analysis includes all potential
return addresses, so it may omit a cause when callers cannot be distinguished.
`unreachable` and `missingGuardArms` refer to the complete entry model.

## Memorial Edition

The [headless RealLive player](tools/reallive/README.md) reads a separate
Memorial Edition `Seen.txt`. Its CLI accepts **one-based** answers.

```sh
python -B tools/reallive/play.py --game AIR --me-root /local/air --interactive --flow --history 5
```

Set `REAL_LIVE_ME_ROOT` to a directory containing `air` and `kanon` to include
both local Memorial Edition archives in the test run.
