# src/games/evermore/world-tab — agent rules

Kind: **feature** (see `/AI_ARCHITECTURE_GUIDE.md` §2). What the folder does: [README.md](README.md).

## Owns
- The radar panel's **World** tab: interactive Evermore room-connection graph, optional **Map Atlas** mode (ROM-header-sized placeholders with lazy on-screen map renders, step-on/B-trigger overlays, entrance pins, Act highlights, trigger→entrance connections, and branching exits drawn as trunk → decision node → arms), exit/entrance inspector, cutscene-chain highlighter, door-randomizer shuffle-pool filters, **Exit Debug** mode with two lenses — **Doors** (default: each connection's door contract and chaos fix, static + measured + fix test, `world-doors*.dom.ts`) and **Block quality** (Green/Yellow/Red + next-room-prep viewer), JSON export, and the **Door Randomizer bar** (Generate a chaos seed, draw it with each connection's workarounds and proof, ▶ Play or export it with the shared Export button; `world-seed.dom.ts`). **Map Atlas is the default view** (owner, 2026-12-07) (`host.ts`, `map-render.ts`, `render-world-tab.ts`, `webview/`).
- Graph extraction and 1:1 door-pair matching belong in `../script-model/world-graph.ts`, never here.

## Dependencies
- Libraries only: `../script-model`, `../script-vm`, `../maps`, `../door-randomizer`. `.depcruise.js` rule `world-tab-no-features`.
- The Maps tab's room opener arrives through the page (`gotoVanillaRoom`); the Scripts tab's door
  opener too (`scrOpenDoor`, looked up at click time).
- Door verdicts come from `script-model` (`doorVerdicts`, US ROM only); never key them by edge id:
  the pseudo-room graph (Dark Forest parts + `script-model/pseudo-rooms.ts`, the **Pseudo rooms** checkbox, on by default) renumbers and copies edges.
- No VS Code API in `host.ts` (ROM loader, save dialog and `deliver` — the Export button's play / IPS / ROM — are injected by `radar-open.ts`).
- A seed's graph is the randomizer's (pseudo rooms split, no Dark Forest parts), rewired: while one is shown, page requests pass `seed: true` and the host answers from `_seedRun.res.graph` (`requestGraph`).

## State owned
- `host.ts`: `_seedRun` (the last randomizer run, one ~4 MB image, reused by Play); `_cache` (cached `WorldGraph`, transition globals, per-room `RenderedWorldMap` thumbnails, per-edge `EdgeExitScript` extractions and `DoorContract`s for one ROM buffer); `_verdicts` (door-walk verdicts per graph).
- `webview/world-doors.dom.ts`: the Debug lens and the `worldDoors` summaries (set by world-tab.dom.ts before each render).
- `webview/world-seed.dom.ts`: `sd` (Vanilla / Chaos, the host's SeedView, generate / play status).
- `webview/world-tab.dom.ts`: `st` (made by `world-state.dom.ts`) (active graph, layout, `viewMode`, `railTab` Rooms/Cutscenes, `atlasLayout`, selection + `selectedChainGroup` / `returnChain`, enabled connection kinds, preset, `debugMode`, `openMenu` for the floating 4-pill filter dock, `hasFitted`, `edgeScripts`, act filter, search query, pan/zoom transform persisted via `vscode.getState`/`setState`), `atlasQueue` (viewport-culled LRU `<image>` mount cache in `world-atlas-render.dom.ts`), `world-cutscenes.dom.ts` (Start → End cutscene shortcuts and internal step timeline), and `world-chrome.dom.ts` (portal `ⓘ` popover and resizable splitters).

## Tests
- `tests/memory/world-tab.test.mts` — unit, host (no-ROM & ROM), and Playwright DOM checks for both Graph and Map Atlas modes (skips without Playwright). `WORLD_TAB_SHOT=<dir>` saves screenshots.
