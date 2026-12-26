# @key-guides/web-kit

The game app owns its routes, published files, progress schema, and editorial copy. This package supplies the shared runtime. Import its public subpaths only.

## Build and Worker

Use the Vite plugins in the app config. Each card describes a localized page using its path **without** the locale prefix, query, or fragment. Include every editorial page, guide intro, and published section in the allowlist.

```ts
import { guideMdx, guideParaglide, guideStart, ibmPlexFontDisplaySwap, socialCards } from '@key-guides/web-kit/vite'

const plugins = [
  ibmPlexFontDisplaySwap(),
  guideMdx(),
  guideParaglide(),
  socialCards({ site, cards }),
  guideStart(),
  react(),
]
```

`guideStart()` configures Cloudflare's SSR environment and TanStack Start's route splitting. Use a Wrangler main entry with `nodejs_compat` and an `ASSETS` binding. Set `run_worker_first` to true and both `html_handling` and `not_found_handling` to `"none"` so missing assets reach SSR.

```ts
import { createStartWorker } from '@key-guides/web-kit/worker'

export default createStartWorker({
  buildVersion: __BUILD_SHA__,
  queryKeys: path => path.includes('/guide/') ? ['node', 'view'] : [],
})
```

Define the build SHA in the app's Vite config. Include every query parameter that changes public HTML. Keep account or player state out of public responses. Use `createWorkerHandler` for custom asset or Start dispatch. Only the Worker writes to the edge cache. The card handler keeps a bounded in-memory PNG cache per isolate.

Create a single `createGameSocialCardRenderer('sky')` (AIR) or `createGameSocialCardRenderer('winter')` (Kanon) from `@key-guides/web-kit/social-card` in the server route. Pass it the request for `/{lang}/og/$.png`. The home page uses `home.png`. The renderer loads the generated WOFF1 subsets through the asset binding.

## Documents and hydration

- Call `loadUi(lang)` from `/i18n` before SSR and before client hydration. Use `m.ui_site_guide({}, { locale: lang })` and validate URL prefixes with `languageFromPrefix`. The shared project uses the local Inlang plugin. Run `pnpm --filter @key-guides/web-kit generate` for standalone editor types.
- Import `@key-guides/web-kit/fonts.css` for the font stack. Link `plexSansUrl` in the root head and the non-null result of `localeFontStylesheet(lang)` in the locale head. Both helpers come from `/fonts`.
- Render `ThemeHead` from `/client` before stylesheets. It runs `themeBootstrapScript(theme)` before paint. Set `suppressHydrationWarning` on the document element whose theme attribute the script changes.
- Use `useHydratedStorage({key, initial, decode, encode, merge})` with `storageKey(game, kind)`. Supply deterministic defaults and the game's existing decoder. Reading pins and appearance use raw strings. Return null from the encoder to remove a key. The optional merge function reconciles current and incoming snapshots. Call `update(latest => next)` for local edits. Keep game-specific conflict checks and locking in the app.
- Scope `createPublicationLoader(read)` from `/publication` to a single immutable build. The reader resolves relative JSON paths against that build. Only `section(id)` also requests the manifest. Load the planner and search index when those views open.

## Routes

Use `buildPageMetadata` from `/seo` for the TanStack route head. Supply the same origin, path, and language as the card and discovery entries. A section ID enables Article metadata and a Markdown alternate.

| Route | Helper from `/discovery` |
| --- | --- |
| `/` | `rootRedirect` |
| `/{lang}/guide/{section}` | `serveGuide` for HTML and negotiated Markdown |
| `/{lang}/guide-markdown/{section}` | `markdownResponse` with the canonical HTML URL |
| `/llms.txt` | `llmsResponse` |
| `/sitemap.xml` | `sitemapResponse` with locale-independent paths |
| `/robots.txt` | `robotsResponse` |
