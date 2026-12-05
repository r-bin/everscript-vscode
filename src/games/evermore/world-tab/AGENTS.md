# src/games/evermore/world-tab — agent rules

Kind: **feature** (see `/AI_ARCHITECTURE_GUIDE.md` §2). What the folder does: [README.md](README.md).

## Owns
- The radar panel's **World** tab: interactive Evermore room-connection graph, exit/entrance inspector, cutscene-chain highlighter, door-randomizer shuffle-pool filters, and JSON export (`host.ts`, `render-world-tab.ts`, `webview/`).
- Graph extraction and 1:1 door-pair matching belong in `../script-model/world-graph.ts`, never here.

## Dependencies
- Libraries only: `../script-model`, `../script-vm`. `.depcruise.js` rule `world-tab-no-features`.
- The Maps tab's room opener arrives through the page (`gotoVanillaRoom`).
- No VS Code API in `host.ts` (ROM loader and save dialog are injected by `radar-open.ts`).

## State owned
- `host.ts`: `_cache` (cached `WorldGraph` for one ROM buffer).
- `webview/world-tab.dom.ts`: `st` (active graph, selection, enabled connection kinds, preset, act filter, search query, pan/zoom transform).

## Tests
- `tests/memory/world-tab.test.mts` — unit, host (no-ROM & ROM), and Playwright DOM checks (skips without Playwright). `WORLD_TAB_SHOT=<dir>` saves a screenshot.
