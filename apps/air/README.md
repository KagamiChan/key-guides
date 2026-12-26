# AIR Steam walkthrough

Use the [workspace prerequisites](../../README.md#run-a-guide). Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm dev:air
# Stop the development server before running the checks.
pnpm check
pnpm --filter @key-guides/air-app exec playwright install chromium
pnpm smoke:air
```

Playwright starts Vite preview on the existing Cloudflare Worker build and writes screenshots to `out/playwright/`. The suite covers SSR without JavaScript, hydration, discovery endpoints, language-specific fonts, keyboard and touch navigation, and cross-tab progress.

## Publication

The generator runs `loadAir()` against the verified Steam catalog. It publishes 123 menus with 83 reviewed prompts, 100 spoiler-gated outcomes, 19 skip explanations, 15 save points and 15 manual Steam achievements. The unreachable July 23 choice is explained in the AIR reading overview. It has no chart node.

`emitPublication()` writes the manifest, section files, guidebook, planner and search index under `out/publication/`. A section carries its own prompts and notes. The guidebook includes the chapter directory and cross-section references. The browser can expand the chart, open the companion, restore a saved run and search without including the entire graph in the initial HTML.

Edit localized pages under `src/content/` and AIR messages under `messages/`. Keep the intro and verification sections in the same order across languages. Their headings and paragraphs feed the search and editorial checks. Release tables, citations and verification figures come from `games/air`. Vite regenerates the tracked TanStack route tree. Paraglide output, Worker bundles and generated publications stay outside version control.

## URLs and storage

The Worker redirects `/` to `/zh/`, `/en/` or `/ja/` using the request language. Old hash links are converted in the browser. For example, `/#/en/chart/d23/seen230+145892` opens `/en/guide/d23?view=chart&node=seen230%2B145892`. Other views are `reading`, `guide` and `progress`. The introduction lives at `/en/guide/intro`.

Request a chapter with `Accept: text/markdown` or use `/en/guide-markdown/d18`. Reading and About offer the full guide via `/en/guide-markdown/all`. Markdown includes spoilers and omits player progress.

The browser keeps confirmed answers, goal selections, history, completion marks and manual Steam checks under `key-guide.air.progress.v1`. Reading pins and appearance use `key-guide.air.reading-pin.v1` and `key-guide.air.appearance.v1`. Chapter entry is manual. A route plan never unlocks an entry or awards progress.

The Worker uses the `ASSETS` binding and serves localized 1200 × 630 PNG cards under `/{lang}/og/`. The pre-paint theme script runs before the font stylesheets. Only the active language gets a CJK stylesheet. Offline precaching is deferred to Stage 3.
