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

Each directory under `data/source/{AIR,Kanon}/` contains five deterministic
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
- `messages.json` indexes the first nonempty raw fetch interval reached
  through immediate jumps from each test arm, stopping at a retained action.
  Each half-open interval lists 0x324 offset and serial pairs in record order.
  The candidate generator pins the extracted file digest for offline checks.
- `vm.json` is the output of `steam_model.py`. Each program row holds the
  scene, offset, opcode, operands and fallthrough offset. The model records
  skipped opcode counts and guard reachability under the pinned entry and
  carry assumptions. Kanon admits four combinations of registers 12001–12002.
  AIR carries 12001–12069 from `seen241+415282` to `seen163`. These entry
  assumptions do not establish title-screen unlocks.

## Phase 6 evidence and limits

The table combines the archive audit with [native static analysis and
isolated probes](docs/native-runtime.md). The published Lean certificate
checks the script model and selected rules on decoded inputs. It assumes
the native runtime implements those rules. The last column lists what
the certificate does not establish end to end.

Run `python -B tools/audit_persistence.py` against the installed Steam builds
(`--common PATH` selects the library). It checks all ten source JSON values
by re-extraction, then compares a separate record scan with
`data/evidence/<Game>/persistence.json`. Use `--write` to regenerate just
these inventories. The tool reads SCRIPT.PAK, PARAM.PAK and the game
executable as bytes. It never launches the game or accesses player saves.

| Subject | Archive and native evidence | Outside the published Lean certificate |
| --- | --- | --- |
| AIR entries | The selector offers a prefix of DREAM (`seen170`), SUMMER (`seen700`), AIR (`seen163`), First Sky (`seen800`). In priority order it offers four entries if 12077 is set or the override equals 1, three if 12076 is set, two if 12073–12075 are all set, otherwise one. Lean proves this priority on decoded flags. | Which flags reach the selector in play and whether title input starts the selected chapter |
| AIR completion | All paths to the corresponding exits execute writes of 1 to 12073–12077. The last slot is written 1, 0, 1 in script order. SUMMER writes 12079 near entry and First Sky writes 12083 near its exit. | Accumulation across native restarts, save timing and disk commits |
| DREAM record | Before `seen241+415282`, 69 copies write 1–69 into 12001–12069. Entry at `seen163` copies them back before its first menu. The linked record has 12061 zero and 12019 reflects pick 0 at `seen190+183028`. | Which record a new game or a mid-route reload supplies |
| Kanon | `seen401+340340` sets Nayuki 12001 and `seen288+385812` sets Mai 12002 before the respective exits. Their tests are at `seen166+86952` and `seen248+105726`. No other 12xxx slot is tested. | Native initialization at `seen050`, reset timing and old-save precedence |
| Kanon title | The builder creates two pages with seven initially enabled buttons, five on the first page and two on the second. No progress gate was found in the builder. | Runtime admission and successful slot restoration |
| System data | The decoded slot 0 layout locates packed flags, CG and music bitmaps. The reader merges each with live bytes by OR. Isolated round trips checked the SAVEDATA envelope and XXH64 over the packed payload. Lean proves the OR rule given matching byte positions. | Reset order, disk durability and which state survives a reload |
| Ending markers | All paths to 12 of 15 AIR exits and all 11 Kanon exits require the corresponding `0x17A` record. Its signed operand indexes `ACHIEVEMENT_%03d` (1–12 in AIR and 1–11 in Kanon). | Whether the native handler runs with Steam stats ready on a given playthrough |
| Steam | The ready path calls `SetAchievement` and `StoreStats`. Separate gallery and music checks request the last two indices. The completion loop requests index 0 if every other entry passes. | Successful Steam grants for any of the 15 AIR or 14 Kanon entries |
| Collection tasks | Lean verifies [joint gallery and music completion](docs/native-runtime.md#joint-collection-reachability-a12) in eight AIR episodes and six Kanon episodes under the modeled task outcomes. | Whether actual scheduling, input and audio timing realize those outcomes |

The inventories list the raw write and test sites, both directions of each
copy, marker tails and other candidate signals. The auxiliary system flag
script has three exits per game and tests 22001. It is outside the story
roots. The PARAM gallery directory and proximity of other opcodes do not
identify award handlers. The retained model still zeroes system inputs
24003 (AIR) and 24006/24007 (Kanon). Allowing either outcome at their
tests in `pak_search.search(..., system_inputs=True)` changes guard coverage
but leaves the physical menu and exit inventories unchanged on these pins.

`Persistence.lean` tracks the raw offset before relocation. The all-path
check excludes jumps, calls and return addresses that could enter after a
marker or write. The archive scan also checks the intervening 0x16B and
EXIT records. A repeated write can leave a flag unchanged. No first-time
award follows from a write.

`Unlock.lean` composes concrete VM plays from an empty model state. Every
entry, including the first, requires an explicit engine transition between
two exact states. AIR witnesses exercise both directions of DREAM record
replacement, the other two clears, SUMMER, AIR and First Sky under an
assumed projection of the 69 slots and five completion flags. Kanon
witnesses retain only the two flags, repeat the first clear, exercise
both orders and reach Sayuri with Mai alone or both flags. These are
conditional examples. No title strategy is published from them.

Set `REAL_LIVE_ME_ROOT=out/me-work` for the optional Memorial Edition tests.
The headless player observes AIR title levels 0, 0, 1, 2, 3 after successive
clears and checks the restored history. Kanon reaches the Mai-dependent
branch on re-entry. The player retains G on `start` and stops AIR scenario
9032 before interactive title input. These observations concern a separate
edition and assume the player's bank semantics.

## Lean verification

Use the pinned Lean 4.16.0 toolchain and the same Python installation as
the extractor. Run from `formal/` with `python` on PATH.

```sh
lake build
lake env lean Axioms.lean
lake exe key-guides-verify-tests
lake exe key-guides-verify --strict-gaps
```

The five source files per game supply the gameplay facts. The shared verifier
in `KeyGuides/Verify.lean` reads candidate declarations from `data/semantics/<Game>/guide.json`
and the event, gallery and persistence inventories in `data/evidence/<Game>/`. The Python helper
rechecks label digests and the extracted graph, then proposes a choice DAG.
Lean checks instruction relocation, all legal continuations, guard exclusions,
scores and carry against the retained VM before replay. Every remaining guard
outcome needs a concrete execution. Every run checks that `gaps` lists the
[four external assumptions](docs/native-runtime.md#external-assumptions)
in order and `grants` is empty. `--strict-gaps` also checks the pinned missing
menus, independent AIR exclusion evidence and entrance counts. A title return
ends a run. Replay assumes the stated entries and treats skipped commands
as opaque. Native effects can change getter inputs or stall execution.

After building the Workers, run `pnpm verify:published` from the repository
root. It checks each immutable directory digest and runs
`lake exe key-guides-published AIR_DIR KANON_DIR REPAIR_JSON` from `formal/`.
The third argument is a JSON object. `repair` holds the retained DREAM
picks and the planner's replacement suffix. `hit` and `miss` record the
answer and handoff states for the repair and its excluded alternative.
Lean replays the repair through the VM to the first boundary after the
trigger. `dir` names a temporary directory containing `AIR.json` and
`Kanon.json` with event IDs, origins, stream offsets, inferred event and
ending joins, and confirmed recoveries. Each ending join records its
goal, menu, compatible rows, feasibility and option statuses.
The matching `.bin` files carry one little-endian 32-bit word per start or
transition in depth-first order, encoding row, progress, visit, link, hit and plan feasibility.
The script removes these files after verification.
The checker regenerates both VM certificates and compares the
planner, manifest bindings, physical choices, ordered splits, phase rules,
save comparisons, derived details, question labels, event references,
gallery counts, partitions and row-scoped flow edges.
It runs mutation controls against decoded publication values. Layout and
localized explanations are tested separately.

The literal write inventory includes nine additional unnamed AIR slots.
In exit order by scene and offset, the bindings are `seen241+415282`
(12085), `seen420+355798` (12089 then 12088), `seen501+354776` (12081),
`seen501+483426` (12087), `seen607+261632` (12082), `seen610+295948`
(12086), `seen703+119682` (12079) and `seen800+115280` (12083). Each
receives 1. These coordinates carry no achievement interpretation.
For each tracked slot, Lean derives the terminal value from the concrete
transitions and ordered literal writes. The restart theorem assumes title
admission and a projection that preserves that slot. AIR's copied DREAM
record has a separate projection proof.
At nine AIR and four Kanon system-input tests both successors reach
the same retained cursor through jumps alone. This comparison ignores
the test observation itself and makes no claim about skipped records.

The optional raw export contains one object per game. Row, root, plan and option
indices start at zero. `plannerGraph.rows[i].children[j]` selects the next
row after option `j`. `guidance.nodes[i]` gives the available exits, choice
exclusions and binary fork effect at that occurrence. A carry fork changes
the set of possible AIR handoff histories while keeping the same exits.
`guidance.targets` links roots to shared shortest plans and their required
choices across all successful paths. For each nonterminal row, `next` gives
one certified continuation pick per reachable exit in the same order.
Local necessity compares siblings at that row. Equal exit and carry sets
do not imply equal event outcomes or identical future inputs. `requiredBits`
is relative to a modelled entry scene. A linked event additionally needs
the corresponding DREAM history. Recovery refers to the confirmed prefix
and a hypothetical save before answering. It cannot detect a real game save.
The last eligible save can precede the choice that loses the goal. Its
repair suffix repeats the intervening answers, then changes the losing
answer and follows a viable continuation. Undo changes only the guide.
`terminals` binds `markerOnAllPaths` and `clear` to physical exits. Null
indicates no such certified binding. `gaps` records the external assumptions.
The extractor retains each raw 16-bit exit operand in the VM. Both graph
regeneration and the Lean export compare it with the physical exit.
The operand has no effect on the one-step title return.
Kanon exports `historyAxes` from the same definitions used for initialization
and completion. Each axis identifies a register, bit, source exit and the
root indices where the bit starts set. AIR has no clear axes.

`skipCauses` contains sufficient reasons for a skip. Evaluate `when` over
the completed prefix before the target, within its root if specified.
Unknown history cannot establish a negation. Each listed bypass independently
precludes subsequent entrance. The gate analysis includes all potential
return addresses, so it may omit a cause when callers cannot be distinguished.
`unreachable` and `missingGuardArms` refer to the complete entry model.

### Optional scenes

`data/evidence/<Game>/events.json` is a regression inventory of candidate
coordinates from `6e0764c:data/steam/<Game>/events.json`. Each candidate
pairs a physical VM test arm with a conjectured language over completed
plays. The monitor consumes the first designated answer, checks ordered
prior picks and records any excluded choice. Only visits marked `before`
are checked as prerequisites. All other visits are completion checks.
The hit bit is independent and absorbing. A separate projection predicts
the hit at each next menu or exit from the answer history and a set of
candidate boundary sites. Lean checks both directions on every legal
continuation, including selection tests omitted by the normalized graph.

Run `python -B tools/audit_siblings.py` against both pinned installations.
The optional `--common` points to the Steam common directory and `--write`
refreshes the event evidence. The audit checks the source index against the
archives. Lean derives the positive fetch interval from the VM and checks
its replay witness. `messages` counts all messages in that interval. `first`
and `identity.serial` identify the first record by offset and Steam serial.

Lean explores the opposite arm through local jumps, assignments and
witnessed test outcomes up to menus, calls, returns or scene changes.
When the opposite outcome is excluded at the last dispatch test, the
preceding selectable arm provides the comparison. `join` is the earliest
possible overlap with these fetches, capped at the positive interval end.
`distinct` counts messages before that boundary. The `messagePrefix` tier
covers 43 AIR and 40 Kanon events. Image actions identify command sites,
even when another arm uses the same resource. The `resourceAction` tier
applies to the bathroom follow-up below. An empty comparison without
actions yields `editorial`. Titles remain editorial in every tier. Local
differences imply no full-path narrative, playback or unlock claim.

For `alley`, `petition` and `quiet-prank-week`, Lean also checks the lists and their
difference against those windows, then replays the shared prefix and
both selectable answers, using zero for intervening choices. The first
two comparisons end at different menu boundaries. The third checks
the unchanged nonnegative 6006 value between the zero tests and excludes
three shared messages from the 31 in the positive window.

All 84 candidates have certified monitors (43 AIR and 41 Kanon). Three
Kanon contrasts also use the pinned windows and commands from the gallery
audit. Counts refer to message positions. Identical text can occur at
different positions.

- `bathroom-door` stops at the `seen166+129518` menu on the false arm of
  `+129488`. No message or image is attributed to arrival. Answer 0
  fetches the script's only IMAGELOAD of 1074 at `+130026`. Answer 1 has
  three messages before the join. Neither answer 1 nor the bypass loads 1074.
- `ayu-unpacking` uses the true arm of `seen090+224632`. Answer 0 reaches
  82 positions in `[224696,238408)` and the following menu. Declining or
  bypassing the question with register 2 set to 1 misses the window.
- `outside-council` uses answer 1 at `seen198+220698` and the true arm of
  `+220860`. The two traces from this menu are compared by fetched offsets.
  The 39 positions in `[228818,235072)` survive subtraction even though
  the sibling begins earlier. Both branches load image 10407.

### Gallery and music evidence

Run `python -B tools/audit_gallery.py` to compare both installations with
`data/evidence/<Game>/gallery.json`. Use `--common PATH` to change the
Steam library and `--write` to refresh only the evidence files. The audit
reads the pinned SCRIPT and PARAM archives and resource directory headers.
It stores numeric tables, record coordinates and digests without dialogue,
image or audio content. The candidate generator pins the SHA-256 of the
sorted-key Python JSON encoding of each raw extraction. The proposed grid
and missing-ID lists are checked separately in Lean.

| Game | Slots | Indexed IDs | Grid IDs with loads | Music IDs with references |
| --- | ---: | ---: | ---: | ---: |
| AIR | 72 | 162 | 121/123 | 26/28 |
| Kanon | 80 | 148 | 141/141 | 21/22 |

`Gallery.lean` expands negative slot numbers as one-based group references
and checks the byte budget, pack ranges, reverse indices and both system
enumerations. Only page entries contribute to the grid. The seven indexed
Kanon backgrounds and unindexed image 1039 stay outside it. System flag
commands supply an independent ordering check and never serve as story
witnesses.

The Python closure observes skipped commands at their original PCs. Lean
replays raw jumps, calls and returns alongside the compiled VM, requiring
each reported ID to have a command inside a traversed interval. IMAGELOAD
covers 0x37 and 0x137, including subscene-only IDs 1011, 1056, 1135 and
1137 in Kanon. Music references include both BGM (0x16B) and SETBGMFLAG
(0x17B). AIR lacks direct references for images 1142 and 1162 and tracks
100025 and 100026. Kanon lacks a direct reference for track 100021.

Each witness can come from a different play. The achievements page and
companion show these counts from the verified manifest. Native tasks use
all five IDs without direct story references. The published Lean certificate
does not trace playback, collection unlocks or persistence through to a
complete collection and a successful Steam grant.

The lazy planner explores one event at a time. An example stops at the
first input or exit boundary after the hit. AIR bird goals require the
actual DREAM prefix and its projected continuation. Direct bird starts
cannot establish that history. Save comparisons retain only goals whose
possibilities differ between siblings at the same occurrence. Dashed
event references indicate prerequisites and never replace flow edges.

## Guide compiler

Use Node.js 24 or later and the pnpm version in `package.json`. From the
repository root, with the Lean and Python prerequisites above installed, run

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm compile
```

Run `pnpm certify` for a fresh strict check. Tests, compilation and builds
also refresh `formal/certified-facts.json` if either the verifier inputs or
the cached output have changed. CI uses the same wrapper. The versioned
envelope binds both games to the sorted list of repository-relative file
paths and LF-normalized contents of the source JSON, Lean modules, toolchain,
Lake configuration, candidate generator and Python tools. The raw Lean export
alone is insufficient for publication. Keep both exports out of Git.

Each game's `data/evidence/<Game>/provenance.json` pins the following
SHA-256 digests of UTF-8 JSON.stringify output in producer key order.

- The source bundle is the array `[build, graph, menus, vm]`.
- The verifier pin covers the complete per-game result.
- The scene review pin covers the pair of the event inventory and the
  published `[id, visibility, zh, en, ja]` tuples in inventory order. Each
  locale binds both safe and full event labels for editorial review.
- The catalog pin covers the unchanged Steam metadata array.
- The editorial pin covers the sorted reviewed tuples
  `[site, exitId, marker, name, route]` with null for absent values.
  The historical terminal catalog is the interpretation reference.
  Check each physical binding against that reference when reviewing changes.
  The digest detects drift and provides no evidence of an API call.

`data/semantics/<Game>/guide.json` owns scene assignments, route groups,
physical exit identities, save intentions, sparse menu captions and note
references. The three files in `data/locales/<Game>/` supply matching
labels. A route and its destination section share a label when their IDs
match. Lean resolves save intents against the certified futures and event
monitors. It replays positive event comparisons to the first hit and checks
closure of the product states that cannot reach a hit. The compiler binds
localized labels and copies the certified `saves` into the planner.
Publication verification checks the complete array and each menu's row scope.
Translation changes leave the verifier cache intact.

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
a physical menu can mix incompatible histories. The verifier retains gate
cuts for entrance analysis. The guide displays scoped answer destinations
and proved pick prerequisites until a readable automatic check is certified.
For a condition-routed answer, `paths` records the caller pick, rows,
ordered test polarities and first boundary. Multiple paths may share a row.
Match the earlier choices or clear bits before highlighting a branch.
A checkpoint takes the first matching rule. Running a points test does
not imply that the points rule was selected.
A comparison save needs a reachable occurrence where the declared dimension
differs across answers. A resume point needs a reachable target. The AIR
handoff supplies a history for a subsequent entry without asserting a
title-screen unlock.

Ending details distinguish required script markers from clear writes.
Native analysis identifies achievement requests, including gallery and
music. The published Lean certificate does not establish that Steam awards
them. Ending names and route groups are editorial.
Search selects the same safe or full projection as the reader before
indexing. The publication contains both variants.
The local Kanon slot reader validates metadata and compressed block length
without inferring gameplay progress.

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
