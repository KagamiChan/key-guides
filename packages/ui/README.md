# @key-guides/ui

React 19 components for a localized walkthrough. The host supplies the graph, translated content, planner output and progress callbacks. The package has no game or planner imports.

## Document setup

Import Tailwind v4 and the kit once in the application's CSS entry point.

```css
@import "tailwindcss";
@import "@key-guides/ui/styles.css";
```

Use a JSX-capable TypeScript config (`"jsx": "react-jsx"`). Load the host's IBM Plex Sans, SC and JP font files. Render the same theme in the document and in `SiteShell`. Keep the charset first and place `ThemeHead` before blocking stylesheets in the initial server response.

```tsx
import { airTheme, rootTheme, ThemeHead } from '@key-guides/ui'

<html lang={locale} data-theme={rootTheme()}>
  <head>
    <meta charSet="utf-8" />
    <ThemeHead theme={airTheme} />
  </head>
  <body>{children}</body>
</html>
```

Use a trusted build-time theme. The synchronous script reads a site-scoped string before hydration. System mode removes the attribute and storage override. CSS and two media-qualified theme-color tags follow the OS. The shell's appearance control listens for changes from other tabs. Avoid additional theme-color tags or a second owner of the attribute. Pass a CSP nonce to `ThemeHead` if needed.

## Seasonal composition

| Site | Base theme | Brand | Chapter navigation |
| --- | --- | --- | --- |
| AIR | `airTheme` | `FeatherMark` | `ChapterRibbon` with DREAM / dream, SUMMER / summer, AIR / wing, Hatsuzora / dawn |
| Kanon | `kanonTheme` | `TaiyakiMark` | `DateRail` with January days 7 through 30 |

Each app extends its base theme and supplies its own cover illustration and search dialog. Use `guideMatches` to add guidebook hits to the app's ranked results, then pass the counts from `filterSearch` to `SearchFilters`.

Pass a localized label to each ribbon. For `RouteMark`, pair Ayu with taiyaki, Nayuki with clock, Makoto with leaf, Shiori with crystal, Mai with crescent, Sayuri with ribbon and common with rooftops. A null name hides the motif.

## Data and navigation

- Map chapter data to the `GuideNode` union in `src/types.ts`. Use stable IDs, resolved labels and source order. Menu and option indices are zero-based. Only their visible numbers start at one. Supply checks and their automatic result in reading order.
- Pass unscaled layout boxes, the drawing size and SVG paths to `FlowchartCanvas`. The default layout uses 224 px cards and a 32 px gap. For compact layouts, pass `{ cardWidth: 154, colGap: 16 }` as the fifth argument to `layout` and carry each box's `width` through to the canvas. The canvas also reflows supplied 224 px boxes in narrow containers. Observe unscaled card border boxes and rerun layout when their heights change.
- Supply a `readingHref` leading to `ChapterReadingView`. Set `hideReadingLink` if a mode switcher already provides it. Use `onReset` to position a custom anchor after the toolbar or keyboard resets zoom.
- For explicit navigation, close the sheet and pass `locateRequest={{ id, seq }}` with the playable card ID. Increment `seq` for every jump, even to the same ID. The canvas keeps the current zoom, frames the destination with its answers when they fit and focuses the card. Leave the request unchanged during ordinary renders and panning.
- Use the optional `kg-menu-bg` palette entry or override `--kg-menu-bg` on a container to customize choice menus. Supply `from` and `to` on each wire to share arrowheads at joins and trace recorded answers.
- Open `NodeDetailSheet` with `{ entries: [id], index: 0 }`. Keep the node map available for every linked destination. Store the updated history from `onHistoryChange` and unmount on close. Use `pushHistory` for external jumps while the sheet is open. Pass actions as `footer` so they share the mobile dialog's focus boundary. Within `SiteShell`, the open sheet marks its inspected card separately from `currentId`. Other hosts can pass `inspectedId` directly.
- Pass the full ordered section to `ChapterReadingView`. It groups options and branches by ID. Use `spoilerNotice` for a shared placeholder, `onLocateInChart` for group jumps and `navigation` for previous and next section links. An empty node list renders the chapter overview.
- Pass the goal, shortest witness, recovery checkpoint and ordered recovery steps to `CompanionPanel`. Supply one history control for the listening bit or separate controls for the two route clears. Every value is `0 | 1 | 'unknown'`. Recompute the plan in the host when constraints change. The host resolves spoiler-safe titles, tones, notes and search candidates before rendering.
- `SlotMetadataReviewCard` accepts only display data from a reviewed slot. It has no progress callbacks or file access.

## Guidebook

Validate companion records with `SkipCauseSchema`, `SavePointSchema`, `AchievementSchema` and `EditorialBundleSchema` from `@key-guides/model`. Pass the parsed records directly. Localized fields use the catalog order `[zh, en, ja]`. The host checks that references exist in its own game and decides when spoiler-sensitive notes and save points may be shown.

- Include `SavePointsDialog` and `HelpLegendDialog` in `SiteShell.navigation`. Both supply their own trigger. Pass `chapterLabels` to translate chapter IDs and `menuNumber(menu)` to return the visible one-based number from the host's menu index. Bind `spoilers` to the live preference. It defaults to true. When false, each checkpoint hides its title, purpose and branches until revealed. The locate callback receives the menu ID after dismissal.
- Use `messages[locale].showSpoilers` and `hideSpoilers` for the action that a spoiler button will perform. The existing `spoilers` label remains available for checkboxes.
- Set `hasSavePoint` and `skipCause` on the relevant `GuideNode`. Include each referenced menu and option in the sheet's node map. A reference with pick zero opens `menu/0`. Omitting the pick opens the menu itself.
- Pass a set of achievement IDs as `AchievementsView.completed` and persist changes from `onCompletionChange(id, checked)` per game. Hidden items require individual or list-wide disclosure before editing. Both `onLocateInChart` and `onGoalChange` receive a story exit ID. Pass a translated string or a function `locateLabel(exitId)` for destinations such as linear chapters. Return `undefined` to keep the chart label. The checklist never reads Steam or changes game saves.

### Editorial pages

Pass `locale` and the same parsed `editorial` bundle to each page. External citations use `{ label, url }` with a localized label and an HTTPS URL. The host owns routes and local assets.

- `IntroGuidePage` accepts a `footerAction` after the intro.
- `TimelinePage` preserves input order and formats a year, month or full ISO date in UTC at the supplied precision. Set `timelineScope` to explain date conventions, pass `buyHref` for the local buying guide and attach a `source` to each entry. All games includes `pc`, `console` and `steam`. Anime and media have their own filters. Older `game` and `release` tags share their filters with `pc` and `steam`. Override labels via `filterLabels`.
- `StaffPage` displays `staffGroups` when present and otherwise uses flat `staff`. Give each group a unique ID, title and rows of role, name and optional note. Supply `scope` for edition limits and `columns` for two custom headings such as Character and Voice. Put shared `sources` on the group or cite individual rows.
- `BuyEditionsPage` prefers each edition's `links` over its single `url`. Use a citation with an optional `kind` of `store`, `manual` or `official` for each action. The `actionLabel(edition, index)` callback applies only to single URLs. Derive `comparisonRows` from the same facts used in cards. Each row contains localized `feature`, `steam`, `switch` and `legacy` cells.
- `AboutVerificationPage` accepts local report and method links as the `evidence` prop. Provide `about.licenses` as separate label/value pairs for code and content, each with an optional URL. Add citations to `about.sources`. Supply `about.errata.body` with an optional localized, selectable `template` and optional citation in `link`. Only include a reporting link when a destination is confirmed. Keep player details out of the template. Copying uses the local clipboard.

## Checks

```sh
pnpm --filter @key-guides/ui typecheck
pnpm --filter @key-guides/ui test
```

Contrast checks cover solid token pairs. Verify artwork crops, text wrapping, focus visibility and the order of the emitted head resources in each host application.
