# Steam guide compilation

Use `loadAir()` from `@key-guides/air` or `loadKanon()` from `@key-guides/kanon` at build time. Each loader calls `loadPublication` to validate the twelve catalog files and join achievements, save points and skip causes to the compiled cards. Only the game policy can identify an excluded troubleshooting site. Save branches must match the complete ordered list of answers and their labels. Compilation uses Node and the repository's Python 3.12+ reducer via `python -B`. It reads only the checked-in public models and catalogs. The game packages expose browser-safe history selectors and presentation policy through `./policy`.

- `reading` is the checked DAG. `cards` expands its ordered arms into separate semantic nodes. Event cards annotate a choice and have no executable successors. `details` holds the prose. Source answer indices are zero-based. The legacy menu numbers include excluded physical sites in the original numbering.
- `chapters` projects cards in reading order. `search` shares stable aliases across the three locale fields. Kanon also exports a January 7–30 date index across route sections.
- Pass the compiled cards and diagram to [@key-guides/layout](../layout/README.md) for chart coordinates and wires.
- `exportPlanner(planner)` returns a version 1 JSON string. Each root maps to a row index. The zero-based children of each row index the next decisions. The row stores the cumulative score before answering. Its corresponding node supplies score gains, gate predicates or a terminal marker. A terminal's optional carry names a possible later root and never adds a playable edge.

Run `python -B tools/verify_steam.py --check-planners` from the workspace root after [building Lean](../../README.md#reproduce-the-baseline). This exports both compiled planners, checks their rows against the Lean reductions and compares the replay reports.

## Split publication

Both app generators call `emitPublication(bundle, outDir)` and write the following JSON under `apps/<game>/out/publication/`. The current apps still use their existing payloads. The split files can be read independently by future server and browser loaders.

- `manifest.json` identifies the build, locales, ordered sections, node owners, counts and optional calendar. Its SHA-256 digest covers the named payloads and manifest metadata. The pinned Steam hash remains in the planner.
- `sections/<id>.json` contains the ordered semantic cards with localized titles and the diagram ports owned by that section. Use `nodeToSection` to resolve an outgoing destination. A drawing group can occur in multiple files with different owners.
- `planner.json` contains the planner graph for Companion or My Guide. `search.json` contains localized search terms, prompts and aliases. Neither is required to read a section.
- `guidebook.json` contains the validated achievements, save points, skip causes and catalog references.

## Queries with [@key-guides/planner](../planner/README.md)

Call `replay(planner, roots, visits)` with one root or an array of compatible roots and an ordered list of `[site, index]` pairs. Use `airRoots('unknown')` for direct bird entry with unknown listening history or `kanonRoots({ nayuki: false, mai: 'unknown' })` for partially known clears. A conflict gives the first inconsistent visit index. Reading and simulated plans never award progress.

Call `plan(planner, run, goal)` with a physical exit or an event key from `planner.events`. Each root has its own result. A null result means the target is unavailable from that root. Otherwise `keep` is the count of recorded visits to retain before following the witness. A shorter prefix signals rollback. A replaceable pick may require changes later in the witness. The event handoff splits a conditional cross-chapter witness at an answer count. Direct entry may return extra prior requirements and exclusions. Pass a complete prior run as the fourth argument to check those facts.

`opportunities(planner)` aggregates route losses over all contexts. Supplying a replay limits warnings to its current checkpoints. `savePoints(planner, run, exitA, exitB)` returns pairs of distinct simultaneous answers that preserve the respective endings in every compatible context. No load or persistence rule is assumed.

The Kanon metadata readers in `@key-guides/kanon/slot` accept byte views. They validate the observed profiles only. They return no progress, raw save payload or narrative preview.
