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
snapshot. The compiler links numeric API keys to certified exit markers.
Completion remains unverified and gallery and music are external to this
model. The local Kanon slot reader validates the observed metadata and
compressed block length without inferring gameplay progress.

## Shared web runtime

Run `pnpm generate` after changing the shared Paraglide messages and before
standalone type checks or tests on a fresh checkout. `pnpm check` includes
generation and a separate WebWorker type check.

Each app binds one immutable publication and one public origin. Build the
site descriptor with `guideSite(origin, manifest, editorial, description)`.
Editorial paths start with a slash and omit the locale prefix. Use the same
descriptor for page heads, discovery and social images.

Use the following plugins from `@key-guides/web-kit/vite` in the app's Vite
config. Set `motif` to `sky` for AIR or `winter` for Kanon.

```ts
plugins: [
  ibmPlexFontDisplaySwap(),
  guideOffline(site.name),
  socialCards(site, motif),
  guideMdx(),
  guideParaglide(),
  ...guideStart(import.meta.dirname),
]
```

Provide `public/offline.html`, `public/favicon.svg` and `public/favicon.ico`.
The offline plugin derives the installation icons from the SVG. Bind static
assets as `ASSETS`, enable `nodejs_compat`, run the Worker first and disable
asset HTML rewrites and SPA fallback. Serve the publication under its
hash directory. At the Worker entry, use the asset binding to read the
publication without a recursive request to the Worker.

```ts
import { env } from 'cloudflare:workers'
import { guideMarkdown } from '@key-guides/guide-ui/markdown'
import { discovery } from '@key-guides/web-kit/discovery'
import { publicationSource } from '@key-guides/web-kit/publication'
import { socialCard } from '@key-guides/web-kit/social-card'
import { createStartWorker } from '@key-guides/web-kit/worker'
import { site, manifest, publicationUrl } from './site.ts'

const source = publicationSource(publicationUrl, url => env.ASSETS.fetch(url))
export default createStartWorker({
  discover: discovery(site, guideMarkdown(source, manifest, site.origin)),
  socialCard: socialCard(env.ASSETS),
})
```

Use `GuideDocument` from `@key-guides/web-kit/start` as the Start root shell
and import `@key-guides/guide-ui/style.css` once. Call `loadPage(site, location.pathname)`
in the route loader and pass its result to `pageHead(site, page, locale)`.
Wrap pages in `SiteShell`. Editorial routes render localized MDX inside
`EditorialShell`. Only chapter loaders call `source.chapter(manifest, sectionId)`.
Pass the resulting sections, manifest, locale and browser publication source
to `Walkthrough`. Keep source functions outside serialized loader data.

## Memorial Edition

The [headless RealLive player](tools/reallive/README.md) reads a separate
Memorial Edition `Seen.txt`. Its CLI accepts **one-based** answers.

```sh
python -B tools/reallive/play.py --game AIR --me-root /local/air --interactive --flow --history 5
```

Set `REAL_LIVE_ME_ROOT` to a directory containing `air` and `kanon` to include
both local Memorial Edition archives in the test run.
