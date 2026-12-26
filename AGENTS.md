# Working in key-guides

- Write documentation, code comments and commit messages in English.
- Use pnpm 12.26.0 and the workspace catalog. Keep shared packages independent of game and app modules. Each app should consume only its own game.
- Keep game archives, bulk scripts, transcripts and player data outside the repository. Treat local installations as read-only. Preserve pinned builds, hashes, scene offsets and zero-based answer order.
- Keep the audited models in `formal/Steam` and the corresponding catalogs in `data/steam/{AIR,Kanon}`. Regenerate derived artifacts from their inputs. Investigate report differences before changing a baseline.
- Keep Lean self-contained at 4.16.0. Preserve the strict Lake options and the axiom audit. Keep game-specific assumptions in `formal/Air` and `formal/Kanon`.
- Run `pnpm check` before the Playwright suites. They preview the existing builds. Check both games after shared UI, offline cache or Markdown export changes.
- Use [RealLive](tools/reallive/README.md) for optional Memorial Edition comparisons. Keep snapshots and dialogue logs outside the checkout.
- Follow the [verification instructions](README.md#reproduce-the-baseline) before committing baseline changes. Never commit a temporary witness bundle or local build output.
