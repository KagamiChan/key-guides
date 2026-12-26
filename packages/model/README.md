# @key-guides/model

The shared Zod schemas describe the [Steam catalogs](../../data/steam/README.md), semantic cards and guidebook records. Use `catalogSchema` for the twelve compiler inputs. Validate skip causes, save points, achievements and editorial content separately with `SkipCauseSchema`, `SavePointSchema`, `AchievementSchema` and `EditorialBundleSchema`.

Preserve the locale order `[zh, en, ja]` when reading a triple. Use `localized` to address its values by locale. A `Pick` stores the physical menu site and a zero-based answer index. Keep repeated destinations in source order.

The browser-safe `@key-guides/kanon/slot` exports `parseKanonInfo` and `parseKanonDat`, which accept byte views of supported save profiles. They expose metadata for local review and discard narrative previews. The host decides which files to open.
