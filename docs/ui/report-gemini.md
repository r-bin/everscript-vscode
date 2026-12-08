# Everscript VS Code Extension — Comprehensive UI/UX Audit & Design System Blueprint

> **Scope:** Full audit of every UI surface across the extension (13 Memory Radar tabs + 6 Memory sub-views, Core Map Editor + Evermore/Mana/Terra maps, Emulator Panel + pause menu + bottom bar + side bars + floating overlays, ROMs Manager, Replay Editor, `soe:// Check`, and VS Code host chrome), plus the target shared UI kit (`src/core/webview/ui/`), progressive-disclosure & motion standards, AI-files preparation plan, and phased migration roadmap.
>
> **Companion doc:** Overlay color/stacking/menu parity across Map Editor, Emulator, `SecretOfEvermoreRecomp`, and `soestuff.lua` is tracked in [overlay-and-ui-parity.md](../todo/overlay-and-ui-parity.md).

---

## 1. Executive Summary & Codebase-Wide UI Telemetry

The extension has grown feature-by-feature into **five distinct, conflicting UI dialects** inside the same VS Code install. Newer tabs (`Code`, `Data`, `Scripts`, `ROM`, `ROMs` panel) adopt `--vscode-*` theme tokens and `var(--vscode-font-family)`, the redesigned Map Editor introduces its own hardcoded dark OKLCH token island (`.rg-theme`), older Radar tabs (`WRAM`, `Docs`, `RNG`, `Scaling`) inherit `11px` monospace and raw `#101010`/`#1a1a1a` dark hexes, and the Emulator runs an isolated dark-only console aesthetic with two different accent palettes (`#4ec9b0` vs `#007acc`).

### 1.1 Quantitative CSS & Webview Telemetry (`src/`)

Scanned across all **42 hand-written `.css` files** (excluding vendored `snes9x2005*` docs) and UI `.ts`/`.js`/`.html` files:

| Metric | Observed Count | Diagnosis |
|---|---:|---|
| Hand-written CSS files | 42 | Fragmented across `core/webview`, `core/map-editor`, `core/emulator`, `core/roms`, and 13+ game folders |
| Hardcoded hex color literals (`#...`) | **1,263** | ~4× more hardcoded hex colors than VS Code theme tokens |
| `--vscode-*` variable references | **320** | Heavily concentrated in `Code`, `Scripts`, `ROM`, `Sprites`, `Music`, `ROMs` panel; **0** in `Docs`, `RNG`, `Scaling`, `Map Editor`, and almost all of `Emulator` |
| `body.vscode-light` overrides | **1** | Only `--sx-*` syntax highlighting tokens in [shared.css](../../src/core/webview/shared.css#L284-L285); light themes break nearly everywhere else |
| `!important` declarations | **161** | Driven by cascade wars (`shell-layout.css`: 61, `shared.css`: 36, `01-menu.css`: 14, `01-screen.css`: 8) |
| `:focus` / `:focus-visible` rules | **11** | Only 11 across 42 files; **0** in WRAM, PPU, ROM, Data, Docs, RNG, Scaling, World, Routes, Code, Scripts, ROMs panel, and Map Editor shell/tabs |
| `@media (prefers-reduced-motion)` rules | **3** | Missing on `.sx-flash`, `.code-flash`, `.rte-pulse`, Emulator keyframes, and all `requestAnimationFrame` canvas loops |
| `transition` / `@keyframes` rules | 42 / 7 | Popups, drawers, tabs, and one-shot actions snap without feedback |
| Distinct `border-radius` values | 16+ | `0`, `1px`..`12px`, `50%`, `999px`, `var(--rg-radius-*)`, mixed asymmetrically on the same screens |
| Distinct `font-size` values | 20+ | HTML chrome down to `7px`/`8px`/`9px` (`var(--vscode-font-size)` used only once across all 42 CSS files) |
| Distinct `z-index` values | 20+ | Ad-hoc tiers `0`..`10000`, causing widget timelines (`90`) to render above compact drawers (`60`) |
| Inline `style=` / `.style.` mutations | **371** (99 files) | Frequent inline `display`, colors, widths, and margins mixed with stylesheet rules |

### 1.2 The Five Competing Visual Systems

| Visual System | Consumers | Base Font | Surface / Border Palette | Primary Accent | Light Theme Status |
|---|---|---|---|---|---|
| **1. Legacy Radar** | [shared.css](../../src/core/webview/shared.css), [shared-tabs.css](../../src/core/webview/shared-tabs.css) (WRAM, Docs, RNG, Scaling) | `11px` hardcoded monospace | `#0a0a0a`, `#101010`, `#141414`, `#1c1c1c` | `#388bfd` (WRAM), `#1e3a1e` green (Docs), `#556acc` indigo (Scaling) | **Broken** (dark-on-dark `th`, invisible light gray text on white) |
| **2. Map Editor (`.rg-theme`)** | [map-view.css](../../src/core/map-editor/view/map-view.css), `shell/*.css` (Evermore Maps, Mana, Terra) | System sans (`--rg-font-ui`), ignores `--vscode-font-family` | Hardcoded dark OKLCH `20%–27%` lightness | `oklch(70% 0.14 260)` blue + `#e3b341` legacy amber | **Broken** (dark island inside VS Code light outer frame) |
| **3. Scripts Grid (`.scr-pane`)** | [scripts-tab.css](../../src/games/evermore/scripts-tab/webview/scripts-tab.css) (Scripts, Data, Routes, World, Forest, Code) | `13px` `--vscode-font-family` | `--vscode-*` vars (except World/Forest dark hexes) | `--vscode-button-background`, `--vscode-focusBorder` | **Mixed** (`Code`/`Data` ok; `.scr-sel`, `World`, `Forest`, `Scripts` music broken) |
| **4. Emulator Console** | `core/emulator/webview/**`, `evermore/emulator/webview/**` | Bare `monospace` | `#000`, `#0f0f11`, `#141418`, `#1c1c22` | Split: `#4ec9b0` teal (menu/launcher) vs `#007acc` blue (bottom bar) vs `#107c41` green | **Broken** (0 VS Code theme vars except `#emu-alert`) |
| **5. Native VS Code** | [rom-panel.css](../../src/core/roms/webview/rom-panel.css), [replay-editor.ts](../../src/core/emulator/replay-editor.ts), [check-panel.ts](../../src/games/evermore/resources/check-panel.ts) | `var(--vscode-font-family)` | Full `--vscode-*` native tokens | `--vscode-button-background` / `--vscode-focusBorder` | **Works cleanly** (only minor HC/focus gaps) |

### 1.3 Master Feature Scorecard

*(Scale: **Theme** = Light/Dark VS Code integration; **UX/Clarity** = low cognitive load, clean states, helpful tooltips; **A11y** = keyboard focus, semantic controls, contrast; **Bugs** = concrete defects found in code.)*

| Feature / Surface | Visual System | Theme | UX / Clarity | A11y / Focus | Critical Bugs |
|---|---|---:|---:|---:|---|
| **Radar Shell & Tab Bar** | Legacy Radar | 🟡 | 🔴 | 🔴 | No CSP, 261 KB inline `<style>`, full HTML rebuild on cursor move, 13 tabs overflow |
| **Memory → WRAM** | Legacy Radar | 🔴 | 🔴 | 🔴 | `rest` filter double-bound (stuck off), arg click `NaN`, concatenated line links |
| **Memory → CGRAM / OAM / VRAM** | Hybrid `--ppu-*` | 🟡 | 🔴 | 🔴 | Static mock data without label, CGRAM `#673900` bug, OAM 1.5x clip & scroll hijack, VRAM dead |
| **Memory → ROM & Bus** | Hybrid `--vscode-*` | 🟡 | 🟡 | 🔴 | `#101010` `th` bleed, missing `<thead>`, Bus→File sub-bar desync |
| **Maps (Evermore + Core Shell)** | `.rg-theme` + Legacy | 🔴 | 🟡 | 🔴 | `overflow-x:auto` clips ALL popups & tooltips, `.rs-note`/`.rs-error` unstyled, stale lock hint |
| **Secret of Mana Maps** | `.rg-theme` + Core | 🔴 | 🟡 | 🔴 | Loads unused `shared-tabs.css`, `Body` carries Evermore classes, raw `c0/c2` hex jargon |
| **Terranigma Maps** | `.rg-theme` + Core | 🔴 | 🔴 | 🔴 | `.forced` chip unstyled, no `MAP_CORE` shortcuts, swapped tab order (`Object` before `Trigger`) |
| **Characters (Sprites)** | Hybrid `--vscode-*` | 🔴 | 🟡 | 🔴 | 60 FPS `rAF` runs while hidden, stage overlays collide, colliding tooltips, mutable read-only stats |
| **Scaling** | Legacy Radar | 🔴 | 🔴 | 🔴 | Broken HTML (`sc-controls` missing, premature `</div>`), `.replace(/.$/,'')` bug, detached SVG drag |
| **Docs** | Legacy Radar | 🔴 | 🔴 | 🔴 | `.replace(/.$/,'')` bug, 65k drag freeze, stale "unknown codec" & "coming soon" text |
| **RNG** | Legacy Radar | 🔴 | 🔴 | 🔴 | Unlabeled histogram overflows horizontally, `#101010` sticky `th`, empty pre-run void |
| **Music** | Hybrid `--mu-*` | 🔴 | 🟡 | 🟡 | Dark-only timeline `<canvas>`, 60 FPS `innerHTML` thrashing, non-wrapping toolbar |
| **Scripts** | `.scr-pane` | 🟡 | 🟡 | 🔴 | Dead `.scr-pal-link`, arrival circles shadowed by `scrScript`, 60 FPS hidden `rAF` loops |
| **Data** | `.scr-pane` | 🟢 | 🟡 | 🔴 | Capture `mouseleave` flickers chart tip, `cursor:pointer` on non-clickable rows, stuck `…` error |
| **Routes** | `.scr-pane` | 🟡 | 🟡 | 🔴 | Empty search row lacks `colspan="4"`, global `ArrowUp/Down` hijack, stale note |
| **World** | `.scr-pane` + Dark hex | 🔴 | 🔴 | 🔴 | Nested room links shadowed by edge row, invalid `font: 12px inherit`, 30+ controls, `Esc` leaks |
| **Dark Forest (`Forest`)** | `.scr-pane` + Dark hex | 🔴 | 🟡 | 🔴 | Typed `#dfo-seed` has no handler & `Generate` overwrites it, un-disabled Vanilla toggles |
| **Code** | `.scr-pane` (`--vscode-*`) | 🟢 | 🟢 | 🔴 | `0.315×` stacked opacity on cold bytes, comments use line-number color |
| **Emulator Panel (Core + Evermore)** | Emulator Console | 🔴 | 🔴 | 🟡 | Dead `#screen-overlay-bar` / FPS, hidden Tab 0 `VIEW`, broken DOM IDs, unconfirmed Reset/Delete |
| **ROMs Manager** | Native VS Code | 🟢 | 🟡 | 🟡 | Wide feature table overflows page, `dragleave` flicker, 3 names (`Switch ROM`/`ROMs`/`Open ROM panel`) |
| **Replay Editor & `soe:// Check`** | Native VS Code | 🟢 | 🟢 | 🟡 | Minor inline `<style>` duplication; otherwise clean baseline |

---

## 2. Cross-Cutting Systemic Problems

### 2.1 Architecture, Bundling & CSS Cascade Bleed

1. **No Content-Security-Policy (CSP) & monolithic inline bundling in Memory Radar:**
   - [render-radar.ts](../../src/games/evermore/memory/render-radar.ts#L153) emits `'<!doctype html><html><head><meta charset="utf-8"><style>' + css + '</style></head>...'` with **no `<meta http-equiv="Content-Security-Policy">`**, no script nonce, and concatenates **25 CSS files (~261 KB)** + **100+ JS files + `spc-engine.js` (~44 KB) + 10+ JSON data blobs** into a single inline `<script>`.
   - [radar-panel.ts](../../src/games/evermore/radar-panel.ts#L227) and [radar-open.ts](../../src/games/evermore/radar-open.ts#L107) replace the entire `webview.html` whenever the `.evs` cursor moves to a new scope (when unpinned), tearing down Music audio/playback, Sprites playback, and all tab DOM state. Meanwhile [radar-open.ts](../../src/games/evermore/radar-open.ts#L76) omits the extension folder from `localResourceRoots`.
2. **Global unscoped CSS bleed in [shared.css](../../src/core/webview/shared.css):**
   - `*{box-sizing:border-box;margin:0;padding:0}` (`shared.css:1`) strips spacing globally.
   - `body{font:11px/1.4 "SF Mono","Cascadia Code",monospace; padding:8px 10px 0}` (`shared.css:3`) forces 11px monospace onto WRAM, Docs, RNG, Scaling, Sprites, and any Map Editor element without an explicit sans override (such as `.rs-note`, `.rd-name`, `.rg-panel-h`), while Music, ROM, PPU, and `.scr-pane` override to `var(--vscode-font-family)` (`12px` or `13px`) — producing jarring typography shifts across tabs in the same panel.
   - Unscoped `table, th, td` (`shared.css:55-57`) applies `border: 1px solid #1a1a1a`, `background: #101010`, `position: sticky; top: 0`, and `font-size: 8px` to **every `<th>` and `<td>` across all 13 Radar tabs**. Tables that only override `border-bottom` (Music `.mu-card-table`, Sprites `.sp-script-table` / `.sp-chunks-table`, ROM `.rom-table`, RNG `.rng-tbl`, Data `.dat-grid`, PPU `.ppu-table`) inherit black `#101010` sticky headers and dark gridlines.
   - Unscoped `h2` (`shared.css:4`: `9px; uppercase; opacity: .32`) leaks globally; `.rdf` (`shared.css:139`: `9px; opacity: .35`) makes any un-reset dock button in Evermore/Mana/Terra look disabled when off.
3. **Standalone map panels load Evermore-only bloat:**
   - [editor-page.ts](../../src/core/webview/editor-page.ts#L19-L29) loads `shared-tabs.css` (Evermore Scaling/Docs/RNG CSS) into both Secret of Mana and Terranigma Maps panels, and both [mana index.html](../../src/games/mana/maps/webview/index.html#L21) and [terra index.html](../../src/games/terra/maps/webview/index.html#L20) still declare `<body class="hrest hideargs">` (Evermore WRAM filter classes).
4. **4-layer Map Editor CSS overrides (`shell-layout.css` vs `shell-canvas.css` vs `map-view.css`):**
   - [shell-layout.css](../../src/core/map-editor/shell/shell-layout.css#L41-L55) systematically strips `.rg-canvas-card` padding/borders/shadow, moves `.rg-edit-bar`, moves `.rg-zoom` twice (`bottom:10px` → `top:8px` → `top:46px`), converts `.rg-view-filters` from a static bottom bar into an absolute floating pill, and duplicates compact rules verbatim between `.rm-compact` and `@media (max-width:1050px)` using **48+ `!important` declarations**.
5. **Broken `.scr-pane` responsive breakpoint:**
   - [scripts-tab.css](../../src/games/evermore/scripts-tab/webview/scripts-tab.css#L233) defines `@media (max-width:900px){.scr-body{grid-template-columns:200px 1fr}.scr-side{grid-column:1 / -1}}`. Because `.wld-pane .scr-body`, `.rte-pane .scr-body`, `.code-pane .scr-body`, and `.dfo-pane .scr-body.dfo-body` have higher CSS specificity `(0,2,0)`/`(0,3,0)`, they **keep their 3-column tracks** while `.scr-side` still drops to row 2 — leaving an empty column and clipping inside `.tab-pane { overflow: hidden }`.
6. **Top tab strip overflow & cross-domain tab ownership:**
   - `.tabs` (`shared.css:86`) renders 13 emoji+text buttons in a single non-wrapping, non-scrolling flex row inside a `ViewColumn.Beside` panel.
   - Top-level tab switching lives inside [rooms/webview/tab-init.js](../../src/games/evermore/rooms/webview/tab-init.js#L10-L20) instead of a shared shell primitive; tabs don't receive lifecycle notifications when hidden, so Sprites, Scripts Animations, and Scripts Music keep running **60 FPS `requestAnimationFrame` loops** (and Music/Scripts Music rewrite `innerHTML` every frame) while invisible!

### 2.2 Color Scheme & Light-Theme Breakage

- **Near-zero Light Theme support:** Only `--sx-*` syntax tokens (`shared.css:284-285`) have a `body.vscode-light` block. Every other dark-assumed surface breaks in Light/High-Contrast VS Code themes:
  - **Dark text on dark hardcoded surfaces (unreadable):**
    - Sprites `.sp-stage-overlay`, `.sp-stage-hud` (`rgba(20,20,20,0.78)`), `.sp-anim-tile`, `.sp-pal-tile` (`#141414`) inherit dark `--vscode-editor-foreground`.
    - RNG `.rng-section` (`#141414`), `.rng-stat` (`#1a1a1a`), `.rng-sim-out` (`#0e0e0e`) inherit dark foreground.
    - World `.wld-atlas-card` (`#141820`) with `.wld-atlas-title { fill: var(--vscode-foreground) }`, `.wld-hud` (`rgba(20,20,24,.78)` with `--scr-dim`), and `.wld-dbg-code` (`#1a1a1d` background receiving dark `--sx-*` light-theme syntax tokens!).
    - WRAM/ROM/RNG/PPU `<th>` inheriting `#101010` from `shared.css:57` with dark theme foreground.
    - Scripts/Routes/World/Code `.scr-item.scr-sel` (`scripts-tab.css:23`): sets `--vscode-list-activeSelectionBackground` **without** `--vscode-list-activeSelectionForeground`.
  - **Light text on white/light editor backgrounds (invisible):**
    - Docs `.doc-h` (`#ccc`), `.doc-fact`/`.doc-bullets` (`#aaa`), `.doc-val` (`#ccc`).
    - Scaling `.sc-stat-val` (`#ddd`), `.sc-xinfo` (`#aaa`), `.sc-banner` (`#ffd700`), `.sc-slider-num` (`#bfbfbf`).
    - Music timeline `<canvas>` (`#fff`, `#fde68a`, `rgba(204,204,204,0.55)`) over light `.mu-card`.
    - WRAM `.scope-only` (`#ff9f9f80`), `.rw-r a` (`#9fcfff`), white hover/cursor outlines (`#fff`), World/PPU white selection strokes (`#fff`), Scripts Music playhead (`rgba(255,255,255,0.8)`), Routes `.rte-k-loot` (`#ffd84f`).
  - **Split-brain light/dark frame:** Map Editor `.rg-theme` paints a dark OKLCH dock/canvas inside a white VS Code light outer shell (`body` + `.rd-head` + unstyled `.rs-note` text + `.ed-notsaved` yellow warning).
- **Competing accent colors across tabs:** `#388bfd` (WRAM), `#4d9fff` (Sprites), `oklch(70% 0.14 260)` (Map Editor), `#e3b341` amber (legacy Map widgets), `#1e3a1e`/`#88cc88` green (Docs), `#556acc` indigo (Scaling), `#7ab8ff` (RNG), `#4ec9b0` teal (Emulator menu), `#007acc` blue (Emulator bottom bar), `#107c41` green (Emulator vanilla ROM CTA), Tailwind palette (Emulator Loot).
- **Cross-game & cross-runtime overlay color drift:** Secret of Mana uses cyan `#50c8ff` for step events and gold `#ffd84a` for exits instead of `--rg-trigger-step` (pink), Terranigma hardcodes `#ffc83c` and `#5ad1ff` instead of `--rg-trigger-b` and `--rg-object`, and Emulator/Recomp/Lua diverge from Map Editor (tracked in [overlay-and-ui-parity.md](../todo/overlay-and-ui-parity.md)).

### 2.3 Naming, Terminology & Iconography

- **VS Code command & panel naming (`package.json` & hosts):**
  - `everscript.openMemoryRadar` ([package.json](../../package.json#L291-L294)) omits `"category": "Everscript"` and hardcodes `"Everscript: Open Memory Radar"` in its title (so context menus show the prefix redundantly), while `everscript.openSettings` (`:282-285`) has **both** `"category": "Everscript"` and `"Open Everscript Settings"` → **`Everscript: Open Everscript Settings`** in the Command Palette!
  - Ellipsis (`…`) omitted on dialog-opening commands `Export Room Maps as PNG` and `Import Recording Bundle`.
  - Panel title mismatches: `Open Emulator Panel` → `Everscript Emulator`; `Open Memory Radar` → `Radar: <scope>` (vs `Memory Radar — Evermore · us` after `retitle()` in `game-views.ts`); `Switch ROM` → `ROMs` (`Open ROM panel` in notifications); `Check soe:// Resources` → `soe:// Check` (`<h2>soe:// check</h2>`); `Secret of Mana — Maps` & `Terranigma — Maps` use em-dash format while Evermore does not.
  - Notification prefixes split 3 ways: `'Everscript: ...'`, `'Everscript Emulator: ...'`, and unprefixed (`radar-open.ts`, `extension.ts`, `panel-messages.ts`).
- **Tab / Feature / Sub-view Vocabulary Collisions:**
  - `data-tab="radar"` is labeled `⚡ Memory`; `data-tab="rooms"` is labeled `🗺 Maps` (yet rail says `Vanilla rooms`/`Custom rooms`, placeholder `Select a room`, footer `+ New Map`); `data-tab="sprites"` is labeled `👾 Characters` (while [rom-panel.js](../../src/core/roms/webview/rom-panel.js#L8) calls it `Sprites`); `data-tab="forest"` is labeled `🌲 Forest` (header `Dark Forest`).
  - `📜 Scripts` has sub-views named **`Maps`** and **`Music`**, colliding with top-level **`🗺 Maps`** and **`🎵 Music`** tabs!
  - World uses **`Doors`** for 3 distinct controls (preset button, category filter, debug lens) and **`Vanilla`** for both Seed mode and Door status.
  - Evermore Maps swaps `BG1`/`BG2` definitions between [rom-overlay.js](../../src/games/evermore/rooms/webview/rom-overlay.js#L83-L84) (`L2 terrain (BG1)` / `L1 canopy (BG2)`) and [map-editor-info.js](../../src/games/evermore/rooms/webview/map-editor-info.js#L149-L150) (`Front (BG1)` / `Ground (BG2)`), while Mana calls them `BG1`/`BG2` in the bottom bar and `Layer A`/`Layer B` in the dock.
  - Dock tab order differs across games: Evermore & Mana put `Trigger` before `Object`; Terranigma puts top-level `Collision`, then `Object`, then `Trigger`.
  - Emulator screen chips vs pause menu labels drift (`OBJECTS OFF` vs `Entities & Objects`; `Zoom / Scale` in Tab 0 vs `Viewport Zoom / Scale` in Tab 1; `ALCHEMY` vs `ALCHEMY & PROJECTILES`; `fit` vs `Fit`).
- **Four casing conventions mixed on single screens:** `ALL CAPS` (`FAVOURITES`, `ON`/`OFF`, `OBJECTS`), `Title Case` (`Extended Map Background`, `Open in Maps`), `Sentence case` (`Start button opens menu`, `Hide unused args`), and `all lowercase` (`start recording`, `flush now`, `open ↗`, `with C`, `temp`, `rest`, `simulate`), plus British `FAVOURITES` vs American `Color`/`Visualizer`.
- **Four incompatible icon styles:** Color emojis (`⚡🗺👾⚔️🎲🎵📜🗂🧭🌐🌲🧩` in Radar tabs, `🐕👦🔒🦉⚗💬🪙`), monochrome Unicode geometric glyphs (`▶■☷♦⚔✦×←→↗↙↶↷↖✎⌫⤵`), ASCII brackets (`[B]`, `[X]`, `[Run]`), and VS Code Codicons (`$(circuit-board)` in status bar only — 0 codicons in any webview or CodeLens `◉ Memory Radar`).

### 2.4 Input Elements, Highlighting & Keyboard Accessibility

- **Keyboard focus is effectively missing:** Only 11 `:focus`/`:focus-visible` rules exist across 42 CSS files. Tabbing through Radar tabs, Memory sub-tabs, WRAM filters, Map Editor tools/dock tabs, World/Routes/Scripts/Code rails, Scaling toggles, or ROMs buttons shows either no indicator or an unstyled browser ring.
- **Non-semantic clickable markup:** Rail items (`<li class="rn-map">`, `<div class="scr-item">`), collapsible panel headers (`<div class="rg-panel-h">`), tile swatches (`<i class="rs-mt-cell">`), table rows, and World/Routes/Scaling links (`<span class="wld-link">`, `<a class="code-link">` without `href`) cannot be focused or activated by keyboard and lack `role` / `aria-expanded` / `aria-pressed` / `aria-selected`.
- **Four competing "active / selected" visual treatments:**
  1. `.rg-armed` (2px `--rg-accent` outline + soft fill + accent text)
  2. `.rdf.on` in `shared.css` (merely `opacity: 1` with unchanged `#444` border and `#aaa` text — nearly indistinguishable from off!)
  3. `#e3b341` yellow / `orange` borders in legacy Map widgets & SVG selection
  4. `var(--vscode-button-background)` solid fill (`.scr-chip.scr-on`, `.mu-filter-btn.mu-active`) or bottom underline (`.tab-active`, `.mana-pal` vs unstyled `.forced` in Terranigma).
- **Missing hover & disabled feedback:** Missing `:hover` on `.fb` (WRAM), `.ppu-seg-btn`, `.rom-seg-btn`/`.rom-btn`, `.scr-btn`/`.scr-seg-btn`/`.scr-chip`, `.doc-btn`, `.sc-toggle-btn`, `.mu-btn`, `.sp-facing-btn`/`.sp-scale-btn`/`.sp-side-tab`; missing `:disabled` styling on `#dfo-play`, `#wld-generate`, `#wld-play` (while [code-tab.css](../../src/games/evermore/code-tab/webview/code-tab.css#L24) leaks an unscoped `.scr-seg-btn:disabled` globally).
- **Inverted & misleading controls:** WRAM pills mix "show when on" (`temp`, `session`) with "hide when on" (`boring`, `hide unused args`); Sprites `Stats` renders read-only ROM attributes as editable `<select>` dropdowns and checkbox popovers that mutate display state without saving anything.

### 2.5 Complexity Barrier, Inline Text Walls & Fragmented Popups

- **High initial cognitive load:**
  - **World tab** stacks 3–4 permanent header bars with **30+ controls** and surfaces internal pipeline terms (`shufflePool`, `splitClean`, `unknownPreOps`, `segmentMergedScript`, `IN_ANIM`, `prep=Nop`, `npm run door:test-fixes`) inline in the inspector.
  - **Emulator** squeezes **14 tabs** into a 520px scrollable pause bar, exposes `Section 3 Map Objects`, `Beh $XXXX (Ptr $XXXXXX)`, `WRAM $7E3564 · stride 0x76`, `INV`/`PHASE`/`INACT` without tooltips, shows `[L]`/`[R]`/`[B]`/`[A]` prompts without showing the actual keyboard bindings (`A`/`S`/`C`/`V`), and packs 5 buttons + search + 16-color legend into the CDL header.
  - **Map Editor** packs 20 buttons across 5 pills into the Tile tab and 23 mixed view-toggles + destructive actions (`Copy map`, `export png`) into `More ▾`.
  - **Mana, Terranigma, Scaling, Routes, Dark Forest** embed multi-sentence technical paragraphs, methodology disclaimers, and repo file paths (`docs/scripts/dark-forest.md §6`, `tools/routes/fight-in-game.mts`) directly inline in every view using unstyled `.rs-note` / `.sc-note` / `.rte-fmethod`.
- **Three fragmented tooltip / popup systems:**
  1. Native `title="..."` attributes carrying 200–400 char essays (invisible on touch/keyboard, slow delay, broken dynamically on `<canvas>` `mousemove` in ROM Bus view).
  2. Custom rich hover cards (`music-hover.js`, `scripts-anim.js`, `sprites-script.js`) — in Sprites & Scripts Animations, elements carry **both** `title=""` and custom `.evs-rich-tooltip`, causing native browser tooltips to paint over the custom card!
  3. CSS `[data-tip]::after` pseudo-elements in `shell-canvas.css` — clipped vertically by `overflow-x: auto` on `.rg-edit-bar` (`shell-layout.css:137-139`) and invisible on `:focus-visible`.
- **Weak empty, loading, error & confirmation states:** No-ROM states in Scaling, Sprites, and Music leave broken/empty chrome visible; Sprites swallows `spriteAnimationData.error`; Data palette sample errors stick on `…`; Emulator one-click destructive actions (`Reset`, `Soft Reset`, `[Delete Character]`) have **zero confirmation** while Launcher `Clear` and Replays `delete` each invent separate confirmation patterns.

### 2.6 Motion, Feedback & Polish

- **Zero motion grammar:** Popups, drawers, tabs, and collapsibles snap abruptly (`display: none` blocks `.rg-overlay-backdrop` opacity transitions in `shell-layout.css:185-204`).
- **Silent actions & audio/motion bugs:** Emulator one-shot cheats/triggers give zero visual confirmation; `menu-sound.js` plays menu SFX even when `emuMuted` is active; `.rte-pulse` and Emulator `@keyframes` ignore `prefers-reduced-motion`; 3 tabs run hidden 60 FPS `rAF` loops.

---

## 3. Feature-by-Feature Audit & Concrete Bug Catalog

### 3.1 Radar Shell (`render-radar.ts`, `radar-panel.ts`, `radar-open.ts`, `shared.css`)
- **Visual/UX:** 13 emoji-prefixed tabs in `.tabs` (`shared.css:86`) with no wrap/scroll; only the last 3 tabs have `title` tooltips ([render-radar.ts](../../src/games/evermore/memory/render-radar.ts#L156-L168)); `.tab` inactive opacity `.4` (`shared.css:87`); no ARIA tablist/tabpanel roles; `body` 10px side padding indents flush full-height rails/splitters.
- **Concrete Bugs:**
  1. Missing `<meta http-equiv="Content-Security-Policy">` & nonce ([render-radar.ts](../../src/games/evermore/memory/render-radar.ts#L153)).
  2. Full webview HTML tear-down on every `.evs` cursor scope change ([radar-panel.ts](../../src/games/evermore/radar-panel.ts#L227), [radar-open.ts](../../src/games/evermore/radar-open.ts#L107)).
  3. Unscoped `body`, `h2`, `table`/`th`/`td`, `.rdf` rules in [shared.css](../../src/core/webview/shared.css#L1-L57) bleeding into downstream tabs.
  4. Tab switching owned by [rooms/webview/tab-init.js](../../src/games/evermore/rooms/webview/tab-init.js#L10-L20) with no tab-hide event for background `rAF` loops.

### 3.2 Memory Tab: WRAM, PPU (CGRAM/OAM/VRAM) & ROM/Bus
- **WRAM ([render-memory-tab.ts](../../src/games/evermore/memory/render-memory-tab.ts), [shared.js](../../src/games/evermore/memory/webview/shared.js), [wram-view.dom.ts](../../src/games/evermore/memory/webview/wram-view.dom.ts)):**
  - *Visual/UX:* `.mem-subbar` lacks `flex-wrap`; 14 tiny `10px` filter pills (`opacity: .3` off, no hover); `7px` row labels at `opacity: .2`; no legend explaining cell borders vs 2px CDL underlines; no "0 matches" table message.
  - *Bugs:* **(1)** `rest` button double-bound in [shared.js](../../src/games/evermore/memory/webview/shared.js#L7-L50) (`BTN_LC` + `.fb.frest` listener) — clicking toggles twice and leaves `rest` stuck off. **(2)** `mkLinks` ([render-memory-tab.ts](../../src/games/evermore/memory/render-memory-tab.ts#L149-L151)) joins `<a>` line links with `''` (`:12:45:99`). **(3)** Arg grid cells lack `data-addr`, causing `parseInt(undefined) === NaN` on click/hover (`shared.js:208-228`). **(4)** CDL `::after` 2px bottom bar collides with `group` `borderBottom` (`shared.css:102` vs `shared.js:103`).
- **PPU: CGRAM, OAM, VRAM ([render-ppu-tabs.ts](../../src/games/evermore/memory/render-ppu-tabs.ts), [ppu-views.css](../../src/games/evermore/memory/webview/ppu-views.css)):**
  - *Visual/UX:* CGRAM min-width `652px` + double vertical scrollbars; `#fff` selection outlines invisible in light theme; search bar disappears from `.mem-subbar` on PPU views (`wram-view.dom.ts:49-51`).
  - *Bugs:* **(1)** All 3 views render hardcoded static mock/SVG data with no disclaimer or live emulator link (`render-ppu-tabs.ts:56-144,291-303`). **(2)** Initial CGRAM inspector swatch sets `background-color: #673900` (raw hex word + `00`) while text claims `#CED399` and `R:25 G:25 B:12`, and `#cgram-insp-tag` never updates (`wram-view.dom.ts:178-190`). **(3)** OAM `Active (On-Screen)` button starts active (`.ppu-on`) while all 117 offscreen rows render visible. **(4)** OAM `1.5x` zoom (`scale(1.5)` = 384px) clips inside `minmax(280px, 340px); overflow: hidden` (`ppu-views.css:259,299`), and `mouseenter` hijacks scroll via `scrollIntoView` (`wram-view.dom.ts:219-233`). **(5)** VRAM `#vram-pal-select` has no listener and clicking tiles never updates `"Selected Tile Properties"`.
- **ROM & Bus ([render-rom-tab.ts](../../src/games/evermore/rom/render-rom-tab.ts), [rom-tab.css](../../src/games/evermore/rom/webview/rom-tab.css), `rom/webview/*.js`):**
  - *Visual/UX:* `.rom-top` lacks `flex-wrap`; Bus `460px` & Compare `minmax(260,330) 1fr 420px` layouts lack narrow breakpoints; dynamic `canvas.title` fails to update smoothly during `mousemove`; `"Show"` tiny gaps is one-way.
  - *Bugs:* **(1)** `.rom-table` omits `<thead>`/`<tbody>` and inherits `#101010` sticky `th` from `shared.css:57` (black headers in light theme). **(2)** Clicking `"Show in File view"` in Bus mode switches `.rom-pane` to File view without updating the Memory sub-bar pill (`Bus` stays active) or `#rom-search` placeholder (`rom-init.js:70`). **(3)** Hardcoded `"The four ROM windows"` heading regardless of layout.

### 3.3 Maps / Rooms Ecosystem (Core Shell + Evermore + Mana + Terra)
- **Visual/UX:** 10-file CSS cascade with `shell-layout.css` undoing `shell-canvas.css` and `map-view.css`; dark OKLCH `--rg-*` theme clashes with VS Code Light shell; 3-level nested tabs + 20 filter buttons in Evermore Tile tab; 23 mixed toggles + actions in `More ▾`; 6 overlapping floating layers on canvas; cryptic glyphs (`⤵`, `❖`, `F1`, `c0 floor 3`, `$80:D0F9`); inline `.rs-note` prose walls; no keyboard shortcuts in Evermore (tool keys) or Terranigma; cross-game differences in dock tab order (`Object` before `Trigger` in Terra), Collision placement (outside segment pill in Terra), BG1/BG2 naming, and editing model (`rg-editing` set on read-only Terra!).
- **Concrete Bugs:**
  1. `overflow-x: auto` on `.rg-edit-bar` and `.rg-view-filters` ([shell-layout.css](../../src/core/map-editor/shell/shell-layout.css#L137-L150)) vertically clips ALL tool-bar `[data-tip]` tooltips and ALL bottom filter dropdown popups.
  2. `.rs-note` and `.rs-error` have **no base CSS rules** anywhere — notes inherit 11px monospace and errors render as plain unstyled text.
  3. Open filter popups and `⋯` menu never close on `Escape` or clicks in the rail/dock/tab-bar (`map-editor-input.js:209`).
  4. Compact mode mismatch (`layout.js` measures `.rm-panels < 1050` vs `shell-layout.css:261` `@media (max-width:1050px)`) + hardcoded `top: 36px !important` + `z-index: 90` widget timeline floating above `z-index: 60` compact drawers.
  5. Stale lock hint (`map-editor-input.js:234`: tells users to unlock *"in the bar below the map"* instead of the top-right header).
  6. Terranigma emits `.forced` on locked filter chips ([editor.dom.ts](../../src/games/terra/maps/webview/editor.dom.ts#L67)) without CSS styling, making unclickable chips look clickable.
  7. `.rg-overlay-backdrop` CSS opacity transition never fires because `display: none` toggles synchronously (`shell-layout.css:185-204`).

### 3.4 Characters / Sprites Tab ([sprites-tab.ts](../../src/games/evermore/sprites/sprites-tab.ts), `sprites/webview/*`)
- **Visual/UX:** Inherits `11px` monospace from `shared.css:3`; `.sp-stage-overlay` (150px) + `.sp-stage-hud` collide on narrow canvases (`<360px`) and hardcode dark `rgba(20,20,20,0.78)` + `#141414` tiles (broken in light theme); 11 overlay controls crammed onto canvas; `#sp-frame-info` truncates status without a `title`; No-ROM state leaves 75% dead placeholder UI; `localStorage` splitter widths conflict with CSS `min-width`/`max-width`; dead CSS rules (`.sp-anim-toolbar`, `.sp-candidate-palettes-*`, `.sp-stage-wrap`, `.sp-details-grid`) and hidden `#sp-anim-sel` DOM hack.
- **Concrete Bugs:**
  1. `animationLoop` (`03-playback.js:66-103`) starts playing at 60 FPS on page load and **never pauses when switching to other tabs**.
  2. Read-only `Stats` (`06-stats.js:52-126`) render `Behaviour`, `Attack Proc`, `Charge Limit`, and `Flags` as editable `<select>`s and checkbox popovers that mutate displayed bits without persisting.
  3. `.sp-sprite-link` / `.sp-pal-link` carry **both** native `title` and custom `#sp-rich-tooltip` (`sprites-script.js:54,64`), causing overlapping tooltips; `data-paletteIndex` is read (`:283`) but never set (`:64`); double click-handlers fire on `[data-vfs]`.
  4. `spriteAnimationData.error` (`radar-host.ts:23,29`) is swallowed silently (`05-messages.js:34-83`).
  5. Unscoped `shared.css:56-57` bleeds `#1a1a1a` borders into `.sp-script-table` and `8px` headers into `.sp-chunks-table th`.

### 3.5 Scaling, Docs & RNG Tabs (`scaling/`, `docs-tab/`, `shared-tabs.css`)
- **Scaling ([render-radar.ts](../../src/games/evermore/memory/render-radar.ts#L128-L150), `scaling/webview/*`):**
  - *Visual/UX:* Zero `--vscode-*` vars (unreadable `#ddd`/`#aaa`/`#ffd700` in light theme); zero tooltips; fixed `400×200` SVGs; broken controls left visible when no ROM; dead CSS rules (`.sc-num`, `.sc-fill*`, `.sc-marker`).
  - *Bugs:* **(1)** Missing `<div class="sc-controls">` wrapper + premature `</div>` closing `.sc-wrap` at line 144 + stray unmatched `</div>` at line 150, clipping charts/stats outside scroll container. **(2)** Duplicate `.sc-note` where bottom copy stays stuck on Physical text in Alchemy mode (`helpers.js:66`). **(3)** `.replace(/.$/,'')` (unescaped dot) in `damage-math.js:8` truncates every non-0/non-100 percentage! **(4)** Crosshair `mousedown` calls `redraw()`, detaching `svgEl` from DOM so `mousemove` reads `0×0` bounds and locks `crosshairLv = 1` (`chart.js:57-74`). **(5)** `#sc-tgt-lv` dropdown is rendered & listened to, but `redraw.js` never reads its value; dead unreachable Alchemy code remains (`redraw.js:184-247`).
- **Docs ([render-docs-tab.ts](../../src/games/evermore/docs-tab/render-docs-tab.ts), [docs-tab.js](../../src/games/evermore/docs-tab/docs-tab.js)):**
  - *Visual/UX:* `10px–11px` monospace for prose; zero `--vscode-*` vars (invisible in light theme); stale claims ("unknown codec", "Radar Plugin", "coming soon" stubs); `0..65535` `rng16` on a `160px` range slider with no numeric box; wide Hit% tables overflow.
  - *Bugs:* **(1)** Same `.replace(/.$/,'')` percentage-truncation regex bug (`docs-tab.js:17`). **(2)** Synchronous 65,536-iteration loop on every slider `input` event (`docs-tab.js:22,59`). **(3)** Cross-feature global dependency on `escH` from `rooms/webview/utils.js`.
- **RNG ([render-docs-tab.ts](../../src/games/evermore/docs-tab/render-docs-tab.ts#L163-L235), [rng-tab.js](../../src/games/evermore/docs-tab/rng-tab.js)):**
  - *Visual/UX:* Zero `--vscode-*` vars (dark `#141414`/`#0e0e0e` cards with dark light-theme foreground); `#101010` sticky `th` bleed; unlabeled 40px histogram reserves blank space pre-run.
  - *Bugs:* `.rng-hist` lacks `overflow-x: auto` and overflows `.rng-section` on >150-value distributions; unused `.rng-st-dead`; 10,000-trial `simProphetProfile('metaonly')` freezes UI thread.

### 3.6 Music Tab ([render-music-tab.ts](../../src/games/evermore/music/render-music-tab.ts), `music/webview/*`)
- **Visual/UX:** `.mu-top` lacks `flex-wrap` (crushes `.mu-status` on narrow panes); `.mu-inspect-view` (`minmax(200,1.1fr) minmax(190,1fr)`) lacks narrow collapse; `.mu-voices` uses `overflow: hidden` (clips bottom voices); timeline `<canvas>` and hover cards hardcode dark `#fff`/`#fde68a` text and `rgba(16,16,18,0.45)` veil (broken in light theme); `.mu-btn` has no `:hover`; Timeline/Inspector button displays *current* state + mismatched emoji `🗂` vs `☷`; clickable piano keys fail silently when no instrument is selected; M/S buttons mute timeline visually without muting audio; No-ROM / Emulator-closed shows blank canvas with tiny status text.
- **Concrete Bugs:**
  1. 60 FPS `muFrame` loop (`music-init.js:177-205`) rewrites `innerHTML` on status and `#mu-markers` and updates hidden `.mu-voices` every frame.
  2. `.mu-card-table td` inherits `#1a1a1a` borders from `shared.css:56`.
  3. Timeline hover cards are strictly mouse-driven (inaccessible via keyboard); `music-audio.js:66` uses deprecated `createScriptProcessor`.

### 3.7 Scripts, Data, Routes, World, Dark Forest & Code Tabs
- **Scripts ([render-scripts-tab.ts](../../src/games/evermore/scripts-tab/render-scripts-tab.ts), `scripts-tab/webview/*`):**
  - *Visual/UX:* Sub-views named `Maps` and `Music` collide with top-level tabs; dense 5-checkbox + 4-flag + 4-row chip layout; dark hardcoded voice/playhead colors in `scripts-music.js`.
  - *Bugs:* **(1)** `.scr-pal-link` click handler is missing despite `"Click: open VFS"` tooltip (`scripts-anim.js:45,316`), and native `title` collides with `.evs-rich-tooltip`. **(2)** Arrival circles on Room Map set both `data-scr-script` and `data-scr-arrive`, but `scrScript` runs first and shadows `scrArrive` (`scripts-init.js:99-105`). **(3)** `scripts-anim.js` and `scripts-music.js` keep running 60 FPS `rAF` loops while Scripts tab is hidden; `scripts-init.js:140` fragile `document.querySelector('.scr-pane')`.
- **Data ([render-data-tab.ts](../../src/games/evermore/data-tab/render-data-tab.ts), `data-tab/webview/*`):**
  - *Visual/UX:* `.dat-swatches` hardcoded `repeat(8, 56px)` overflows `.scr-mid`; `.scr-seg-btn` lacks `:hover`; `#dat-search` filters rail only, not rows inside the active table.
  - *Bugs:* **(1)** Capture-phase `mouseleave` (`data-tab.dom.ts:193`) fires on child SVG primitives, flickering `.dat-tip`. **(2)** `.dat-grid tr[data-dat-row]` shows `cursor: pointer` on non-clickable Tables rows. **(3)** Palette sample `{ error }` renders `…` indefinitely (`:166`). **(4)** Prepended icon `<td>` shifts `nth-child(2)` tabular-nums; `SERIES_COLOURS` only has 2 colors.
- **Routes ([render-routes-tab.ts](../../src/games/evermore/routes/render-routes-tab.ts), `routes/webview/*`):**
  - *Visual/UX:* `950px` min-width clips inside `.tab-pane` even above the 900px breakpoint; 10-col `white-space: nowrap` `.rte-ftable` overflows fight panel; 5-item `ASSUMED` methodology + repo path baked inline; stale `"Not built..."` route note; `.rte-pulse` ignores `prefers-reduced-motion`; `.rte-k-loot` yellow unreadable on light theme.
  - *Bugs:* **(1)** `"No step matches."` row omits `colspan="4"` inside `table-layout: fixed`, squeezing text into the 24px first column (`routes-tab.dom.ts:120`). **(2)** Global `ArrowUp`/`ArrowDown` `preventDefault()` hijacks normal list scrolling (`:268-272`).
- **World ([render-world-tab.ts](../../src/games/evermore/world-tab/render-world-tab.ts), `world-tab/webview/*`):**
  - *Visual/UX:* 30+ controls across 3–4 stacked bars; ~30 hardcoded dark GitHub/Tailwind hexes; heavy internal jargon (`shufflePool`, `splitClean`, `unknownPreOps`, `segmentMergedScript`); duplicate `"Doors"`/"`Vanilla`" naming; 6-col door summary cramped in 270–340px inspector; `.wld-hud` unbounded width & Mac-only `⌘+Scroll` label vs initial `"Scroll to zoom"`; dimmed elements drop to `opacity: .14`.
  - *Bugs:* **(1)** `<span class="wld-link" data-wld-room>` inside `<div class="wld-erow" data-wld-edge>` is shadowed because `data-wld-edge` is checked first (`world-tab.dom.ts:303-321`) — clicking room links in edge rows fails! **(2)** Invalid CSS `font: 12px inherit` on `.wld-sel` (`world-tab.css:8`). **(3)** Light-theme failures on `.wld-atlas-card` (`#141820`), `.wld-dbg-code` (`#1a1a1d` + dark `--sx-*`), `.wld-hud`, `#fff` strokes, and `.scr-item.scr-sel`. **(4)** `Escape` listener fires even when World tab is hidden (`world-tab.dom.ts:333`). **(5)** Broken `900px` responsive collapse.
- **Dark Forest ([render-dark-forest-tab.ts](../../src/games/evermore/dark-forest/render-dark-forest-tab.ts), `dark-forest/webview/*`):**
  - *Visual/UX:* Hardcoded `#000`/white/orange colors; 2 long prose paragraphs citing `docs/scripts/dark-forest.md §6` and raw `temp[1]`/`temp[5]` WRAM text in `#dfo-side`; broken `900px` collapse.
  - *Bugs:* **(1)** Typing a custom `#dfo-seed` has no `change`/`Enter` handler, and `Generate` immediately overwrites it (`dark-forest-tab.dom.ts:207-231`). **(2)** `#dfo-loops` and `#dfo-owls` remain enabled in Vanilla mode even when ignored.
- **Code ([render-code-tab.ts](../../src/games/evermore/code-tab/render-code-tab.ts), `code-tab/webview/*`):**
  - *Visual/UX:* Cleanest VS Code token & layout discipline, but comments use `--vscode-editorLineNumber-foreground` (gray), cold bytes stack `.7 × .45 = 0.315×` opacity, `Enter: deep search` is hidden in placeholder, `.code-flash` lacks reduced-motion, and `900px` collapse is broken by `.code-pane .scr-body` specificity.
  - *Bugs:* Unscoped `.scr-seg-btn:disabled` (`code-tab.css:24`) leaks globally; `.scr-item.scr-sel` missing foreground color in light theme.

### 3.8 Emulator Panel (`src/core/emulator/` & `src/games/evermore/emulator/`)
- **Visual/UX:** Hardcoded dark console theme (0 `--vscode-*` vars except `#emu-alert`); violates `AI_ARCHITECTURE_GUIDE.md §3.5` via `//@@` string splicing; split teal (`#4ec9b0`) vs blue (`#007acc`) vs green (`#107c41`) vs Tailwind (`menu-tabs.css`) vs salmon (`#ce9178`) accents; 14 tabs overflowing 520px `#menu-card`; SNES `[B]/[A]/[L]/[R]` labels without keyboard key hints; 11 ungrouped rows in `OVERLAYS`; raw `Section 3` / `Beh $XXXX` / `WRAM $7E3564` / `INV`/`PHASE`/`INACT` jargon; inconsistent `[B]`/`[X]`/`[Run]`/lowercase button labels; bottom-bar vs side-bar silent feature hiding; `menu-sound.js` ignores `emuMuted`; no `prefers-reduced-motion`.
- **Concrete Bugs:**
  1. `#screen-overlay-bar` is permanently `display: none !important` (`01-screen.css:191-199`), making `#screen-fps` unreachable and turning 15 buttons/scripts + `menu-tabs.html:84` tooltip into dead UI.
  2. Tab 0 (`VIEW`) body & footer are permanently hidden by `.lens-tab-active` (`01-menu.css:37-40`).
  3. Broken DOM IDs silently drop behavior/feedback: `screen-wrapper` vs `screen-wrap` (`03-last-gamepad-buttons.js:129`), missing `menu-row-8-1` (`cdl.js:98`), dead `#mon-boy-*` (`02-update-alchemy-tab.js:298-323`), and dead `#ss-pause-state`/`#ss-last-hit`/`#ss-api-status` (dropping Delete Character & Trigger Script confirmations).
  4. `Reset`, `Soft Reset`, and `[Delete Character (Everscript)]` execute immediately with **zero confirmation**.
  5. Loot script slot-full crash-guard fails silently (`03-toggle-loot-state.js:74-77`); `CONTROLS` `.menu-preset-btn` buttons are unreachable by keyboard/gamepad menu nav.

### 3.9 ROMs Manager, Replay Editor, `soe:// Check` & VS Code Chrome
- **ROMs Manager ([panel.ts](../../src/core/roms/panel.ts), [rom-panel.js](../../src/core/roms/webview/rom-panel.js), [rom-panel.css](../../src/core/roms/webview/rom-panel.css)):**
  - *Visual/UX:* Native `--vscode-*` theming (best baseline), but missing `:focus-visible`, row hover/click-to-select, legend for `✓`/`◐`/`—`, and tooltips for `$01`/`★`/`base`; repeats 9-row capability matrix under every game; calls Sprites `"Sprites"` vs Radar `"Characters"`; 3 command/title names (`Switch ROM` / `ROMs` / `Open ROM panel`).
  - *Bugs:* Wide `table.features` overflows page horizontally; `dragleave` on child nodes flickers `.over` drop border; OS drag-drop pops up file dialog without Shift-drag hint; missing `title` on unknown-game remove `✕`; `host.ts:80` opens `docs` without existence check.
- **VS Code Chrome ([package.json](../../package.json), [radar-panel.ts](../../src/games/evermore/radar-panel.ts), [export-maps.ts](../../src/games/evermore/rooms/export-maps.ts)):**
  - `openMemoryRadar` missing `category`; `openSettings` double prefix (`Everscript: Open Everscript Settings`); `CodeLens` uses `◉` instead of `$(...)` codicon; `export-maps.ts` QuickPick shows raw `layer2`/`layer1` identifiers; ~35 notifications split between prefixed and unprefixed.

---

## 4. Target Architecture: Shared UI Kit (`src/core/webview/ui/`)

Per `AI_ARCHITECTURE_GUIDE.md` §3.2 (`platform ← core ← game library ← game feature`) and §3.6 (*shared styles from `src/core/webview/`*), consolidate all visual tokens, resets, primitives, icons, and naming constants under a clean, game-neutral core module: `src/core/webview/ui/`.

```text
src/core/webview/ui/           (proposed shared UI kit; zero game imports)
  tokens.css                   --vscode-* semantic tokens + Dark/Light/HC + .rg-theme bridge
  reset.css                    scoped reset, [hidden], :focus-visible, scrollbars, min-width: 0
  components.css               .ui-* tabs, pills, buttons, inputs, tables, shell, badges, popovers
  primitives.ts                mountTabStrip, mountPopover (portal), mountTooltip, showToast, confirmAction
  icons.ts                     crisp monochrome SVG icons matching VS Code Codicons (14×14 / 16×16)
  naming.ts                    canonical vocabulary, tab labels, casing & notification helpers
```

### 4.1 Token & Theme Strategy (`tokens.css`)

Derive all surface, border, text, control, and accent tokens from VS Code theme CSS variables so **Dark, Light, and High-Contrast themes work automatically with zero theme-specific hacks**, while keeping a calibrated surface ladder for graphic/map canvases:

| Token | Value / Fallback | Purpose |
|---|---|---|
| `--ui-bg` | `var(--vscode-editor-background)` | Webview base canvas |
| `--ui-bg-subtle` | `var(--vscode-sideBar-background, color-mix(in oklch, var(--ui-bg) 96%, var(--ui-fg)))` | Rails, docks, cards |
| `--ui-bg-elevated` | `var(--vscode-editorWidget-background, var(--ui-bg-subtle))` | Popovers, tooltips, floating pills |
| `--ui-bg-hover` | `var(--vscode-list-hoverBackground)` | Row, chip, and button hover |
| `--ui-bg-active` | `var(--vscode-list-activeSelectionBackground)` | Selected rail/table items |
| `--ui-fg` | `var(--vscode-editor-foreground)` | Primary text |
| `--ui-fg-active` | `var(--vscode-list-activeSelectionForeground, var(--ui-fg))` | **Always paired** with `--ui-bg-active` |
| `--ui-fg-muted` | `var(--vscode-descriptionForeground)` | Secondary/muted labels (**replaces all `opacity: .2–.45` text**) |
| `--ui-border` | `var(--vscode-panel-border)` | Structural dividers, card/table hairlines |
| `--ui-border-strong` | `var(--vscode-widget-border, var(--vscode-contrastBorder, var(--ui-border)))` | Focused/interactive boundaries |
| `--ui-accent` | `var(--vscode-focusBorder)` | Active tab bar, focus rings, armed outline |
| `--ui-accent-soft` | `color-mix(in srgb, var(--ui-accent) 16%, transparent)` | Active filter pill / chip tint |
| `--ui-btn-bg` / `-fg` | `var(--vscode-button-background)` / `--vscode-button-foreground` | Primary CTAs |
| `--ui-btn2-bg` / `-fg` | `var(--vscode-button-secondaryBackground)` / `--vscode-button-secondaryForeground` | Secondary actions |
| `--ui-ok` / `--ui-warn` / `--ui-err` | `--vscode-testing-iconPassed` / `--vscode-editorWarning-foreground` / `--vscode-errorForeground` | Semantic status |
| `--ui-info` | `var(--vscode-textLink-foreground)` | Links & info indicators |
| `--ui-stage-bg` | `color-mix(in srgb, var(--vscode-editor-background) 85%, #000)` (or neutral checkerboard) | Sprite / Map graphic stage (never steals `--ui-fg` without setting `--ui-stage-fg`) |
| `--ui-font-sans` | `var(--vscode-font-family, -apple-system, "Segoe UI", system-ui, sans-serif)` | All UI chrome, headings, buttons, notes, prose |
| `--ui-font-mono` | `var(--vscode-editor-font-family, ui-monospace, Menlo, monospace)` | Addresses, hex bytes, coordinates, disassembly, `.evs` |

**Typography, Spacing, Radii & Z-Index Scale:**
- **Type scale (10.5px floor for HTML chrome):** `--ui-text-xs: 10.5px` (badges/sub-labels), `--ui-text-sm: 11.5px` (dense tables/toolbar), `--ui-text-base: 12.5px` (body/prose/controls), `--ui-text-md: 13.5px` (section headers), `--ui-text-lg: 15px` (panel titles). *Ban `7px`/`8px`/`9px` unscaled HTML text and stacked `opacity` below `0.6`.*
- **Spacing (4px grid):** `4px`, `8px`, `12px`, `16px`.
- **Radii (3 tokens):** `--ui-radius-sm: 4px` (inputs, table badges, swatches), `--ui-radius-md: 6px` (buttons, cards, dropdowns), `--ui-radius-pill: 999px` (filter pills, floating bars, status pills).
- **Canonical Z-Index Ladder:**
  - `10`: Sticky table headers & rail group headers
  - `20`: Canvas floating chrome (zoom, tool pill, filter bar, HUD)
  - `30`: Compact slide-over drawers & overlay backdrop (`25`)
  - `40`: Portal-mounted dropdown menus & popovers
  - `50`: Portal-mounted tooltips & rich hover cards
  - `60`: Toasts & inline confirmation dialogs
- **Canvas/SVG bridge (`readUiTokens()` in `primitives.ts`):** Reads computed `--ui-*` tokens from `getComputedStyle(document.body)` on init and on `vscode-theme` class changes (`MutationObserver` on `body.className`) so `<canvas>` views (Music timeline, ROM Bus, Scaling charts, World graph) automatically re-tint for Light/Dark/High-Contrast themes!
- **`.rg-theme` bridge:** Map `--rg-*` variables in `map-view.css` directly to `--ui-*` equivalents so Evermore, Mana, and Terranigma inherit VS Code Light/Dark themes automatically without rewriting every `.rg-*` selector at once.

### 4.2 Scoped Reset & Standardized Interactive Controls (`reset.css`, `components.css`)

- **No unscoped element styling:** Move all WRAM-specific `table`, `th`, `td`, `h2`, `.fb`, `.cell` rules out of `shared.css` into a scoped `.wram-pane` stylesheet. Opt components explicitly into `.ui-table`, `.ui-btn`, `.ui-tabs`, `.ui-pills`, `.ui-input`, `.ui-note`, `.ui-empty`, `.ui-error`.
- **Universal `[hidden]` & flex safety:** `[hidden] { display: none !important; }` and `.ui-flex-min { min-width: 0; }` baked into `reset.css` (preventing the `webview-dom-safety` `[hidden]` and `min-width: 0` traps permanently).
- **One Focus Ring everywhere:** `button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible, [tabindex]:focus-visible { outline: 2px solid var(--ui-accent); outline-offset: 1px; }`.
- **One Highlighting Grammar:**
  - **Active tab:** `2px` bottom `--ui-accent` bar + full `--ui-fg` + bold weight.
  - **Selected list/rail/table row (`.is-selected`):** `background: var(--ui-bg-active); color: var(--ui-fg-active);` + optional `2px` left `--ui-accent` bar.
  - **Armed brush / active toggle chip (`.is-active` / `.is-armed`):** `background: var(--ui-accent-soft); border-color: var(--ui-accent); color: var(--ui-fg);` (replacing weak `opacity: 1` `.rdf.on` and mixed amber/blue borders).
  - **Locked/forced chip (`.is-forced`):** muted lock glyph + `border-style: dashed` + `cursor: default` (shared across Mana and Terra).
  - **Primary vs Secondary vs Ghost buttons:** `.ui-btn-primary` (`--ui-btn-bg`/`-fg`), `.ui-btn` (`--ui-btn2-bg`/`-fg` + `:hover` filter/bg + `:disabled { opacity: .45; cursor: not-allowed }`), `.ui-btn-danger` (for confirmed destructive actions).
  - **Standard `.ui-note`, `.ui-empty`, `.ui-loading`, `.ui-error`:** Centered or softly bordered containers with icon + explanation + optional CTA button (e.g. `Switch ROM…` / `Open Emulator…`).

### 4.3 Shared JS/TS Primitives (`primitives.ts`)

1. **`mountTabStrip(root, options)`:**
   - Manages `role="tablist"` / `role="tab"` / `aria-selected` / `role="tabpanel"`, horizontal overflow with subtle scroll-arrow buttons when narrow (solving the 13-tab Radar overflow and 14-tab Emulator menu overflow!), `ArrowLeft`/`ArrowRight`/`Home`/`End` keyboard nav, and emits `ui:tabchange` (`{ id, previousId }`) so background `rAF` loops (Sprites, Music, Scripts) **automatically pause when hidden** and resume when shown.
2. **`mountPopover(trigger, menu, options)`:**
   - **Portal-mounted to `document.body`** (or webview root overlay layer at `z-index: 40`) using `getBoundingClientRect()` viewport-clamped positioning! Completely immune to `overflow: auto` / `overflow-x: auto` clipping on toolbars and filter bars (`shell-layout.css:137-150`), auto-closes on `Escape`, `resize`, scroll, or any outside `pointerdown` anywhere in the document (fixing `map-editor-input.js:209`), and supports animated open/close without `display: none` transition loss.
3. **`mountTooltip(root)`:**
   - One delegated hover **and** `:focus-visible` tooltip + rich card controller (`z-index: 50`), supporting plain text (`data-tip`) and rich structured content (`sprite preview`, `palette swatch`, `hex/WRAM note`, `clickable VFS link` with corridor-hold delay). Strips native `title` when active so native browser tooltips never collide with custom cards.
4. **`showToast(message, kind)` & `confirmAction(button, label, onConfirm)`:**
   - Non-blocking bottom-right / top-center toast (`z-index: 60`) for one-shot actions (`Saved`, `Trigger fired`, `Healed`, `Exported`, `Slot limit reached`), and a standardized two-step inline confirmation pattern (`confirmAction`) for all destructive commands (`Reset`, `Soft Reset`, `Delete Character`, `Delete Recording`, `Clear Recent`, `Delete Map`).

### 4.4 Low-Barrier Complexity: 3-Tier Progressive Disclosure & Popups

To keep the UI approachable ("low barrier regarding complexity") without losing power-user depth, every tab should follow a **3-tier disclosure rule**:

- **Tier 1 (Always Visible — Plain English):** Task-focused controls only (`Map`, `Collision`, `Triggers`, `Objects`, `Play/Pause`, `Search`), short human labels, and primary visual output. Target max **≤ 8 primary controls per toolbar row**.
- **Tier 2 (On-Demand Popups & `ⓘ` Info Popovers — Context When Needed):** Move long inline prose, raw WRAM/ROM addresses, hardware bitmasks, methodology assumptions, keyboard shortcut cheatsheets, and color legends out of permanent `.rs-note`/`.sc-note` paragraphs into:
  - Compact **`ⓘ` Info / Help trigger buttons** beside section headers (opening a clean `mountPopover` card).
  - **Rich hover/focus cards** on hex IDs, triggers, tiles, and badges (showing human name, description, raw `$addr` in mono, and clickable `soe://` link).
- **Tier 3 (Collapsible "Advanced / Internals" Drawers):** Secondary filters, raw hex dumps, CDL/budget internals, and debug lenses tucked behind a persistent `<details>` or `More ▾` popover rather than stacked permanently above the canvas.

**Concrete Simplifications by Feature:**
- **World tab:** Collapse the 3–4 stacked header bars into **1 compact toolbar** (`Search`, `View: Topology | Atlas | Door Check | Seed`, `Act`, `Focus/Clear`, `ⓘ Legend`) + a single `Filters ▾` popover holding Categories, Kinds, and Bundle toggles; move pipeline/debug prose into `ⓘ` popovers.
- **Emulator:** Group the 14 pause-menu tabs into **5 logical sections or a 2-row/sidebar menu** (`Play`, `Overlays`, `Inspect`, `Audio/Sprites`, `Debug: CDL/Trace/Stack`), translate `[B]`/`[A]`/`[L]`/`[R]` dynamically to the user's bound keyboard keys (`[C / B] Confirm`), move the 16-color CDL legend into an `ⓘ Legend` popover, and delete the dead `#screen-overlay-bar` markup (or restore only a compact toggleable `FPS / Speed` pill if wanted).
- **Map Editor:** Split `More ▾` (23 items) cleanly: view layers stay in `More ▾`, while room actions (`Copy map`, `Delete`, `Export PNG`) live **only** in the header `⋯` menu; collapse Evermore Tile tab's 5 filter rows into `Layer (Auto|Front|Ground)` + `Filter ▾` popover; move `.rs-note` paragraphs in Mana/Terra/Evermore into `ⓘ` help icons on each dock tab header.
- **Memory WRAM:** Group the 14 cryptic filter pills into **3 labeled popovers or compact groups** (`Regions ▾`: temp/session/sram/system/rest; `Display ▾`: hide unused/unused args/emoji/group; `Source`: pin/global/CDL) + an `ⓘ Color Key` popover; invert `boring` to positive `"Hide unused"` or `"Show used only"`.
- **Docs, Scaling & Routes:** Replace inline `ASSUMED` lists and formula notes with an `ⓘ Formula & Assumptions` popover; replace `Docs` raw prose with structured cards & interactive widgets; add clear ROM/Emulator empty-state cards with clickable action buttons (`Switch ROM…`, `Open Emulator`).

### 4.5 Simple, Tasteful Micro-Animations

All motion uses CSS `transform` and `opacity` only (zero layout-thrashing width/height animations), governed by `--ui-ease: cubic-bezier(0.2, 0, 0, 1)` and **globally disabled under `@media (prefers-reduced-motion: reduce)`**:

1. **Tab & Sub-view cross-fade / subtle slide** (`120ms` opacity `0.92 → 1`, `translateY(2px → 0)`) on panel switch.
2. **Popover & Tooltip reveal** (`120ms` opacity + `scale(0.97 → 1)` using `@starting-style` / `.is-open` class rather than toggling `display: none` directly).
3. **Interactive press & hover feedback** (`100ms` background/border color transition + subtle `scale(0.98)` on `:active` for buttons/chips).
4. **Accordion / Collapsible chevron rotation** (`150ms` `rotate(0deg → 90deg)` on `▸`).
5. **Jump-to-address / trigger-executed pulse** (`600ms` `--ui-accent-soft` highlight fade — unified replacement for `sx-flash` and `code-flash`, no infinite `1.2s` CPU-draining `rte-pulse`).
6. **Toast slide-in / fade-out** (`160ms` translate + opacity) and unified CSS loading spinner (`.ui-spinner`) replacing inconsistent `"decoding..."` text strings.

### 4.6 Canonical Naming & Casing Standard (`naming.ts`)

| Domain | Standard Rule | Concrete Fixes Required |
|---|---|---|
| **VS Code Commands** | Always `"category": "Everscript"`, Title Case, never repeat `"Everscript"` in `"title"`, end prompt-opening commands with `…` | Fix `Open Memory Radar` (add category), `Open Everscript Settings` → `Open Settings`, add `…` to `Export Room Maps as PNG…` & `Import Recording Bundle…` |
| **Notifications** | Always prefix `Everscript: <Sentence case message>` | Standardize ~35 `show*Message` calls across `radar-open.ts`, `extension.ts`, `panel-messages.ts`, `tas/host.ts` |
| **Webview Panel Titles** | `<Feature> — <Game> · <Variant>` | `Memory Radar — Evermore · us`, `Emulator — Evermore · us`, `Maps — Secret of Mana`, `Maps — Terranigma`, `ROM Library` |
| **Radar Top Tabs** | Concise 1-word Title Case nouns + matching pane headers + Codicon SVG + helpful `title` on all 13 | Rename `Forest` → `Dark Forest`; align `Characters` vs `Sprites` (`Characters` in UI + ROMs matrix, or `Sprites` everywhere); disambiguate `Scripts → Room Maps` & `Scripts → Sound Test` |
| **Buttons, Labels, Toggles** | **Title Case** for Tabs & Primary Buttons (`Open in Maps`, `Generate`, `Save`); **Sentence case** for form labels, checkboxes, and empty states (`Show unused rows`, `Select a map to inspect.`) | Eliminate `ALL CAPS` (`FAVOURITES` → `Favorites`, `ON`/`OFF` switch styling) and bare `all lowercase` (`flush now` → `Flush Now`, `with C` → `Show C`, `fit` → `Fit`) |
| **Map Terminology** | Game-aware noun (`Map` for Mana, `Room` for Evermore/Terra) or unified `Map` in shared shell tooltips; canonical `BG1 (Ground/L2)` vs `BG2 (Canopy/L1)`; consistent dock tab order (`Tile`, `Collision`, `Special`, `Trigger`, `Object`, `[Widgets]`, `Info`) | Fix `rom-overlay.js` vs `map-editor-info.js` BG1/BG2 swap; align Terra dock order; fix Mana `"room tree"` tooltips |
| **Spelling** | American English everywhere | `FAVOURITES` → `Favorites` (matching `Color`, `Visualizer`) |

---

## 5. AI Files Preparation Plan (Within `check:ai-context` Budgets)

Before refactoring the UI code, AI rules and skills must be updated so every agent working in the repository automatically builds cohesive, accessible, theme-safe UIs. Per [tools/check-ai-context.mts](../../tools/check-ai-context.mts), `tools/check-ai-context.allow.json` is empty (`[]`) — **zero line-budget overruns are permitted**.

### 5.1 Current Budget Headroom

| AI File | Current Lines | Max Allowed | Free Headroom | Action Needed |
|---|---:|---:|---:|---|
| [AGENTS.md](../../AGENTS.md) | 112 | 150 | **38** | Add 1–2 lines referencing `ui-design-system` skill + rule 7 update |
| [AI_ARCHITECTURE_GUIDE.md](../../AI_ARCHITECTURE_GUIDE.md) | 232 | *(link-checked only)* | — | Update `§3.5`, `§3.6`, `§3.13` to point to `src/core/webview/ui/` once created |
| New: `ui-design-system` `SKILL.md` | 0 | 200 | **200** | Author concise UI design system, tokens, disclosure, naming & a11y spec (≤ 180 lines, desc ≤ 200 chars) |
| [feature-validation/SKILL.md](../../.agents/skills/feature-validation/SKILL.md) | 56 | 200 | **144** | Require Light + Dark + narrow-width Playwright inspection & `ui-design-system` compliance |
| [rooms-tab/SKILL.md](../../.agents/skills/rooms-tab/SKILL.md) | 116 | 200 | **84** | Note `.rg-theme` → `--ui-*` token bridge & portal popovers |
| [memory-radar/SKILL.md](../../.agents/skills/memory-radar/SKILL.md) | 152 | 200 | **48** | Note scoped `.wram-pane` styles & `mountTabStrip` ownership |
| [emulator-subsystem/SKILL.md](../../.agents/skills/emulator-subsystem/SKILL.md) | 153 | 200 | **47** | Document `ui/` token adoption, `emuMuted` audio gate, confirmation rule |
| [map-editor-rules/SKILL.md](../../.agents/skills/map-editor-rules/SKILL.md) | 194 | 200 | **6** | Trim prose slightly (or delegate visual rules to `ui-design-system`) before adding |
| [webview-dom-safety/SKILL.md](../../.agents/skills/webview-dom-safety/SKILL.md) | 195 | 200 | **5** | Cross-link `ui-design-system` for popovers/tooltips without exceeding 200 lines |
| [src/core/emulator/AGENTS.md](../../src/core/emulator/AGENTS.md) | 69 | 70 | **1** | Condense 2–3 lines when adding `ui/` dependency permission |

### 5.2 Proposed Automated Guardrails (`npm run check:ui`)

Add a lightweight lint script (modeled on `check-ai-context.mts` with a **shrinking-only** baseline allowlist) once Phase 2 ships:
1. **No raw theme hexes in UI CSS:** Flag raw `#...` backgrounds/text/borders in webview CSS outside `tokens.css` and explicit game-data palette/overlay token files.
2. **No unscoped global element rules:** Forbid bare `table`, `th`, `td`, `h2`, `button` selectors in `src/core/webview/` and game CSS outside `reset.css` / `components.css`.
3. **Require `:focus-visible` & `prefers-reduced-motion`:** Verify any `@keyframes` or `transition` stylesheet respects reduced motion, and interactive classes define focus-visible styling.
4. **Enforce `naming.ts` & `package.json` command lint:** Fail if any command omits `"category": "Everscript"` or repeats `"Everscript"` in `"title"`.

---

## 6. Phased Migration Roadmap

| Phase | Goal | Key Deliverables | Exit Criteria |
|---|---|---|---|
| **Phase 0: Quick-Win Bug Fixes** | Fix broken controls, corrupted text, and background CPU burn without waiting for the full UI kit | Fix `.replace(/.$/,'')` in `docs-tab.js` & `damage-math.js`; fix Scaling HTML (`sc-controls`/stray `</div>`/dead `#sc-tgt-lv`/detached drag); fix WRAM `rest` double-bind & `mkLinks` spaces; fix World nested room link shadowing, invalid `font:12px inherit`, and hidden `Esc`; fix Dark Forest `#dfo-seed`; fix Routes `colspan="4"`; fix Data `mouseleave` & `…` error; fix Scripts `.scr-pal-link` & `scrArrive`; fix `shell-layout.css` tooltip/popup clipping; pause hidden 60 FPS `rAF` loops; fix broken Emulator DOM IDs & mute `menu-sound.js`; add `package.json` command fixes | `npm test` + `npm run test:dom` green; all listed interactive bugs verified fixed in Playwright |
| **Phase 1: AI Files & Rules** | Prepare agent context so all new UI code follows one standard | Create `.agents/skills/ui-design-system/SKILL.md`; update `AGENTS.md`, `AI_ARCHITECTURE_GUIDE.md`, and `feature-validation/SKILL.md`; trim & cross-link tight `AGENTS.md`/`SKILL.md` files | `npm run check:ai-context` passes with 0 new warnings; every skill ≤ 200 lines |
| **Phase 2: Build `src/core/webview/ui/` & Secure Radar** | Ship the shared UI kit and fix Radar's CSP/bundling bottleneck | Implement `tokens.css`, `reset.css`, `components.css`, `primitives.ts`, `icons.ts`, `naming.ts`; add strict CSP + nonce to `render-radar.ts`; load CSS/JS via `asWebviewUri` and update scope via `postMessage` instead of tearing down `webview.html`; migrate `ROMs` panel, `Replay Editor`, and `soe:// Check` onto `ui/` first | `npm run typecheck`, `check:deps`, `check:circular`, `test:dom` pass; Radar has strict CSP and survives cursor scope moves without losing Music/Sprites state |
| **Phase 3: Unify Core Map Shell & Multi-Game Maps** | Eliminate `.rg-theme` dark island and 4-layer CSS overrides | Bridge `--rg-*` tokens to `--ui-*`; move tab strip & `.ui-popover` portal to `primitives.ts`; delete `shared-tabs.css` & `hrest hideargs` from Mana/Terra; style `.rs-note`/`.rs-error`/`.forced`; replace `overflow-x:auto` clipping; move `.rs-note` paragraphs into `ⓘ` popovers; align Terra dock order & Evermore BG1/BG2 labels | Evermore Maps, Mana Maps, and Terra Maps render cleanly in both **VS Code Light** and **Dark** themes in Playwright |
| **Phase 4: Migrate Radar Tabs (3 Batches) + Progressive Disclosure** | Give all 13 Radar tabs one visual language & low-barrier UX | **Batch A (broken dark legacy):** WRAM (move out of `shared.css`), Scaling, Docs, RNG, PPU (clearly label sample data & fix CGRAM/OAM/VRAM). **Batch B (media/topology):** Music (theme-aware `<canvas>` via `readUiTokens()`), Characters/Sprites (fix stage overlay overlap, colliding tooltips, read-only stats), World (collapse 3–4 bars → 1 bar + `Filters ▾`), Dark Forest. **Batch C (`.scr-pane` polish):** Scripts, Data, Routes, Code, ROM/Bus (`<thead>` + Bus→File sync). Replace emojis with `icons.ts`; fix `900px` responsive collapse | Zero hardcoded dark-only backgrounds/text; all 13 tabs pass Light + Dark + `720px` narrow Playwright snapshots; `shared.css` legacy blocks deleted |
| **Phase 5: Emulator Panel Unification & Declutter** | Bring Emulator UI up to the same quality bar | Remove `//@@` string splicing (`§3.5`) or move HTML/CSS to real files importing `ui/`; delete dead `#screen-overlay-bar` (or restore compact toggleable FPS chip); fix hidden Tab 0 `VIEW`; group 14 pause tabs; translate `[B]`/`[A]`/`[L]`/`[R]` to active keybinds; add `confirmAction` to Reset/Delete Character; add toast feedback & `prefers-reduced-motion` | `npm run test:emulator` & `test:dom` green; Light + Dark snapshots clean; zero silent/broken IDs |
| **Phase 6: Chrome Polish, `check:ui` Lint & Visual Regression** | Lock in consistency long-term | Standardize all VS Code notifications, CodeLens codicon, and QuickPick labels; enable `tools/check-ui-tokens.mts` (`npm run check:ui`); add Light + Dark + `720px` Playwright screenshot/computed-style smoke checks in `tests/` | `npm run test:all` + all `check:*` scripts pass cleanly |
