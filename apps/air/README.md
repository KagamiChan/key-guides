# AIR Steam walkthrough

Use the [workspace prerequisites](../../README.md#run-a-guide) and run the commands below from the repository root. The guide includes 83 reviewed prompts across 123 menus, with notes in Chinese, English and Japanese for every menu.

```sh
pnpm install --frozen-lockfile
pnpm dev:air
# Stop the development server before running the checks.
pnpm --filter @key-guides/air-app typecheck
pnpm --filter @key-guides/air-app test
pnpm build:air
pnpm --filter @key-guides/air-app exec playwright install chromium
pnpm smoke:air
```

Both development and production builds call `loadAir()`. The compiler checks the public Steam catalog against its model before writing the browser data and search index in `out/`. Vitest regenerates those inputs. Playwright runs against the existing `dist/` through Vite preview and saves screenshots under `out/playwright/`.

The generator validates save points, skip causes, achievements and editorial content against the shared model schemas before writing `out/guidebook.json`. The chart links reachable menus and conditions to their explanations. The AIR reading overview explains the unreachable July 23 choice when spoilers are enabled.

The static app uses hash links for locale, view, section and optional chart position. The guidebook routes are `#/<lang>/intro`, `achievements`, `timeline`, `staff`, `buy` and `about` for `zh`, `en` and `ja`. The shared appearance bootstrap runs in the document head before the stylesheet.

The browser keeps confirmed answers, goal selections, history, completion marks and manual Steam achievement checks under `key-guide.air.progress.v1`. Achievement checks are independent of completed goals. Chapter entry is manual. A route plan never unlocks a title screen entry or awards progress.

Reading and About offer the complete walkthrough as Markdown in the current language. Both download and copy include spoilers and omit player progress.

Production builds generate `sw.js` from the worker template and a sorted list of built assets. The cache version covers the worker and asset contents. Visit once online over HTTPS or localhost to install the offline guide. Navigation tries the network first. If offline, the cached HTML and its matching scripts restore the hash route. Close older tabs to let a waiting worker activate and remove earlier AIR caches.

## Cloudflare Workers

Build first, then run `pnpm --filter @key-guides/air-app exec wrangler deploy --dry-run` to check the static asset configuration. Run without `--dry-run` only when releasing. The Worker serves `dist/` with revalidated HTML and immutable hashed assets. It needs no API bindings, game installation, account data or cookies.
