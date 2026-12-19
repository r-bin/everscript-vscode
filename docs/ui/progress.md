# UI Unification Progress Tracker

> Master inventory of shared `ui-kit` primitives, Radar tabs, standalone webviews, and game map editors being ported to the shared `--ui-*` layout ([report.md](./report.md) · [ui-unification.md](../todo/ui-unification.md)).
> Status key: `✅ Done` · `🟡 In progress` · `⬜ Todo`

## 1. Shared UI Kit & Infrastructure (`src/core/webview/ui/`)

| Element / Capability | Style | Status | Folder / File | Remaining Work |
|---|---|---|---|---|
| Design tokens (`--ui-*`, Dark/Light/HC, z-index, motion) | `--ui-*` | ✅ Done | `src/core/webview/ui/tokens.css` | Add per-game `--ui-role-*` bridge tokens |
| Codicon-aligned monochrome SVG icons | `--ui-*` | ✅ Done | `src/core/webview/ui/icons.ts` | Expand set as remaining tabs migrate |
| Top Radar tab strip (`ui:tabchange`, overflow chevrons) | `--ui-*` | ✅ Done | `src/core/webview/ui/tab-strip.*` | — |
| Shared Export / Play in Emulator / IPS / ROM button | `--ui-*` | ✅ Done | `src/core/webview/ui/export-button.*` | Wire remaining ROM-exporting tabs |
| Scoped reset (`base.css`: no bare `table`/`h2`, `[hidden]`, `:focus-visible`) | `--ui-*` | 🟡 In progress | `src/core/webview/shared.css` | Extract clean `base.css`; delete legacy S0 `shared.css` rules |
| Shared components (`components.css`, `ui.ts`: header, chip, empty state, toast, confirm) | `--ui-*` | ⬜ Todo | `src/core/webview/ui/` | Build typed helpers + `readUiTokens()` canvas/SVG bridge |
| Portal popover & unified tooltip runtime | `--ui-*` | ⬜ Todo | `src/core/webview/ui/` | Replace `.evs-rich-tooltip` (×2), `dat-tip`, `mu-tip`, `rg-status-tip`, native `title=` |
| Canonical `is-*` 8-state highlights & `glossary.ts` naming | `--ui-*` | ⬜ Todo | `src/core/webview/ui/` | Retire 14 `.sel`/`.on`/`.active` classes & unify names |
| Resizable side panels (drag + keyboard splitters) | `--ui-*` | 🟡 In progress | `src/core/map-editor/shell/layout.js`, `dark-forest` | Extract shared splitter helper in `ui/` |
| Radar shell CSP + nonce + `postMessage` scope updates | S0 | ⬜ Todo | `src/games/evermore/memory/render-radar.ts` | Remove inline 261 KB CSS concat & HTML teardown on cursor move |

## 2. Evermore Radar Tabs

| Tab Label | ID | Current Style | Status | Folder | Remaining Work |
|---|---|---|---|---|---|
| **Forest** | `forest` | `--ui-*` | ✅ Done | `src/games/evermore/dark-forest/` | Credited sidebar, 0/0 grid, pan/pinch-zoom, resizable sidebars, Test Maze & OOB Solver, `ⓘ` popover |
| **Memory → WRAM** | `radar` | S0 | ⬜ Todo | `src/games/evermore/memory/` | Restructure out of `shared.css`, fix `rest` double-bind, `mkLinks`, `NaN` arg click |
| **Memory → PPU** (CGRAM/OAM/VRAM) | `radar` | S2 (`--ppu`) | ⬜ Todo | `src/games/evermore/memory/` | Replace static mock SVG/tables with real ROM/EMU data + honest empty state; fix CGRAM/OAM bugs |
| **Memory → ROM & Bus** | `rom` | S2 (`--rom`) + S0 | ⬜ Todo | `src/games/evermore/rom/` | Drop `#101010` `<th>`, add `<thead>`, sync Bus sub-bar, narrow breakpoints |
| **Maps** (`Rooms`) | `rooms` | `--ui-*` | 🟡 In progress | `src/games/evermore/rooms/` | `--rg-*` bridged to `--ui-*`, Light/Dark/HC tokens, clipped tile filters & popups fixed, `BG1`/`BG2` swap fixed, stale lock hint & duplicate `Ready only`/`works` fixed, prose walls moved to `<details>`, Undo/Redo honest disabled states, monochrome SVG tool icons |
| **Characters** (`Sprites`) | `sprites` | S0 + S2 | ⬜ Todo | `src/games/evermore/sprites/` | Pause hidden `rAF`, read-only stats, fix overlay collision & tooltip clash |
| **Scaling** | `scaling` | S0 | ⬜ Todo | `src/games/evermore/scaling/` | Fix HTML structure, percentage truncation, detached crosshair drag, move to `--ui-*` |
| **Docs** | `docs` | S0 | ⬜ Todo | `src/games/evermore/docs-tab/` | Fix percentage bug & 65k drag freeze; port to `--ui-*` or fold into tab `ⓘ` popovers |
| **RNG** | `rng` | S0 | ⬜ Todo | `src/games/evermore/docs-tab/` | Fix histogram overflow, `#101010` `<th>`, empty state; port to `--ui-*` |
| **Music** | `music` | S2 (`--mu`) | ⬜ Todo | `src/games/evermore/music/` | Theme canvas via `readUiTokens()`, stop 60 FPS `innerHTML` thrash, wrap toolbar |
| **Scripts** | `scripts` | S2 (`--scr`) | ⬜ Todo | `src/games/evermore/scripts-tab/` | Pause hidden `rAF`, fix `.scr-pal-link` & arrival shadow, collapse `900px` bug |
| **Data** | `data` | S2 | ⬜ Todo | `src/games/evermore/data-tab/` | Alias to `--ui-*`, fix `mouseleave` flicker & `.dat-swatches` overflow |
| **Routes** | `routes` | S2 | ⬜ Todo | `src/games/evermore/routes/` | Fix empty `colspan`, global arrow hijack, `950px` overflow, yellow light contrast |
| **World** | `world` | `--ui-*` | ✅ Done | `src/games/evermore/world-tab/` | Single-row header, tabbed Rooms/Cutscenes rail, bottom filter bar + upward `Kinds`, script-first inspector, Start→End cutscene shortcuts, `ⓘ` popover, Dark/Light `--ui-*` tokens |
| **Code** | `code` | S2 | ⬜ Todo | `src/games/evermore/code-tab/` | Remove `.scr-seg-btn:disabled` leak, fix light-theme `.scr-sel`, raise cold opacity floor |

## 3. Map Editors, Emulator & Standalone Panels

| Surface | Style | Status | Folder / File | Remaining Work |
|---|---|---|---|---|
| **Core Map Editor Shell** | `--ui-*` | 🟡 In progress | `src/core/map-editor/shell/` | `--rg-*` bridged to `--ui-*` (with safe fallbacks for Mana/Terra), `overflow-x:auto` clip removed, `--ui-z-*` ladder, Light/Dark/HC support, keyboard splitters, `ResizeObserver` `0×0` guard, `Shift+Scroll` & `+/-`/`0` zoom, monochrome SVG icons |
| **Secret of Mana Maps** | S1 + Core | ⬜ Todo | `src/games/mana/maps/` | Drop `shared-tabs.css` & `hrest hideargs`, align `--ui-*` tokens & plain-English labels |
| **Terranigma Maps** | S1 + Core | ⬜ Todo | `src/games/terra/maps/` | Style `.forced`, align dock tab order, wire shortcuts, `--ui-*` tokens |
| **Emulator Panel** (Core + Evermore) | S3 | ⬜ Todo | `src/core/emulator/`, `src/games/evermore/emulator/` | Drop `//@@` splicing, fix Tab 0 `VIEW` & `#screen-overlay-bar`, group 14 tabs → 5, theme OSD & ROM picker on `--ui-*` |
| **ROMs Manager** | Native | 🟡 In progress | `src/core/roms/` | Fix `table.features` horizontal overflow, `dragleave` flicker, unify panel title |
| **Replay Editor & `soe:// Check`** | Native | ✅ Done (minor polish) | `src/core/emulator/replay-editor.ts`, `src/games/evermore/resources/check-panel.ts` | Align any shared styles with `base.css` |
