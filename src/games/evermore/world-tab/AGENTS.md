# src/games/evermore/world-tab — agent rules

Kind: **feature** (see `/AI_ARCHITECTURE_GUIDE.md` §2). What the folder does: [README.md](README.md).

## Owns
- The radar panel's **World** tab: interactive Evermore room-connection graph, optional **Map Atlas** mode (ROM-header-sized placeholders with lazy on-screen map renders, step-on/B-trigger overlays, entrance pins, Act highlights, trigger→entrance connections, and branching exits drawn as trunk → decision node → arms), exit/entrance inspector, cutscene-chain highlighter, door-randomizer shuffle-pool filters, **Exit Debug** mode (Green/Yellow/Red block quality + swappable next-room-prep script viewer), and JSON export (`host.ts`, `map-render.ts`, `render-world-tab.ts`, `webview/`).
- Graph extraction and 1:1 door-pair matching belong in `../script-model/world-graph.ts`, never here.

## Dependencies
- Libraries only: `../script-model`, `../script-vm`, `../maps`. `.depcruise.js` rule `world-tab-no-features`.
- The Maps tab's room opener arrives through the page (`gotoVanillaRoom`).
- No VS Code API in `host.ts` (ROM loader and save dialog are injected by `radar-open.ts`).

## State owned
- `host.ts`: `_cache` (cached `WorldGraph`, transition globals, per-room `RenderedWorldMap` thumbnails, and per-edge `EdgeExitScript` extractions for one ROM buffer).
- `webview/world-tab.dom.ts`: `st` (active graph, layout, optional `viewMode` / `atlasLayout`, selection, enabled connection kinds, preset, `debugMode`, `edgeScripts`, act filter, search query, pan/zoom transform) and `atlasQueue` (viewport-culled LRU `<image>` mount cache in `world-atlas-render.dom.ts`).

## Tests
- `tests/memory/world-tab.test.mts` — unit, host (no-ROM & ROM), and Playwright DOM checks for both Graph and Map Atlas modes (skips without Playwright). `WORLD_TAB_SHOT=<dir>` saves screenshots.
