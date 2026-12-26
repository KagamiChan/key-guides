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
The extractor retains each raw 16-bit exit operand in the VM. Both graph
regeneration and the Lean export compare it with the physical exit.
The operand has no effect on the one-step title return. The ordered
`clearExits` list identifies the endings used by Kanon's clear-bit checks.

`skipCauses` contains sufficient reasons for a skip. Evaluate `when` over
the completed prefix before the target, within its root if specified.
Unknown history cannot establish a negation. Each listed bypass independently
precludes subsequent entrance. The gate analysis includes all potential
return addresses, so it may omit a cause when callers cannot be distinguished.
`unreachable` and `missingGuardArms` refer to the complete entry model.

## Guide compiler

Use Node.js 24 or later and the pnpm version in `package.json`. From the
repository root, with the Lean and Python prerequisites above installed, run

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm compile
```

Tests and compilation generate `formal/certified-facts.json` on first use.
After changing the extractor or verifier, run `pnpm certify` to regenerate it.
Each game pins the SHA-256 of the UTF-8 `JSON.stringify` serialization of
`[build, graph, menus, vm, factsForGame]` in producer key order. Review any
change to the evidence before updating that pin. Generated publications and
certificates stay out of Git.

`pnpm compile [output-directory]` prints the immutable directory for each
game under `out/publications` by default. Each directory is named for the
SHA-256 of the serialized manifest without its hash, ordered sections,
planner and search documents as one JSON array. Existing files must match
byte for byte. Load the manifest first. A chapter loads its own section
and the sections needed to resolve its skip references. The planner and
search index are independent, lazy resources.

The manifest maps physical node IDs to their owning section. Option IDs
append a zero-based pick to the menu site. Follow edge row scopes and
cross-section links using the current planner row. Combining every edge at
a physical menu can mix incompatible histories. A `requires` edge identifies
a necessary guard outcome. It does not guarantee entrance. Save advice
compares child futures at one occurrence. The AIR handoff supplies a history
for a subsequent entry, without asserting a title-screen unlock.

Achievement titles, descriptions and visibility come from the Steam metadata
snapshot, pinned independently by each game's `catalogHash`. The only
verified trigger relation is the script marker and its physical exit.
There is no independent witness linking these triggers to Steam API calls
or named routes. Event nodes retain the markers and report the gap.
All catalog entries remain unverified, including gallery and music.
Route labels identify editorial sections only. A missing marker provides
no evidence of an external trigger. The local Kanon slot reader validates
the observed metadata and compressed block length without inferring
gameplay progress.

The companion groups goals by chapter entry scene. Intermediate advice uses
certified exit sets and exclusions across all compatible occurrences.
Shortest paths and mandatory choices apply only at verified plan starts.
A mid-run join keeps every matching occurrence until prior answers or
later observations distinguish them. A sample prefix needs confirmation.
The stable per-game v1 storage namespace prefers the current legacy hash,
merges unambiguous keys and lets the player resolve conflicting histories. An incompatible suffix requires review before
the player can restore the valid prefix.

Run the offline publication audit and shared component workbench after
generating catalogs and certifying the games.

```sh
node scripts/audit-publications.ts
pnpm --filter @key-guides/guide-ui storybook
pnpm --filter @key-guides/guide-ui storybook:build
```

The audit checks the final wire geometry and node inventory and reports
editorial label overlaps for human review. Template validation checks
structured references and common literal mistakes. It cannot determine
whether arbitrary prose makes a gameplay claim.

## Worker applications

`pnpm check` generates the Paraglide catalogs, builds both Workers, checks
the generated route trees and service worker entry points, and runs Vitest.
To run the Chromium suites against the resulting local workerd instances, use

```sh
pnpm --filter key-guides-air exec playwright install chromium
pnpm test:e2e
```

For one site, run `pnpm generate` and `pnpm certify` on a fresh checkout.
Run the following commands from the workspace root, substituting
`key-guides-kanon` for `key-guides-air` to target Kanon.

```sh
pnpm --filter key-guides-air build
pnpm --filter key-guides-air test:e2e
pnpm --filter key-guides-air preview
```

Each app's `deploy` script rebuilds and publishes only its own Worker using
Wrangler. Check the public origin in its Vite config before publishing.
The app passes a single output directory from `emitPublication` to
`guideApp`. Only that hash is served under `/publication/<hash>/`.
The Worker reads the files through the `ASSETS` binding for SSR and Markdown.
Browser sessions load planning and search data on demand.

The shared page list drives routing, discovery, social cards and metadata.
Start each localized MDX file with a plain-text summary on one line for
the page description. The app supplies its cover, theme, favicons and
offline document. The offline plugin renders installation icons from the
SVG and precaches only the offline document and the SVG and ICO favicons.

## Memorial Edition

The [headless RealLive player](tools/reallive/README.md) reads a separate
Memorial Edition `Seen.txt`. Its CLI accepts **one-based** answers.

```sh
python -B tools/reallive/play.py --game AIR --me-root /local/air --interactive --flow --history 5
```

Set `REAL_LIVE_ME_ROOT` to a directory containing `air` and `kanon` to include
both local Memorial Edition archives in the test run.
