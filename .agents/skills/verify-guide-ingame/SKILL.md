---
name: verify-guide-ingame
description: Audit rendered AIR and Kanon walkthroughs against live Japanese Memorial Edition scripts with tools/reallive/play.py. Use for blind-player checks of choices, text and flowchart claims, conditions, save points, planner advice, alternate branches and endings.
---

# Verify AIR and Kanon walkthroughs in game

## Start as a blind player

1. Open the requested live website or local preview in a browser. Record the URL, language, chapter and visible starting assumptions. Read the text view and the flowchart, including drawers, legends, condition cards, notes, save points and planner advice where available.
2. Predict the next menu, available answers and outcome from the rendered page before playing. Follow the instructions literally. During the audit, keep source, catalogs, generated JSON, formal models and solver internals closed. Consult them only after recording a concrete player-facing discrepancy if diagnosis is requested. If the page is unavailable, report that limitation separately.
3. Use the existing CLI. Keep installations read-only and keep snapshots, transcripts, game files and player data outside the checkout. Never fabricate a clear or edit a snapshot. Keep a pure audit read-only unless the user requests fixes.

## Play the pinned scripts

Run from the repository root with Python 3.12 or 3.13. Substitute the local extracted all-ages Memorial Edition folder containing `SETUPDATA/GAMEDATA/Seen.txt` or the file itself. The runner checks its SHA-256. Planning also requires Node.js 22.19+ on 22.x or 24+.

```sh
python -B tools/reallive/play.py --game AIR --me-root /local/air --interactive --flow --history 5 --watch F:318
python -B tools/reallive/play.py --game Kanon --me-root /local/kanon --interactive --flow --history 5 --watch F:392 --watch G:3
python -B tools/reallive/play.py --game AIR --me-root /local/air 1 2 1 1 --flow --json
```

- Enter a **one-based** button number or an exact Japanese option label. Positional numbers play a prefix. Blank input or EOF stops cleanly. Use `--json` for one event per line.
- At a menu or ending, use `history` (20 lines) or `history N` (1–1000) without advancing. Compare the prompt, speaker and narration before and after each decision. A menu alone does not establish who appeared or acted. Preserve player-name placeholders such as `＊Ａ`. Cite scene and decimal byte offset instead of copying dialogue.
- Before the earliest relevant fork, enter `save`. Try one branch through the claimed outcome, then `restore` and try the other. Restore keeps the checkpoint. Nest saves when needed and `drop` the top checkpoint when done. Checkpoints include G, so restoring also rewinds clears.
- Use `save-file /tmp/fork.json` to save the current stop immediately or `--save-state PATH` to save on clean stop. Give independent runs distinct paths. Resume trusted snapshots with the same game and `--load-state PATH`. Continue manually so the prior choices stay intact.

## Establish a baseline, then vary the history

Use `--guide` for an exit or event ID when the task supplies one or the page exposes it. It starts clean and plays prerequisites automatically. A successful plan alone cannot test whether a prerequisite is necessary. Use `--until` with a Steam site or physical menu number to take over **before** the planned answer. Steam sites and ME offsets are different coordinates.

```sh
python -B tools/reallive/play.py --game AIR --me-root /local/air --guide ramen-redial --until 8 --flow --save-state /tmp/air-fork.json
python -B tools/reallive/play.py --game AIR --me-root /local/air --load-state /tmp/air-fork.json --interactive --flow
python -B tools/reallive/play.py --game Kanon --me-root /local/kanon --guide second-taiyaki --until seen050+40286 --interactive --flow
python -B tools/reallive/play.py --game Kanon --me-root /local/kanon --guide seen259+8348 --flow
```

## Challenge the page

- Compare every visible title, summary, label, button order, route badge and note with the live sequence. Read each requested language independently. Check whether the prose treats a pending action as already complete.
- Trace each wire, loop, skipped menu, retry and cross-chapter link. Test both arms of each condition, including declining or missing the earlier menu. Hold later answers constant where possible. Follow recommended recovery instructions exactly from the proposed save point.
- For AIR, distinguish DREAM, SUMMER and AIR entry, July 19 carry (`F:318` and `G:318`) and ending flags (`G:14` through `G:18`). For Kanon, compare score changes (`F:392`), route flags (`F:390`, `F:391`), prior clears (`G:3`, `G:4`) and early returns. Repeat `--watch` for other registers. Check the transfer coordinate before shared credits.
- Check drawers, deep links, return focus and narrow-screen framing when navigation affects the decision. Record the viewport and interaction steps for UI problems.
- Separate edition differences from guide defects. First Sky is Steam-only. The ME quiet-prank-week path needs the second fireworks answer. The VM skips rendering and audio and models credits input. Direct `--scene` entry assumes admission. Do not infer native title behavior, Steam execution or save compatibility from this run.

## Report reproducible findings

For each discrepancy, give the page location, visible claim, predicted and observed results, minimal command and choices, checkpoint history and relevant ME coordinates. Classify it as guide content, presentation, planner, or runner/environment. Distinguish checked cases from untouched branches and state any missing evidence.
