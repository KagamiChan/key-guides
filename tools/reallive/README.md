# RealLive walkthrough verification

Use Python 3.12 or 3.13 and Node.js 24 LTS for the guide planner.
The headless player works offline without a game installation or player saves.
Supply your own extracted all-ages Memorial Editions, each containing
`SETUPDATA/GAMEDATA/Seen.txt`. You can also pass the file itself. The player
checks the two SHA-256 pins in `seen.py`. Keep these inputs outside the checkout.

## Play from the repository root

Use **one-based** button numbers on the CLI. The VM, catalogs and compact
JSON summary (`menus` triples) retain zero-based indices. Scripted replies
stop at the next unanswered menu or ending. Add `--flow` for live Japanese
prompts, choices, scene changes, progression writes and returns, or `--json`
for the same events as UTF-8 JSONL. Repeat `--watch BANK:INDEX` to add registers.

```sh
python -B tools/reallive/play.py --game AIR --me-root /local/air 1 2 1 1 --flow
python -B tools/reallive/play.py --game Kanon --me-root /local/kanon --interactive --flow --history 5 --watch F:392 --watch G:3
python -B tools/reallive/play.py --game AIR --me-root /local/air --guide ramen-redial --until 8 --save-state /tmp/air.json --flow
python -B tools/reallive/play.py --game AIR --me-root /local/air --load-state /tmp/air.json --interactive --flow
python -B tools/reallive/play.py --game Kanon --me-root /local/kanon --guide seen259+8348 --json
```

* `--guide` replays a compiled Steam exit or event plan from a clean bank,
  including prerequisite clears. `--until` pauses **before** the selected
  reply. Use a Steam site (e.g. `seen170+49474`) or its physical number
  (`8`), not the ME byte offset or the count of menus encountered.
  First Sky is Steam-only. The ME quiet-prank-week plan uses button 2 for fireworks.
* In `--interactive`, enter a number or unique exact label. At a menu or
  ending, `history [N]` shows recent lines (default 20, range 1–1000).
  `--history N` prints them at every stop. `save` pushes a checkpoint,
  `restore` rewinds without popping, and `drop` pops without rewinding.
  A blank line or EOF stops. `save-file PATH` saves immediately and
  `--save-state PATH` saves on clean stop.
* Resume with `--load-state` and manual replies. SHA-256 checks detect
  corruption. Use trusted files only. Snapshots include local and global
  banks, stack and dialogue. Keep them and any transcripts outside the repository.

## Run both audits

Without `--json PATH`, the verifier emits JSON to stdout and a summary to
stderr. A failed check stops the run with a nonzero status.

```sh
python -B tools/reallive/verify_guide.py --air /local/air --kanon /local/kanon --json /tmp/audit.json
python -B -m unittest discover -s tools -p "test_*.py"
```

Set `REAL_LIVE_ME_ROOT` to the parent of `air` and `kanon` to enable the
optional archive smoke test. Synthetic tests run without either game.
The [public Steam checks](../../README.md#reproduce-the-baseline) use the
checked-in models and catalogs independently of this archive test.

## Checkpoints

With `tools` on the Python import path, use the player directly. Pass
`capture=True` to `load` for the last 1,000 executed lines in `vm.history`.

```python
from pathlib import Path
from reallive.vm import Player, load

vm = Player(load(Path("/local/air"), "AIR"), 170)
assert vm.run() == "menu"
save = vm.snapshot()
for pick in range(len(vm.instruction[1])):
    vm.restore(save)
    vm.choose(pick)
    print(pick, vm.run(), vm.location)
```

The saved PC is the pending menu. Restoring a snapshot copies both banks,
the select result and the return stack, and clears trace observations.
`start(scene)` keeps only G. Direct scenario entry assumes admission.
The AIR audit separately runs the level calculation in 9032 through the
boundary at +735. The VM models the story and credits commands used by
these builds. Rendering and audio are elided, timers complete immediately,
and a synthetic click releases the Kanon credits wait. The native file
format, old-save precedence and interactive title UI are outside this model.

## Evidence

* `steam_witnesses.bundle` recompiles the published paths. `plans.mjs` runs the
  website solver on the same decision rows and checks its recommended sequences
  against the catalogs. The retained Steam instructions and the ME player run
  independently. The ordered Japanese answers are compared after width and
  quote normalization. A site must map to the same unique ME location throughout.
* Offsets are decimal expanded-body bytes. Negative guard PCs in JSON mean
  the false arm. Witness numbers are zero-based bundle indices. An event's
  `eventDoneAt` counts planner replies. Add `priorAnswers` to compare it to
  `guardAt`, which counts all replies before the ME branch. A visit requirement
  includes its reply. A guard can fire earlier or later. Missing ME observations
  are accepted only for the documented fireworks difference, which is replayed
  again with index 1.
* `skips` gives example bundle IDs and next sites for both arms, with the ME
  expression at the discriminating test. Nested expressions use RealLive
  operators 40–45 for ==, !=, <=, <, >=, > and 60–61 for AND, OR. AIR #88
  has no legal positive run. Its separate isolated probe forces the late flag.
* `saves` records the shared checkpoint and goal for each tested continuation.
  `challenges` includes negative controls, clear histories and recovery tests.
  The reviewed correspondences in `sites.py`, `skips.py` and `checkpoints.py`
  rely on these builds and the guide's physical numbering. Review those
  together when the catalogs change. These checks do not interpret free prose
  or validate translations, artwork or dialogue.
