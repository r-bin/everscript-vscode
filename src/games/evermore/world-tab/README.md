# world-tab — Evermore World Map & Door Graph Tab

Visualizes all 127 rooms of Secret of Evermore and every outgoing/incoming transition (`buildWorldGraph` in `../script-model`) inside the Memory Radar panel (`🌐 World`), and powers the standalone HTML output of `tools/door-graph/dump.mts`. How the graph is built and what decides each kind and pool: [world-graph.md](../../../../docs/door-randomizer/world-graph.md).

| File | What |
|---|---|
| `render-world-tab.ts` | Pure `--ui-*` `.wld-pane` HTML scaffold (single-row header with Map Atlas/Graph + Door Randomizer + Export/ⓘ, resizable 3-column body with tabbed Rooms/Cutscenes rail, center stage with top-right zoom pill and floating bottom filter pill dock, script-first right inspector) |
| `host.ts` | Host message handler (`worldInit`, `worldExport`, `worldRenderMap`, `worldEdgeScript` + its door contract and chaos fix, `worldDoors`: every edge's door verdict, `worldSeedGenerate` / `worldSeedPlay`: the door randomizer, `../door-randomizer`) with ROM-keyed `WorldGraph`, map render cache, and per-edge exit-script and contract caches |
| `map-render.ts` | On-demand room composite renderer (`renderWorldMapThumbnail`, box downscaling for large maps); pseudo rooms draw their real map in their palette set, cut to their window, and the Dark Forest parts as maze grids — [pseudo-rooms.md](../../../../docs/door-randomizer/pseudo-rooms.md) |
| `webview/world-layout.dom.ts` | Deterministic Act-zoned, Area-grouped Graph layout, presets (`Doors` includes `cutscene_door` & `one_way_drop`), audit coloring, and curved SVG edge paths |
| `webview/world-inspector.dom.ts` | Floating bottom 5-pill dock (`Doors`/`Cutscenes`/`Warps`/`Loops` + upward `Kinds` & presets popup, `Randomisable` + exclusions popup, `Requirements`, `Debug` + lens popup, `More` + `Bundle parallel` / `Pseudo rooms` / reset popup), tabbed rail (`Rooms` / `Cutscenes`), and script-first right-hand inspector |
| `webview/world-graph-render.dom.ts` | Graph SVG renderer and focus/edge-visual resolver (zones, edges, cutscene shortcuts, room cards) |
| `webview/world-cutscenes.dom.ts` | Start → End cutscene shortcut aggregation, canvas hop pills and `START`/`END` endpoint overlays, and internal timeline inspector |
| `webview/world-chrome.dom.ts` | Portal-mounted `ⓘ` popover (graph stats, Atlas/Door legend, shortcuts) and resizable side panel splitters |
| `webview/world-inspector-format.dom.ts` | Door Randomizer phase split (`Relocate w/ Dest` vs `Stays w/ Source`), 1:1 matching summary, and overview diagnostics |
| `webview/world-conditions.dom.ts` | Requirements display: Dog-only / Boy-only / condition / room-selector badges, the **Requirements** colouring chip, Map Atlas trigger markers, pills (what the exit needs at the trigger, the room selector it writes at the landing: it belongs to the arrival), the inspector's Requirements section |
| `webview/world-debug.dom.ts` | Exit Debug mode: Green/Yellow/Red exit-block quality coloring, overview problem list, and swappable next-room-prep script inspector (excluding exit animation) |
| `webview/world-doors.dom.ts` | Exit Debug **Doors** lens (default): connection colours from the door contract and its chaos fix (ok = tested after every departure / fixed, not tested / broken / kept vanilla / not walked / not a door), overview of the fixes to test and what still fails, the edge's contract panel (departure, the arrival as it runs: grouped reset / moved / chaos fix / load, a write a later one replaces left out; the chaos fix, what the room needs, the walk's outcome and the fix test, Open in Scripts) — [door-contract.md](../../../../docs/door-randomizer/door-contract.md), [door-fixes.md](../../../../docs/door-randomizer/door-fixes.md) |
| `webview/world-doors-bind.dom.ts` | Lens switch, Open in Scripts, the `worldDoors` answer, the HUD legend |
| `webview/world-seed.dom.ts` | Door Randomizer bar (Vanilla / Chaos, seed, Generate, the Export button: Play / IPS / ROM), the seed's edge colours by proof, the connection panel and the seed overview, the exclusion chips — [world-tab-seeds.md](../../../../docs/door-randomizer/world-tab-seeds.md) |
| `webview/world-state.dom.ts` | The page state `st`, selection reset, and `vscode.getState`/`setState` pan/zoom persistence (split out of world-tab.dom.ts) |
| `webview/world-fit.dom.ts` | View fitting math (box → pan/zoom, act box, chain box) |
| `webview/world-atlas-layout.dom.ts` | Optional Map Atlas layout sized by ROM header dimensions, trigger/entrance anchors, and viewport culling |
| `webview/world-atlas-solver.dom.ts` | Zero-overlap, crossing-minimizing 2D port-aware component placement solver for Map Atlas |
| `webview/world-canvas-input.dom.ts` | Canvas pan/drag, Mac trackpad pinch-to-zoom, two-finger scroll, hover trace, and resize handling |
| `webview/world-atlas-render.dom.ts` | Map Atlas SVG renderer (a pseudo room's header names its selector value, window or palette set) and bounded lazy `<image>` mount/unmount queue |
| `webview/world-atlas-branches.dom.ts` | Map Atlas branching exits: a trigger whose loads reach several places is one trunk, a decision diamond naming what decides (the variable most arms test: `ACT1_RAPTORS_FOUGHT ?`, `CAVE_ENTRANCE_ID ?`; `N ways` when the conditions do not tell the arms apart) and one labelled arm per destination (`yes` / `no`, `= 3`, `else`) |
| `webview/world-tab.dom.ts` | Pan/zoom SVG canvas, mode toggle, preset & kind filters, cutscene-chain highlighter, room & edge inspector, `Open in Maps` deep link |
| `webview/world-tab.css` | Shared-token styling for nodes, 12 connection kinds, and inspector panels |
