# Kanon Steam walkthrough

Use the [workspace prerequisites](../../README.md#run-a-guide). From the repository root, run `pnpm install --frozen-lockfile` and `pnpm dev:kanon`.

The guide covers January 7–30 and the character routes in Chinese, English and Japanese. All 163 menus have authored notes and 120 have reviewed prompts. Set the Nayuki and Mai clear histories to constrain the planner. Leave either unknown to keep compatible histories available.

The browser stores manual progress under `key-guide.kanon.progress.v1`. The optional local save inspector reads metadata from selected `data*.info` and `data*.dat` files. Browsing a date leaves progress unchanged. Reading and About can copy or download the full walkthrough as Markdown in the current language, including spoilers and excluding progress.

## Check the production build

```sh
pnpm --filter @key-guides/kanon-app typecheck
pnpm --filter @key-guides/kanon-app test
pnpm build:kanon
pnpm --filter @key-guides/kanon-app exec playwright install chromium
pnpm smoke:kanon
```

Development and production builds run `generate.ts` to compile `out/kanon.json` and copy the verification and license text. Playwright previews `dist/` on desktop and mobile and writes results to `out/smoke/`.

The production service worker caches the guide and local evidence files on the first successful visit over HTTPS or localhost. Offline navigation restores the cached page and its hash route. Close older tabs to let an updated worker take over.
