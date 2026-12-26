# Contributor & Agent Guidelines

This document defines the non-negotiable engineering principles and architectural direction for `key-guides` (AIR, Kanon, and future Key visual novel walkthroughs). It synthesizes the proven conventions of `clannad.moe` and the project's active evolution loops. Follow it strictly from the first commit of every layer.

## 1. Core Architectural North Star: Provable Facts First, Interpretation Second

1. **Source of Truth (`data/source/<Game>/`)**:
   - All gameplay facts originate from machine-extracted, interpretation-free game data (`build.json`, `graph.json`, `menus.json`, `vm.json`) generated deterministically from pinned Steam `SCRIPT.PAK` builds by `tools/extract_source.py`.
   - Never commit bulk game scripts, multi-line dialogue transcripts, or raw dumps of `SCRIPT.PAK` / `SEEN.TXT`. Permitted verbatim game text is strictly limited to functional menu anchors: exact 0-based choice labels and at most one short, substantive pre-menu prompt line immediately preceding the menu, plus digests, scene/offset coordinates, and message serials.
   - `tools/reallive/` provides an independent headless RealLive VM and interactive player for Memorial Edition cross-verification without contaminating Steam source data.

2. **Lean-First Provable Walkthrough Semantics**:
   - Every gameplay claim shown to a player — reachability, shortest paths, required vs. optional choices, route commitments, ending exclusions, branch conditions, counters/scores, carry/clear rules, event triggers, skip causes (entrance necessity & bypasses), save-point effects, and achievement/exit unlocks — must be **formally provable in Lean 4 against the extracted VM** before it enters the guide.
   - Higher-level editorial prose may ONLY sit on top of already-proven facts and must make **no independently maintained gameplay claims** that can drift from the VM.
   - Consolidate recurring gameplay rules into authoritative structured representations verified against the VM; derive planner behavior and natural multilingual explanations from that single verified source; delete any superseded manual copies in the same change.
   - Preserve exact proposition semantics (reachability, necessity, sufficiency, exclusivity, event contribution, conditional availability) and pair every soundness check with targeted negative controls (minimal invalid declarations accepted before and rejected after).
   - Keep core VM semantics, reachability, reduction, and ending/read-flow theorems strictly decoupled from guidebook layout, pagination, and UI presentation.

3. **Lean Proof Engineering Discipline**:
   - **Axiom boundary**: Enforce the strict three-axiom allowlist (`propext`, `Classical.choice`, `Quot.sound`). Never add `axiom`, `sorry`, or bypass checks.
   - **Performance & algorithmic rigor**: Apply `clannad.moe`'s proven Lean optimization patterns from day one — dense scene/register indexing and packed register ranks, cached run boundaries and shared sibling replay prefixes, pre-replay certification of automatic dispatch / menu outcome partitions / scoped VM arm partitions, static entrance necessity for skip causes, exact guard coverage and missing-outcome exclusion, and bounded title-return proofs.
   - Any further Lean latency optimization must be backed by measured CPU/phase profiling and same-machine before/after timings without weakening theorems or axioms.

## 2. Single Owner, Single Compiler, Structured References Over Prose

1. **Assign ownership before expanding any schema**:
   - **Derive** every fact computable from existing inputs (dates, 0-based choice labels, reverse lookups, skip explanations, ending/achievement guidance, route prerequisites). Delete writable copies and forbid manual schema overrides for derived facts.
   - **Bind** distinct identities once using stable coordinates (`scene+offset`, 0-based pick index, scope, stable ID). Distinguish a physical menu, a scoped occurrence, a logical question, and its displayed references.
   - **Declare** only irreducible intent with strict discriminated Zod schemas. Keep ranking and display policy separate from reachability.
   - **Verify** external claims against independent VM or script evidence capable of contradicting a shared input. Record evidence gaps explicitly; a missing witness never proves impossibility.
   - **Delete** the old decision in the same change so every fact has exactly one owner.

2. **Zero freehand gameplay prose & mandatory structured references**:
   - **Skip causes**: Declare as pure structured logic expressions (`not`/`any`/`all`/`picked`/`observed` + `bypasses`) verified for entrance necessity against the VM. Zero per-cause hand-written prose; zero hand-copied choice labels.
   - **Ending / achievement / route guidance**: Derive linked guidance and prerequisites from the verified planner projection. Never hand-write per-ending walkthrough paragraphs or duplicate unlock instructions.
   - **Save points**: Declare only irreducible intent (target menu, timing, scope, comparison/goal type). Derive dates, numbered choice labels, eligible histories, and outcomes from the verified graph/planner.
   - **Editorial notes**: Genuine scene context or aside notes that make no gameplay claim remain editorial, and whenever they mention another menu, choice, condition, event, route, or ending they MUST use typed `selectRefs` + numbered placeholders (`{0}`, `{1}`, ...) resolved by the compiler into clickable, localized `ReferenceToken` chips (with section disambiguation). Never hand-copy choice text or hardcode raw `#123` / `之前选择[xx]的话` strings in prose.
   - Fail compilation on dangling refs, unused refs, out-of-range placeholders, duplicate owners, or cross-locale placeholder mismatch.

## 3. Unified Node Semantics, Companion UX & Single Shared Engine

1. **One shared engine, thin game bindings**:
   - Build ONE shared guide model, ONE compiler, ONE planner, ONE layout/slot engine, ONE UI design system, and ONE SSR Web runtime shared by AIR, Kanon, and future Key titles.
   - Per-game packages/apps own ONLY game policy, verified data bindings, localized editorial MDX/terminology, game-specific artwork/palettes, game-specific utilities (e.g., Kanon local save-slot decoder), and deployment config. Never duplicate `buildNodes`, search pipelines, Markdown formatters, progress stores, or walkthrough controllers per game.

2. **Unified 6-type node schema & 5-dimension card detail modeling**:
   - Use strict Zod contracts and a single 6-type semantic classifier (menu, option, condition, condition branch, ending, event) with exhaustive per-type detail drawers and a unified `projectNodeSemantics` reading order.
   - Model every detail fact across 5 explicit dimensions: **ownership** (menu/option/path/condition), **purpose** (prerequisite/outcome/advice/warning/background), **applicability scope**, **display priority**, and **fact source** (derivable vs. editorial).
   - Never duplicate display of the same fact, never number comments, never put prose on flowchart cards (keep prose in the drawer, reading view, and search), and never hide genuine gameplay complexity just to shorten a panel.
   - Keep card measurements synchronized with rendered slots (`card-slots.ts`) and maintain real-node Storybook matrices across all 6 node types, drawer capabilities, and SideSheet history states.

3. **Player-task companion design ("My Guide")**:
   - Design around real player tasks (first run, pursuing a route, resuming, midway join, mistake recovery, unlocking late chapters, completing remaining endings/achievements).
   - Explicitly distinguish **confirmed progress**, **checklist completion**, **inferred history**, and **unknown game state**.
   - Eliminate unnecessary decisions, reading, and premature spoilers at their source instead of adding settings or tutorials. Keep a single visibility/spoiler policy across chart, detail, reading, search, and export.

## 4. Web Platform, Localization & Typography Standards (Aligned with `clannad.moe`)

1. **Real SSR on Cloudflare Workers**:
   - TanStack Start + TanStack Router + `@cloudflare/vite-plugin` with independent deployable Workers per game.
   - Build-versioned Worker edge cache (`worker-cache.ts`) separating HTML vs. `Accept: text/markdown`, honoring `HEAD`, `404`, canonical `308` redirects, `Vary: Accept`, refusing to cache `Vary: Cookie` / `private` / `no-store`, and enforcing security headers & HTML CSP (`security-headers.ts`).
   - Full SEO & agent discovery: per-route `<html lang>`, `<title>`, `<meta description>`, `canonical`, `hreflang` (`zh-CN`, `en`, `ja`, `x-default`), JSON-LD (`WebSite`/`WebPage`/`Article`/`BreadcrumbList`), on-demand 1200×630 PNG OG cards (`satori` + `@resvg/resvg-wasm` + two-stage `subset-font` WOFF1), `/{lang}/guide-markdown/{section}`, `/llms.txt`, `/sitemap.xml`, `/robots.txt`.
   - Split immutable publication artifacts (`manifest.json`, `sections/{id}.json`, lazy `planner.json`, lazy `search.json`): editorial/home pages must never fetch planner or search payloads.
   - Hydration-safe client state (`localStorage` hydrated after mount; zero React hydration warnings) plus synchronous pre-paint dark-mode `<head>` bootstrap without flash.
   - Lightweight typed Serwist offline recovery (`src/sw.ts` + `tsconfig.sw.json` + sized/maskable PNG icons): precache only a small emergency shell (`/offline.html` + favicons) and cache assets/pages at runtime. **Never precache multi-MB CJK font bundles.**

2. **Fonts identical to `clannad.moe`**:
   - Self-hosted split WOFF2 IBM Plex (`@ibm/plex-sans`, `@ibm/plex-sans-sc`, `@ibm/plex-sans-jp`) with `font-display: swap` injected via Vite plugin.
   - Load Latin `plex-sans.css` at the root and load ONLY the active locale's CJK stylesheet (`plex-sc.css` on `/zh/...`, `plex-jp.css` on `/ja/...`, none on `/en/...`). Never load SC and JP stylesheets together.

3. **UI stack & styling**:
   - Tailwind v4 + Radix UI primitives + Jotai state + localized MDX (`@mdx-js/rollup` + `remark-gfm`) for long-form editorial pages. Avoid hand-rolled multi-thousand-line CSS stacks and app-specific layout patches.

4. **Trilingual localization (`zh-CN`, `en`, `ja`)**:
   - Unified path-based URLs (`/zh/...`, `/en/...`, `/ja/...`).
   - `@inlang/paraglide-js` locale-module catalogs (`messages/{zh-CN,en,ja}.json`) with MF2 plural rules and explicit `{ locale }` calls (SSR concurrent-request safe; zero mutable global locale state; zero inline `t(...)` triples in components).
   - Quoted game text must match pinned Steam builds verbatim; never put paraphrased dialogue in quotation marks.
   - Reader-first natural localization in `zh`, `en`, and `ja` (no raw kana, unexplained romaji, or untranslated English in `zh`/`en` prose; consistent Japanese register per surface); use `localeSeparator(lang)` (`・` for `ja`, ` · ` for `zh`/`en`).

## 5. Language, Code Health & High-ROI Verification Discipline

1. **Repository hygiene**:
   - Write all repository docs, code comments, commit messages, PR descriptions, and issues in **English** (retain Japanese/Chinese only for game-script identifiers or verbatim Steam anchors).
   - Keep `docs/` strictly for durable reference specs; never commit one-off worklogs or temporary plans.
   - Use `oxlint` and `oxfmt` across all TypeScript/TSX code; enforce strict workspace package boundaries.

2. **Lean codebase & high-ROI tests**:
   - Eliminate low-signal AI boilerplate, dead code, redundant abstractions, and obsolete shims immediately.
   - **No coverage-retention mandate**: delete tautological ("1+1=2"), self-testing, pure-mock, brittle implementation-coupled (exact class/prose regex), or cross-layer-duplicated tests outright. Ask: *"What real production bug would slip past all other CI layers (Lean, typecheck, E2E, other unit tests) if we deleted this?"*
   - Keep unit tests fast, isolated, and focused (<300 lines per file); never loop full builds or repeat deterministic checks across chapter × locale × viewport matrices.
   - Reserve Playwright for representative browser flows (SSR without JS, hydration, focus/WCAG 2.2, layout/responsive, persistence/cross-tab, Worker HTTP/cache/OG/404/HEAD, offline recovery, and asset/font/payload isolation).
   - Run architectural/code-level audits at every milestone BEFORE player-perspective visual/UX audits.
