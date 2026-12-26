# Headless RealLive player

Use Python 3.12 or 3.13.
The headless player works offline without a game installation or player saves.
Supply your own extracted all-ages Memorial Editions, each containing
`SETUPDATA/GAMEDATA/Seen.txt`. You can also pass the file itself. The player
checks the two SHA-256 pins in `seen.py`. Keep these inputs outside the checkout.

## Play from the repository root

Use **one-based** button numbers on the CLI. The VM and compact
JSON summary (`menus` triples) retain zero-based indices. Scripted replies
stop at the next unanswered menu or ending. Add `--flow` for live Japanese
prompts, choices, scene changes, progression writes and returns, or `--json`
for the same events as UTF-8 JSONL. Repeat `--watch BANK:INDEX` to add registers.

```sh
python -B tools/reallive/play.py --game AIR --me-root /local/air 1 2 1 1 --flow
python -B tools/reallive/play.py --game Kanon --me-root /local/kanon --interactive --flow --history 5 --watch F:392 --watch G:3
python -B tools/reallive/play.py --game AIR --me-root /local/air 1 2 --save-state /tmp/air.json --flow
python -B tools/reallive/play.py --game AIR --me-root /local/air --load-state /tmp/air.json --interactive --flow
python -B tools/reallive/play.py --game Kanon --me-root /local/kanon 1 --json
```

* In `--interactive`, enter a number or unique exact label. At a menu or
  ending, `history [N]` shows recent lines (default 20, range 1–1000).
  `--history N` prints them at every stop. `save` pushes a checkpoint,
  `restore` rewinds without popping, and `drop` pops without rewinding.
  A blank line or EOF stops. `save-file PATH` saves immediately and
  `--save-state PATH` saves on clean stop.
* Resume with `--load-state` and manual replies. SHA-256 checks detect
  corruption. Use trusted files only. Snapshots include local and global
  banks, stack and dialogue. Keep them and any transcripts outside the repository.

Set `REAL_LIVE_ME_ROOT` to the parent of `air` and `kanon` to enable the
optional archive smoke test. Synthetic tests run without either game.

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
The VM models the story and credits commands used by
these builds. Rendering and audio are elided, timers complete immediately,
and a synthetic click releases the Kanon credits wait. The native file
format, old-save precedence and interactive title UI are outside this model.
