# key-guides

[key-guides](https://github.com/KagamiChan/key-guides) provides walkthroughs
for the Steam editions of [AIR](apps/air/README.md) and [Kanon](apps/kanon/README.md)
in Chinese, English and Japanese. Both apps offer searchable flowcharts,
chapter reading, route planning and manual achievement checklists. Each
production build works offline after its service worker finishes caching
the guide. Reading and About export the full walkthrough as Markdown,
including spoilers and excluding personal progress.

| Game | Steam app | Build | Reviewed prompts / menus | Replay witnesses | Evidence |
| --- | ---: | ---: | ---: | ---: | --- |
| AIR | 2983250 | 25389580 | 83 / 123 | 435 | [Assessment](data/steam/AIR/acceptance.md) · [Report](data/steam/AIR/verification.json) |
| Kanon | 2850310 | 25386434 | 120 / 163 | 614 | [Assessment](data/steam/Kanon/acceptance.md) · [Report](data/steam/Kanon/verification.json) |

Every menu has authored notes in all three languages. A reviewed prompt
is a short excerpt that directly frames the decision.

## Run a guide

Use Node.js 24 LTS, pnpm 12.26.0 and Python 3.12 or 3.13. Run
`pnpm install --frozen-lockfile` at the repository root, then start
`pnpm dev:air` or `pnpm dev:kanon`. Both apps compile their own checked-in
catalogs locally. No game installation or player data is required.

The [compiler](packages/compiler/README.md) builds the reading graph and
planner from the shared [model](packages/model/README.md) and game-specific
policies in `games/`. The apps combine the [planner](packages/planner/README.md),
[chart layout](packages/layout/README.md) and [React components](packages/ui/README.md)
with their own navigation, illustrations and editorial content.

## Reproduce the baseline

Use Node.js 24 LTS, pnpm 12.26.0, Python 3.12 or 3.13 and Lean 4.16.0
via elan. Python uses the standard library. Run these commands from the
checkout root. Public verification needs no game files.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm --filter @key-guides/air-app exec playwright install chromium
pnpm smoke:air
pnpm smoke:kanon
python -B -m unittest discover -s tools -p "test_*.py"
cd formal
lake build
lake env lean SteamAxioms.lean
cd ..
python -B tools/verify_steam.py --check-planners
```

`pnpm check` runs oxlint and oxfmt, builds both apps, typechecks the workspace including package tests, and runs Vitest.
Both Playwright suites use the same Chromium revision and exercise the
production builds on desktop and mobile. The optional RealLive archive
test skips when `REAL_LIVE_ME_ROOT` is unset.

The Lean build includes the regression modules in `formal/Checks`. The
axiom audit covers 38 roots and 850 theorems across both games, allowing
only `propext`, `Classical.choice` and `Quot.sound`. The final command
generates fresh replay witnesses, exports both TypeScript planners and
runs `lake exe steam-verify` from `formal/`. It compares both complete JSON
reports with the pinned versions and removes the temporary files on exit.

To inspect an example, generate a bundle with
`python -B tools/steam_witnesses.py --output witnesses.json` and read
`paths[0]` under each game. Each answer gives the scene, byte offset and
zero-based choice index. Both examples start with history 0.

| Game | First menu | Answers | Exit |
| --- | --- | ---: | --- |
| AIR | `seen170+28458` | 37 | `seen444+22870` |
| Kanon | `seen050+14070` | 44 | `seen259+8348` |

## Evidence and scope

- [Steam catalogs](data/steam/README.md) describe the authored graphs,
  derived plans, localized notes and optional private extraction checks.
- The [RealLive player and auditor](tools/reallive/README.md) can separately
  replay guide choices against privately supplied Memorial Edition scripts.
  These editions differ from the pinned Steam builds.
- [Steam.VM](formal/Steam/VM.lean) defines the flat instruction stream,
  register semantics and ordered replay used by the verifier. The pinned
  models and guard witnesses live alongside it. Each game defines its own
  entry states and persistence assumptions in `formal/Air` or `formal/Kanon`.
- The proofs concern the compiled models. Archive decoding, editorial
  interpretation, title behavior and live Steam state remain outside them.

## Provenance

The Steam tools, models, catalogs and Lean suite come from Kagami's
[clannad.moe revision 69bb50c](https://github.com/KagamiChan/clannad.moe/tree/69bb50cf161e6d99b1de66a18550c57407aff74a).
The VM specializes the shared syntax, semantics and certificate proofs to
Steam instructions. Terminal coverage scans flat scenes directly.
The migrated code retains its [MIT license](LICENSE). Project-authored
catalog content retains its [CC BY-NC-SA 4.0 license](https://creativecommons.org/licenses/by-nc-sa/4.0/).
The verification documentation has been adapted for this workspace.
Game text excerpts, names and trademarks belong to their respective owners.
