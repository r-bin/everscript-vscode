# Everscript VS Code Extension — Combined UI/UX Audit & Shared UI Layer Plan

> **Audit date:** 2026-12-08 (v0.526.0–v0.528.0)
> **Sources combined:** [report-opus.md](./report-opus.md) (design-system synthesis, 494-tooltip & 14-active-class telemetry, visual inspection, owner decisions) + [report-gemini.md](./report-gemini.md) (file:line code audit across all 42 stylesheets, concrete DOM/CSS/JS bug catalog, Emulator & VS Code chrome audit, `check:ai-context` budget math). Both source audits remain intact for reference.
> **Work list:** [ui-unification.md](../todo/ui-unification.md) · **Overlay parity:** [overlay-and-ui-parity.md](../todo/overlay-and-ui-parity.md)

---

## 1. Summary & Reconciled Codebase Telemetry

The extension has grown **four custom visual dialects** plus a handful of **native VS Code views** across its webviews. Each works in isolation, but side by side — tab to tab inside the same window — they read like separate tools:

| Style | Where | Base Font | Colour Approach | Recognise It By | Light / HC Theme |
|---|---|---|---|---|---|
| **S0: Dense Debug** | Memory (WRAM, Bus), Scaling, Docs, RNG, legacy Rooms tables in [shared.css](../../src/core/webview/shared.css) & [shared-tabs.css](../../src/core/webview/shared-tabs.css) | Monospace 7–11 px | Hard-coded dark hex (`#1c1c1c`, `#101010`, `#388bfd`, `#1e3a1e`, `#556acc`) | 9 px uppercase 32%-opacity headings, pill toggles fading to 30% when off | **Broken** (black `<th>` bars, light-gray text on white) |
| **S1: Map Editor** | Evermore Maps (Rooms), Secret of Mana Maps, Terranigma Maps (`src/core/map-editor/`) | System sans (`--rg-font-ui`) + mono numbers | `--rg-*` tokens in fixed dark `oklch()` values | Floating tool pill, segmented layer bar, card canvas | **Broken** (dark OKLCH island inside light VS Code frame) |
| **S2: Theme-Following Panes** | Scripts, Data, Routes, World, Dark Forest, Code, Music, ROM, PPU (VRAM/OAM/CGRAM) | UI sans 12–13 px (`--vscode-font-family`) + editor mono | `--vscode-*` vars with dark fallbacks, re-aliased per tab (`--scr`, `--mu`, `--rom`, `--ppu`) | Title + segmented view bar + filter in header row, 3-column grid (rail · detail · preview) | **Mostly works** (breaks in World, Forest, Music canvas, `.scr-sel`, and leaked S0 `<th>`) |
| **S3: Retro OSD** | Emulator quick menu, ROM picker, bottom bar, CDL/TAS floats | Bare `monospace` | Hard-coded near-black (`#000`, `#0f0f11`, `#141418`), split `#4ec9b0` teal / `#007acc` blue / `#107c41` green / Tailwind | Game-menu rows with `>` cursor, `< OFF >` steppers, `[B]`/`[X]` buttons | **Broken** (0 `--vscode-*` vars except `#emu-alert`) |
| **Native VS Code** | [rom-panel.css](../../src/core/roms/webview/rom-panel.css), [replay-editor.ts](../../src/core/emulator/replay-editor.ts), [check-panel.ts](../../src/games/evermore/resources/check-panel.ts) | `var(--vscode-font-family)` | Full native `--vscode-*` tokens | Clean tables and standard VS Code buttons | **Works cleanly** (minor HC/focus gaps) |

**Strategic direction:** Adopt **S2/Native's theme-following and 3-column layout** + **S1's finished interactive components** ([map-editor-redesign-plan.md](../map-editor-redesign-plan.md)), **restructure S0** onto them (not merely re-skin), and place **S3** onto the shared token layer (keeping retro OSD chrome only if confirmed by owner decision).

### 1.1 Reconciled CSS & Webview Telemetry

Measured across all **42 hand-written `.css` files** under `src/` (excluding vendored `snes9x2005*` docs) and UI `.ts`/`.js`/`.html` files:

| Measure | Count | Why It Matters |
|---|---:|---|
| Hard-coded hex literals in CSS | **1,263** (369 distinct) | Same border, blue, or dim gray typed 20 different ways (~4× more hexes than theme vars) |
| `rgb()/rgba()` literals in CSS | **343** | Often hardcodes `rgba(255,255,255,...)` invisible on light backgrounds |
| Hex literals in webview TS/JS | **~300** | World (61), Evermore emulator (45), Memory (37), ROM (36) — unthemeable from CSS |
| `var(--vscode-*)` references | **320** | Concentrated in S2 & Native panels; 0 in Docs, RNG, Scaling, Map Editor, Emulator |
| Duplicate VS Code token prefixes | **4** (`--scr`, `--mu`, `--rom`, `--ppu`) | Four independent aliases for `line`, `dim`, `card`, `hover`, `mono` |
| Separate token systems | **2 + none** | `--rg-*` (S1), the 4 S2 aliases, and 0 tokens in `shared.css` (S0) / Emulator (S3) |
| Distinct `font-size` values | **22** (`7px`–`16px`) | Includes `.5px` steps (`9.5`, `10.5`, `11.5`, `12.5`); `var(--vscode-font-size)` used once |
| Distinct `border-radius` values | **16+** | `0`, `1px`–`12px`, `50%`, `999px`, `--rg-radius-*` mixed in single panels |
| Distinct `z-index` tiers | **20+** (`0`–`10000`) | Uncoordinated layers; widget timeline (`90`) renders above compact drawers (`60`) |
| Button/chip/toggle classes | **~140** (25 prefixes) | Same toggle built ~10 different ways |
| Class names for "active/selected" | **14** | `.on`, `.sel`, `.selected`, `.active`, `.scr-on`, `.rsel`, `.hi`, `.sel-row`, `.tab-active`, `.sc-active`, `.mem-sub-on`, `.hi-row`, `.doc-btn-active`, `.chi` |
| Native `title=` tooltips | **494** | Slow, plain-text only, cannot hold links/pictures, inaccessible via keyboard |
| Custom tooltip implementations | **5** | `.evs-rich-tooltip` (defined **twice** in Sprites & Scripts), `dat-tip`, `mu-tip`, `rg-status-tip`, `[data-tip]` |
| Wordings of "no ROM" | **11** | No shared empty-state component or consistent CTA |
| Light / High-Contrast overrides | **1 / 0** | Only `--sx-*` syntax tokens in [shared.css](../../src/core/webview/shared.css#L284-L285) adapt to light themes |
| `:focus-visible` / total `:focus*` | **2 / 11** | Keyboard focus is practically invisible across the extension |
| `!important` declarations | **161** | Driven by cascade wars (`shell-layout.css`: 61, `shared.css`: 36, `01-menu.css`: 14) |
| `prefers-reduced-motion` guards | **3** | Missing on `.sx-flash`, `.code-flash`, `.rte-pulse`, Emulator keyframes, and all `rAF` loops |
| `transition` / `@keyframes` | **42 / 7** | Popups, drawers, tabs, and one-shot actions snap without motion |
| Inline `style=` / `.style.` mutations | **371** (99 files) | Includes ~200 inline `style="…"` HTML attributes that resist theming |

### 1.2 Master Surface Scorecard

*(Ratings: 🟢 solid · 🟡 partial/mixed · 🔴 broken or high debt)*

| Surface (User Label) | Internal ID / Folder | Style | Theme | UX / Clarity | A11y | Top Problems & Concrete Bugs |
|---|---|---|---:|---:|---:|---|
| **Radar Shell** ("Radar: `<scope>`") | `everscriptRadar`, [render-radar.ts](../../src/games/evermore/memory/render-radar.ts) | S0 | 🟡 | 🔴 | 🔴 | No CSP; 261 KB inline CSS; full HTML rebuild on `.evs` cursor move; 13 tabs clip |
| **Memory → WRAM** | `radar`, `memory/` | S0 | 🔴 | 🔴 | 🔴 | `rest` btn double-bound; arg cells click `NaN`; space-less line links; `7px` text @ `.2` opacity |
| **Memory → PPU (CGRAM/OAM/VRAM)** | `memory/` | S2 (`--ppu`) | 🟡 | 🔴 | 🔴 | Static mock data with no disclaimer; CGRAM `#673900` bug; OAM 1.5x clip & scroll hijack; dead VRAM |
| **Memory → ROM & Bus** | `rom/` | S2 (`--rom`) + S0 | 🟡 | 🟡 | 🔴 | Leaked `#101010` `<th>`; missing `<thead>`; Bus→File sub-bar desync; non-wrapping toolbar |
| **Maps (Evermore + Core Shell)** | `rooms`, `rooms/` + `core/map-editor/` | S1 + S0 | 🔴 | 🟡 | 🔴 | `overflow-x:auto` clips ALL popups/tooltips; `.rs-note`/`.rs-error` unstyled; 48+ `!important` compact rules; stale lock hint |
| **Secret of Mana Maps** | `games/mana/maps/` | S1 + Core | 🔴 | 🟡 | 🔴 | Loads unused `shared-tabs.css`; `<body>` carries `hrest hideargs`; raw `c0/c2` hex jargon; `"room tree"` tooltip |
| **Terranigma Maps** | `games/terra/maps/` | S1 + Core | 🔴 | 🟡 | 🔴 | `.forced` chip unstyled; no `MAP_CORE` shortcuts; swapped dock tab order (`Object` before `Trigger`); `rg-editing` on read-only viewer |
| **Characters (Sprites)** | `sprites`, `sprites/` | S0+S2 | 🔴 | 🟡 | 🔴 | 60 FPS `rAF` runs while hidden; stage overlays collide `<360px`; colliding tooltips; mutable read-only stats; swallowed errors |
| **Scaling** | `scaling`, `scaling/` | S0 | 🔴 | 🔴 | 🔴 | Broken HTML (missing `.sc-controls`, stray `</div>`); duplicate `.sc-note`; `.replace(/.$/,'')` bug; detached SVG drag; dead `#sc-tgt-lv` |
| **Docs** | `docs`, `docs-tab/` | S0 | 🔴 | 🔴 | 🔴 | `.replace(/.$/,'')` bug; 65k loop per slider drag; stale "unknown codec"/"Radar Plugin" text; mono prose |
| **RNG** | `rng`, `docs-tab/` | S0 | 🔴 | 🔴 | 🔴 | Unlabeled histogram overflows `.rng-section`; leaked `#101010` sticky `<th>`; empty pre-run void |
| **Music** | `music`, `music/` | S2 (`--mu`) | 🔴 | 🟡 | 🟡 | Dark-only `<canvas>`; 60 FPS `innerHTML` thrashing; non-wrapping toolbar; M/S mute timeline only |
| **Scripts** | `scripts`, `scripts-tab/` | S2 (`--scr`) | 🟡 | 🟡 | 🔴 | Dead `.scr-pal-link`; arrival circles shadowed by `scrScript`; hidden 60 FPS `rAF` loops; `Maps`/`Music` view name collision |
| **Data** | `data`, `data-tab/` | S2 | 🟢 | 🟡 | 🔴 | Capture `mouseleave` flickers `.dat-tip`; `cursor:pointer` on non-clickable rows; stuck `…` palette error |
| **Routes** | `routes`, `routes/` | S2 | 🟡 | 🟡 | 🔴 | Empty search row lacks `colspan="4"`; global `ArrowUp/Down` hijack; `950px` min-width clips; `rte-pulse` ignores reduced motion |
| **World** | `world`, `world-tab/` | S2 + dark hex | 🔴 | 🔴 | 🔴 | Nested room links shadowed by edge row; invalid `font:12px inherit`; 30+ header controls; hidden `Esc` leak; light-theme breakage |
| **Dark Forest (`Forest`)** | `forest`, `dark-forest/` | S2 + dark hex | 🔴 | 🟡 | 🔴 | `#dfo-seed` has no handler & `Generate` overwrites it; Vanilla toggles left enabled; prose wall citing doc path |
| **Code** | `code`, `code-tab/` | S2 | 🟢 | 🟢 | 🔴 | Unscoped `.scr-seg-btn:disabled` leak; `0.315×` stacked cold opacity; comments use line-number color |
| **Emulator Panel (Core + Evermore)** | `everscriptEmulator`, `core/emulator/`, `evermore/emulator/` | S3 | 🔴 | 🔴 | 🟡 | Dead `#screen-overlay-bar` / unreachable FPS; hidden Tab 0 `VIEW`; broken DOM IDs; 14 overflowing menu tabs; unconfirmed Reset/Delete; `menu-sound.js` ignores `emuMuted` |
| **ROMs Manager** | `core/roms/` | Native | 🟢 | 🟡 | 🟡 | Wide feature matrix overflows page; `dragleave` flicker; 3 names (`Switch ROM` / `ROMs` / `Open ROM panel`) |
| **Replay Editor & `soe:// Check`** | `replay-editor.ts`, `check-panel.ts` | Native | 🟢 | 🟢 | 🟡 | Minor inline `<style>` duplication; good `--vscode-*` baseline |

---

## 2. Cross-Cutting Systemic Findings

### 2.1 Colour & Light/High-Contrast Theme Failures

The same game concept has 3–4 different colours across tabs, so visual memory never transfers:

| Concept | Colours Currently in Use |
|---|---|
| **Step-on trigger** | `#ff69b4` (`shared.css`, World), `#ff4fd8` (Scripts, Routes), `oklch(72% .19 350)` (Map Editor), `#69f` (Emulator), `#50c8ff` cyan (Mana) |
| **B-trigger (inspect/loot)** | `#ffcc00` (Map Editor legacy, World), `#ddaa00` (Rooms tables), `#ffd84f` (Scripts, Routes), `oklch(80% .17 95)` (Map Editor), `#ffc83c` (Terra) |
| **Exit / room link** | `#d2a8ff` purple (Rooms), `#94a3b8` slate (Scripts, World), `#e05aa0` pink (Terra), `#ffd84a` gold (Mana) |
| **Objects / map changes** | `--rg-object` teal (Map Editor), `#388bfd` blue (legacy Rooms), `#5ad1ff` cyan (Terra) |
| **Selected row** | Yellow `rgba(255,200,50,.08)` (Memory), blue `rgba(56,139,253,.18)` (Room tree), orange `rgba(255,165,0,.12)` (Rooms tables), `--vscode-list-activeSelectionBackground` (S2) |
| **Selected item on map** | `orange` stroke (Rooms SVG), `#58a6ff` (objects), `#e3b341` (tile sheet), `#fff` (Mana/Terra/World), VS Code focus blue (S2) |
| **"Active" button / tab** | Green `.doc-btn-active` (Docs), indigo `.sc-active` (Scaling), VS Code button blue (Characters), secondary grey (S2 segments), accent-soft (S1), `#4ec9b0` / `#007acc` (Emulator) |
| **Warning / review** | `#ffd580`, `#e3b341`, `#ffb454`, `#ffa94d`, `oklch(78% .14 80)`, `--vscode-editorWarning-foreground` |

[overlay-and-ui-parity.md](../todo/overlay-and-ui-parity.md) already tracks unifying overlay colours across Map Editor, Emulator, `SecretOfEvermoreRecomp`, and `soestuff.lua`; both efforts should generate from **one token table**.

**Concrete Light & High-Contrast Breakages:**
- **Dark text on dark hard-coded surfaces (unreadable in Light+):**
  - Global `th { background: #101010 }` (`shared.css:57`) + `#1a1a1a` borders bleeding into WRAM, ROM, RNG, PPU, Music cards, and Sprites tables.
  - `.scr-item.scr-sel` (`scripts-tab.css:23`) sets `--vscode-list-activeSelectionBackground` **without** `--vscode-list-activeSelectionForeground` across Scripts, Routes, World, and Code.
  - Sprites `.sp-stage-overlay`, `.sp-stage-hud` (`rgba(20,20,20,0.78)`), `.sp-anim-tile`, `.sp-pal-tile` (`#141414`) inherit dark theme foreground.
  - RNG `.rng-section` (`#141414`), `.rng-stat` (`#1a1a1a`), `.rng-sim-out` (`#0e0e0e`).
  - World `.wld-atlas-card` (`#141820` with `.wld-atlas-title { fill: var(--vscode-foreground) }`), `.wld-hud` (`rgba(20,20,24,.78)` + `--scr-dim`), `.wld-dbg-code` (`#1a1a1d` receiving dark `--sx-*` light-theme tokens!).
  - S2 fallback buttons (`Generate`, `Play`, `Fit`, `Export JSON`, `Prev`, `Next`) rendering as dark blocks when unstyled by theme.
- **Light text on light editor backgrounds (invisible in Light+):** Docs (`#ccc`, `#aaa`), Scaling (`#ddd`, `#aaa`, `#ffd700`, `#bfbfbf`), Music timeline `<canvas>` (`#fff`, `#fde68a`, `rgba(204,204,204,0.55)`), WRAM `.scope-only` / `.rw-r a` / white outlines, Routes `.rte-k-loot` (`#ffd84f`), World/PPU `#fff` strokes, Scripts Music playhead (`rgba(255,255,255,0.8)`).
- **Split-brain light/dark frame:** Map Editor `.rg-theme` paints a dark OKLCH dock/canvas inside a white VS Code light outer frame (`body` + `.rd-head` + unstyled `.rs-note` + light `.ed-notsaved`). High-contrast themes have **0** rules anywhere.

### 2.2 Typography & Contrast

- **Two body fonts in the same window:** [shared.css](../../src/core/webview/shared.css#L3) sets the whole Radar page to `11px/1.4 "SF Mono","Cascadia Code",monospace`, while S2 panes reset to `var(--vscode-font-family)` (`12–13px`). Thus the **top tab strip itself is 10 px monospace** while the tabs beneath it switch unpredictably between sans-serif (Scripts, Code, Music) and monospace (Docs, RNG, Scaling, WRAM, and unstyled `.rs-note`/`.rd-name` in Maps). Characters even mixes monospace (`#-- Select a character`) right next to sans-serif side tabs.
- **22 font sizes & 3 heading systems:** Sizes run from `7px` (`.rl`, `.badge-d`) and `8px` (`th`, `.rg-deco-tag`) up to `16px`, including half-pixel steps (`9.5`, `10.5`, `11.5`, `12.5`). Headings vary between S0 (`9px uppercase .08em opacity:.32`), S1 (`10px uppercase .4px #999`), and S2 (`14px 600` page title + `11px uppercase dim`).
- **Sub-WCAG low contrast:** `opacity: .1–.45` is overused for hierarchy (WRAM `.rl` at `.2`, `.ph`/`h2` at `.32`, `.fb` off at `.3`, `.rdf` off at `.35`, World dimmed nodes at `.14`, Code cold bytes stacking `.7 × .45 = 0.315×` opacity).

### 2.3 Controls, Inputs & Highlighting

- **Same control built 5–10 different ways:**
  - *Toggle chips:* `.fb` (WRAM), `.rdf` (Rooms), `.mem-sub`, `.rg-*` chips, World dot chips (`● Doors 514`), Characters boxed labels, checkboxes in Scripts/Code/World/Forest (World mixes chips and checkboxes in one row).
  - *Segmented controls:* `.scr-seg` (S2), `.rg-seg` (S1), `.doc-btn` (Docs), `.sc-toggle-group` (Scaling), Characters side tabs & facing grid, Music source filter, Memory sub-bar.
  - *Inputs & selects:* 5 different search inputs (pill vs boxed) and 5 selects (`.sc-sel`, `.rng-sel`, `.rr-palette select`, `.mu-src`, `.wld-sel`) with differing heights and radii.
- **Concrete control defects:**
  - **14 "active/selected" class names** and 4 incompatible visual models (`.rg-armed` outline+tint, `.rdf.on` merely `opacity: 1` looking identical to off, `#e3b341`/`orange` legacy borders, primary VS Code button fill).
  - **Off-by-opacity reads as disabled** (`.fb` at `0.3`, `.rdf` at `0.35`).
  - **Primary action dilution:** Characters uses primary VS Code button blue for minor toggles (`S`, `3×`, `Default`); World makes `▶ Play` look identical to `Fit` and `Export JSON`.
  - **Missing `:hover` / `:disabled` / `:focus-visible`:** Missing `:hover` on `.fb`, `.ppu-seg-btn`, `.rom-seg-btn`, `.scr-btn`/`.scr-seg-btn`/`.scr-chip`, `.doc-btn`, `.sc-toggle-btn`, `.mu-btn`, `.sp-facing-btn`/`.sp-scale-btn`/`.sp-side-tab`; missing `:disabled` CSS on `#dfo-play`, `#wld-generate`, `#wld-play` (while [code-tab.css](../../src/games/evermore/code-tab/webview/code-tab.css#L24) leaks `.scr-seg-btn:disabled` globally); **only 2 `:focus-visible` rules** across all 42 files; non-semantic `<div>`/`<li>`/`<span>`/`<i>` rows lack `tabindex` and ARIA roles.
  - **Misleading & inverted controls:** WRAM pills mix "show when on" (`temp`) with "hide when on" (`boring`); Characters `Stats` renders read-only ROM fields as mutable `<select>`s and checkbox popovers that save nothing; linked hover (row ↔ map box) looks different in Rooms, Scripts, Routes, and World.

### 2.4 Layout, Bundling, Cascade & Performance

- **Missing CSP & full-HTML tear-down in Radar:** [render-radar.ts](../../src/games/evermore/memory/render-radar.ts#L153) has **no CSP meta tag or nonce**, concatenates **25 CSS files (~261 KB)** + **100+ JS files + WASM glue + 10+ JSON blobs** inline, and [radar-panel.ts](../../src/games/evermore/radar-panel.ts#L227) / [radar-open.ts](../../src/games/evermore/radar-open.ts#L107) replace all `webview.html` on unpinned `.evs` cursor moves (killing Music audio & Sprites playback state).
- **No `src/core/webview/AGENTS.md`:** Every page loads CSS from `src/core/webview/`, yet the folder lacks an `AGENTS.md` contract; `shared.css` is an unscoped grab-bag bleeding `table`/`th`/`td`/`h2`/`.rdf` into every tab.
- **Unnecessary cross-game bloat:** [editor-page.ts](../../src/core/webview/editor-page.ts#L19-L29) loads Evermore-only `shared-tabs.css` into Mana and Terranigma Maps, and both games' `index.html` carry `<body class="hrest hideargs">`.
- **4-layer Map Editor cascade & `161` `!important`s:** [shell-layout.css](../../src/core/map-editor/shell/shell-layout.css#L41-L55) strips and repositions `shell-canvas.css` and `map-view.css`, duplicates compact mode between `.rm-compact` and `@media (max-width:1050px)` with **48+ `!important`s**, and sets `overflow-x: auto` on `.rg-edit-bar` and `.rg-view-filters` (`:137-150`) — **vertically clipping every toolbar tooltip and filter dropdown popup**.
- **Broken `.scr-pane` 900 px collapse:** [scripts-tab.css](../../src/games/evermore/scripts-tab/webview/scripts-tab.css#L233) collapses `.scr-body` (`0,1,0`), losing to `(0,2,0)`/`.wld-pane`/`.rte-pane`/`.code-pane`/`.dfo-pane` selectors and dropping `.scr-side` while columns stay uncollapsed inside `overflow: hidden`.
- **Top tab overflow & hidden 60 FPS loops:** 13 tabs in `.tabs` (`shared.css:86`) clip without wrap or scroll; tab switching lives in [rooms/webview/tab-init.js](../../src/games/evermore/rooms/webview/tab-init.js#L10-L20) with no hide event, so Sprites, Scripts Animations, and Scripts Music run 60 FPS `rAF` loops (and Music/Scripts Music rewrite `innerHTML` every frame) while invisible.

### 2.5 Naming, Terminology & Iconography

- **Panel & command mismatches ([package.json](../../package.json)):**
  - `everscript.openMemoryRadar` omits `"category": "Everscript"` (`:291-294`) and hardcodes `"Everscript: Open Memory Radar"`, while `everscript.openSettings` (`:282-285`) has both `"category": "Everscript"` and `"Open Everscript Settings"` (`Everscript: Open Everscript Settings`!).
  - Missing `…` ellipsis on dialog-opening commands (`Export Room Maps as PNG`, `Import Recording Bundle`); ~35 notifications split between `'Everscript: ...'`, `'Everscript Emulator: ...'`, and unprefixed; `CodeLens` uses Unicode `◉` instead of a VS Code Codicon; [export-maps.ts](../../src/games/evermore/rooms/export-maps.ts#L25-L37) QuickPick shows raw `layer2`/`layer1`.
  - Same panel called `Switch ROM` (command) / `ROMs` (panel title) / `Open ROM panel` (notification); `"Radar: <scope>"` / `Everscript: Open Memory Radar` holds 13 features, not just Memory Radar.
- **Tab, sub-view & domain collisions:**
  - **Duplicate names:** `Maps` (top tab + Scripts sub-view), `Music` (top tab + Scripts sub-view), `Palettes` (Data sub-view + Characters tab + Memory CGRAM), `Scripts` (top tab + Characters `Script` tab), `Doors` (3 separate controls in World), `Vanilla` (Seed mode + Door lens status).
  - **Unaligned names & labels:** `Characters` vs `Sprites` ([rom-panel.js](../../src/core/roms/webview/rom-panel.js#L8)); `Scaling` (damage math) & `RNG` (odds); `Forest` vs `Dark Forest`; `room`/`map`/`screen`, `B-trigger`/`B trigger`/`interact`, `Boy`/`Player`, `Dog`/`Companion`; Evermore [rom-overlay.js](../../src/games/evermore/rooms/webview/rom-overlay.js#L83-L84) vs [map-editor-info.js](../../src/games/evermore/rooms/webview/map-editor-info.js#L149-L150) literally swap `BG1`/`BG2`; Terra puts `Object` before `Trigger` and keeps `Collision` outside the segment pill; Emulator chips (`OBJECTS OFF`, `fit`, `ALCHEMY`) drift from menu labels (`Entities & Objects`, `Fit`, `ALCHEMY & PROJECTILES`).
- **Casing, spelling & icons:** Mixes `ALL CAPS` (`FAVOURITES`, `ON`/`OFF`), `Title Case`, `Sentence case`, and `all lowercase` (`flush now`, `with C`, `temp`, `rest`, `simulate`), plus British `FAVOURITES` vs American `Color`/`Visualizer`. Top tabs use inconsistent color emojis (only 3 of 13 have `title` tooltips) alongside Unicode glyphs (`▶■☷♦↖✎⌫⤵`) and ASCII `[B]`/`[X]` brackets instead of monochrome Codicons.
- **Surface jargon:** `Bundle parallel`, `Intra-Room 252`, `shufflePool`, `splitClean`, `unknownPreOps`, `boring`, `alloc`, `Section 3 Map Objects`, `Beh $XXXX`, `$01` region codes without popovers.

### 2.6 Surface Text vs. Popovers & Cognitive Load

- **Inline prose walls:** Scaling prints its `"★ = scalable …"` paragraph **twice**; World stacks 3–4 header bars (30+ controls) + footer legend + inspector essays; Forest prints `"How the game stores it"` + `docs/scripts/dark-forest.md §6`; Routes embeds a header sentence + 5-item `ASSUMED` methodology list + repo path; Mana/Terra embed `.rs-note` hardware essays on nearly every dock tab; Music/Data explain methods inline; VRAM repeats SNES tile format prose; Emulator packs 14 tabs into `520px`, 16-color CDL legend in header, and `[B]`/`[A]`/`[L]`/`[R]` prompts without showing the user's keyboard keys (`C`/`V`/`A`/`S`).
- **494 `title=` attributes vs 5 custom tooltips:** Plain `title=` strings carry 200–400 char notes, cannot hold images or `soe://` links, and fail on `<canvas>` `mousemove` (ROM Bus); `.evs-rich-tooltip` is duplicated in Sprites & Scripts and **collides with `title=`** on the same anchors; World/Data truncate rail names without tooltips.

### 2.7 Empty, Loading, Missing-ROM & Confirmation States

- **11 wordings of "no ROM"** with inconsistent placement (faint mono, centered bold, bottom box, truncated status line) and no standard `Switch ROM…` button.
- **Fake placeholder data:** VRAM without a ROM draws synthetic blue/orange SVG tiles that look like real data; CGRAM/OAM show static mock tables with no indicator.
- **Swallowed errors & missing confirmations:** Sprites swallows `spriteAnimationData.error`; Data palette errors get stuck on `…`; Emulator loot slot-full crash guard only logs to console; Emulator `Reset`, `Soft Reset`, and `[Delete Character]` execute with **zero confirmation** (while Launcher Clear and Replays Delete each invent custom confirmations).

### 2.8 Motion & Feedback

- 42 transitions + 7 `@keyframes` (plus canvas `rAF` loops), mostly ad-hoc with only 3 `prefers-reduced-motion` guards. `.rg-overlay-backdrop` fades fail because `display: none` switches synchronously; Emulator one-shot cheats/triggers give zero visual confirmation (`#ss-last-hit` no longer exists); `menu-sound.js` plays menu SFX even when `emuMuted` is true.

---

## 3. Feature-by-Feature Audit & Concrete Bug Catalog

- **Radar Shell ([render-radar.ts](../../src/games/evermore/memory/render-radar.ts), [radar-panel.ts](../../src/games/evermore/radar-panel.ts), [radar-open.ts](../../src/games/evermore/radar-open.ts), [shared.css](../../src/core/webview/shared.css)):**
  - *Bugs/Issues:* Missing CSP/nonce (`render-radar.ts:153`); full HTML reload on unpinned scope move (`radar-panel.ts:227`); 13 non-wrapping emoji tabs (`shared.css:86`); unscoped `body`/`h2`/`table`/`th`/`td`/`.rdf` bleed (`shared.css:1-57,139`); tab switcher hosted in `rooms/webview/tab-init.js` with no hide hook; only 3 of 13 tabs have tooltips.
- **Memory → WRAM ([render-memory-tab.ts](../../src/games/evermore/memory/render-memory-tab.ts), [shared.js](../../src/games/evermore/memory/webview/shared.js), [wram-view.dom.ts](../../src/games/evermore/memory/webview/wram-view.dom.ts)):**
  - *Bugs/Issues:* `rest` pill double-bound (`shared.js:7-50`, stuck off); `mkLinks` joins `<a>` line links with `''` (`render-memory-tab.ts:149-151`); arg cells lack `data-addr` causing `NaN` click (`shared.js:208-228`); CDL `::after` collides with `group` `borderBottom`; `.mem-subbar` doesn't wrap; `7–9px` text at `.2–.4` opacity; region colours look identical to kind chips elsewhere.
- **Memory → PPU ([render-ppu-tabs.ts](../../src/games/evermore/memory/render-ppu-tabs.ts), [ppu-views.css](../../src/games/evermore/memory/webview/ppu-views.css)):**
  - *Bugs/Issues:* All 3 views show static mock/fake SVG data with no disclaimer; CGRAM initial swatch sets `#673900` (word+`00`) vs `#CED399` text and never updates `#cgram-insp-tag` (`wram-view.dom.ts:178-190`); OAM `Active` starts `.ppu-on` with all 117 offscreen rows visible, `1.5x` zoom clips inside `minmax(280,340px); overflow:hidden`, and `mouseenter` hijacks scroll (`wram-view.dom.ts:219-233`); VRAM `#vram-pal-select` and tile clicks are dead; CGRAM `652px` min-width overflows with double scrollbars.
- **Memory → ROM & Bus ([render-rom-tab.ts](../../src/games/evermore/rom/render-rom-tab.ts), [rom-tab.css](../../src/games/evermore/rom/webview/rom-tab.css)):**
  - *Bugs/Issues:* `.rom-table` omits `<thead>` and inherits `#101010` sticky `<th>` (`shared.css:57`); `"Show in File view"` in Bus mode leaves `Bus` sub-bar active and wrong `#rom-search` placeholder (`rom-init.js:70`); `.rom-top` lacks `flex-wrap`; Bus/Compare lack narrow breakpoints; dynamic `canvas.title` stutters on `mousemove`; hardcoded `"The four ROM windows"` heading.
- **Maps Ecosystem (Core Shell + Evermore + Mana + Terra):**
  - *Bugs/Issues:* `overflow-x: auto` on `.rg-edit-bar` and `.rg-view-filters` ([shell-layout.css](../../src/core/map-editor/shell/shell-layout.css#L137-L150)) clips ALL tooltips & filter popups; `.rs-note` & `.rs-error` have zero CSS rules; filter popups/`⋯` menu fail to close on `Escape` or clicks in rail/dock/tabs (`map-editor-input.js:209`); compact mode mismatch (`layout.js` vs `@media (max-width:1050px)`) + 48+ `!important`s + `z-index: 90` widget timeline above `z-index: 60` drawers; stale lock hint (`map-editor-input.js:234`: *"in the bar below the map"*); `.rg-overlay-backdrop` `display:none` breaks fade; Terra `.forced` unstyled ([editor.dom.ts](../../src/games/terra/maps/webview/editor.dom.ts#L67)), swapped `Object`/`Trigger` order, no shortcuts, `rg-editing` set on read-only viewer; Mana loads `shared-tabs.css` and `hrest hideargs`, `"room tree"` tooltips; Evermore swaps `BG1`/`BG2` between `rom-overlay.js` & `map-editor-info.js`, packs 23 mixed items into `More ▾` and 20 buttons in Tile filters.
- **Characters / Sprites ([sprites-tab.ts](../../src/games/evermore/sprites/sprites-tab.ts), `sprites/webview/*`):**
  - *Bugs/Issues:* `animationLoop` (`03-playback.js:66-103`) runs at 60 FPS while tab is hidden; `Stats` renders read-only data as mutable `<select>`s/popovers (`06-stats.js:52-126`); `.sp-sprite-link`/`.sp-pal-link` collide native `title` + `.evs-rich-tooltip` (`sprites-script.js:54,64`) and miss `data-paletteIndex`; `spriteAnimationData.error` swallowed; `.sp-stage-overlay` + `.sp-stage-hud` collide `<360px` and break in light theme; `#sp-frame-info` truncates without `title`; primary button blue used on small toggles; inherits `11px` mono; dead CSS & `#sp-anim-sel` DOM hack.
- **Scaling ([render-radar.ts](../../src/games/evermore/memory/render-radar.ts#L128-L150), `scaling/webview/*`):**
  - *Bugs/Issues:* Missing `<div class="sc-controls">` + premature `</div>` at `:144` + stray `</div>` at `:150` breaks flex scroll; duplicate `.sc-note` where bottom copy stays stuck on Physical text (`helpers.js:66`); `.replace(/.$/,'')` in `damage-math.js:8` truncates every non-0/100 percentage; crosshair `mousedown` calls `redraw()`, detaching `svgEl` and locking `crosshairLv = 1` (`chart.js:57-74`); dead `#sc-tgt-lv` dropdown; zero `--vscode-*` vars & zero tooltips; dead Alchemy code (`redraw.js:184-247`).
- **Docs & RNG ([render-docs-tab.ts](../../src/games/evermore/docs-tab/render-docs-tab.ts), [docs-tab.js](../../src/games/evermore/docs-tab/docs-tab.js), [rng-tab.js](../../src/games/evermore/docs-tab/rng-tab.js)):**
  - *Bugs/Issues:* Docs `.replace(/.$/,'')` percentage bug (`docs-tab.js:17`), synchronous 65,536-loop per slider drag (`:22,59`), stale `"unknown codec"` / `"Radar Plugin"` / `"coming soon"` prose, `0..65535` on 160px slider, cross-feature dependency on `escH` (`rooms/webview/utils.js`); RNG unlabeled `.rng-hist` overflows `.rng-section`, 10k-trial UI freeze, leaked `#101010` `<th>`, zero `--vscode-*` vars (broken in light theme).
- **Music ([render-music-tab.ts](../../src/games/evermore/music/render-music-tab.ts), `music/webview/*`):**
  - *Bugs/Issues:* 60 FPS `muFrame` rewrites `innerHTML` on status/markers and renders hidden Inspector voices every frame (`music-init.js:177-205`); dark-only `<canvas>` & hover card text (`music-timeline.js:158-246`); `.mu-card-table td` inherits `#1a1a1a` borders; `.mu-top` lacks `flex-wrap`; `.mu-voices` uses `overflow: hidden`; M/S buttons mute timeline visually only; piano silent without instrument hint; timeline hover cards mouse-only.
- **Scripts ([render-scripts-tab.ts](../../src/games/evermore/scripts-tab/render-scripts-tab.ts), `scripts-tab/webview/*`):**
  - *Bugs/Issues:* `.scr-pal-link` click unhandled (`scripts-anim.js:45,316`) + colliding `title` & `.evs-rich-tooltip`; Room Map arrival circles shadowed by `scrScript` (`scripts-init.js:99-105`); hidden 60 FPS `rAF` loops in `scripts-anim.js` & `scripts-music.js`; `Maps`/`Music` view name collisions; legend squares mimic checkboxes; `E0`/`X0` badges lack tooltips.
- **Data ([render-data-tab.ts](../../src/games/evermore/data-tab/render-data-tab.ts), `data-tab/webview/*`):**
  - *Bugs/Issues:* Capture-phase `mouseleave` flickers `.dat-tip` over SVG children (`data-tab.dom.ts:193`); `cursor: pointer` on non-clickable Tables rows; palette `{ error }` stuck on `…` (`:166`); `.dat-swatches` `repeat(8,56px)` overflows `.scr-mid`; prepended icon `<td>` shifts `nth-child(2)` tabular-nums; `#dat-search` filters rail only.
- **Routes ([render-routes-tab.ts](../../src/games/evermore/routes/render-routes-tab.ts), `routes/webview/*`):**
  - *Bugs/Issues:* Empty `"No step matches."` `<td>` lacks `colspan="4"` inside `table-layout: fixed` (`routes-tab.dom.ts:120`, 24px column); global `ArrowUp`/`ArrowDown` `preventDefault()` hijacks scrolling (`:268-272`); `950px` min-width clips + broken `900px` collapse; 10-col `.rte-ftable` overflows; inline `ASSUMED` prose & stale `"Not built..."` note; `.rte-pulse` ignores reduced motion; yellow `.rte-k-loot` unreadable in light theme.
- **World ([render-world-tab.ts](../../src/games/evermore/world-tab/render-world-tab.ts), `world-tab/webview/*`):**
  - *Bugs/Issues:* `<span data-wld-room>` inside `<div data-wld-edge>` shadowed (`world-tab.dom.ts:303-321`, clicking room links in edge rows fails!); invalid CSS `font: 12px inherit` (`world-tab.css:8`); `Escape` fires while hidden (`:333`); 30+ controls on 3–4 bars; ~30 dark GitHub/Tailwind hexes; light-theme breakage on Atlas cards, Debug code blocks, `.wld-hud`, `#fff` strokes, `.scr-item.scr-sel`; Mac-only `⌘+Scroll` HUD vs `"Scroll to zoom"`; broken `900px` collapse.
- **Dark Forest ([render-dark-forest-tab.ts](../../src/games/evermore/dark-forest/render-dark-forest-tab.ts), `dark-forest/webview/*`):**
  - *Bugs/Issues:* Typing `#dfo-seed` has no `change`/`Enter` handler & `Generate` overwrites it (`dark-forest-tab.dom.ts:207-231`); `#dfo-loops`/`#dfo-owls` remain enabled in Vanilla mode; prose walls citing `docs/scripts/dark-forest.md §6` & raw `temp[1]`/`temp[5]`; broken `900px` collapse.
- **Code ([render-code-tab.ts](../../src/games/evermore/code-tab/render-code-tab.ts), `code-tab/webview/*`):**
  - *Bugs/Issues:* Unscoped `.scr-seg-btn:disabled` (`code-tab.css:24`) leaks globally; `.scr-item.scr-sel` broken in light theme; cold bytes stack `.7 × .45 = 0.315×` opacity; comments use `--vscode-editorLineNumber-foreground`; broken `900px` collapse; callee chips use third chip style.
- **Emulator ([panel-webview.ts](../../src/core/emulator/panel-webview.ts), `core/emulator/webview/*`, `evermore/emulator/webview/*`):**
  - *Bugs/Issues:* `#screen-overlay-bar` permanently `display: none !important` (`01-screen.css:191-199`, FPS meter unreachable, 15 dead chips + stale `menu-tabs.html:84` tooltip); Tab 0 `VIEW` permanently hidden by `.lens-tab-active` (`01-menu.css:37-40`); broken IDs (`screen-wrapper` vs `screen-wrap`, missing `menu-row-8-1`, dead `#mon-boy-*`, dead `#ss-pause-state`/`#ss-last-hit`/`#ss-api-status` dropping Delete/Trigger feedback); unconfirmed `Reset`/`Soft Reset`/`Delete Character`; silent loot slot crash-guard (`03-toggle-loot-state.js:74`); `menu-sound.js` ignores `emuMuted`; 14 tabs in 520px; untranslated `[B]`/`[A]`/`[L]`/`[R]` keys; `CONTROLS` `.menu-preset-btn` unreachable by menu nav; `//@@` string splicing (`AI_ARCHITECTURE_GUIDE.md §3.5`).
- **ROMs Manager & VS Code Chrome ([panel.ts](../../src/core/roms/panel.ts), [package.json](../../package.json), [radar-panel.ts](../../src/games/evermore/radar-panel.ts)):**
  - *Bugs/Issues:* `table.features` overflows page horizontally; `dragleave` flickers `.over` border; missing `title` on unknown remove `✕`; `host.ts:80` opens `docs` without existence check; `package.json` `openMemoryRadar` missing `category`, `openSettings` double prefix, inconsistent ellipses & notification prefixes, CodeLens `◉` instead of codicon.

---

## 4. Target Architecture: One Shared UI Layer (`src/core/webview/ui/`)

Per [AI_ARCHITECTURE_GUIDE.md](../../AI_ARCHITECTURE_GUIDE.md) §3.2 (`platform ← core ← game library ← game feature`) and §3.6 (*shared styles from `src/core/webview/`*), consolidate all visual tokens, base styles, components, popovers, icons, and naming under game-neutral `src/core/webview/ui/` (zero `vscode` import, zero game imports).

### 4.1 Six Core Principles

1. **Follows the VS Code theme:** Dark, Light, and High Contrast automatically through one `--ui-*` token layer (including canvas/SVG views via `readUiTokens()`).
2. **Same thing, same look, same name:** One control kit, one highlight grammar, one vocabulary across all tabs and all games.
3. **Quiet by default:** Names, values, and current state on the surface; formulas, WRAM addresses, evidence, and `soe://` links one hover or `ⓘ` click away.
4. **Low barrier:** ≤ 1 header row per page of primary controls; rare/expert options move into a `Filters ▾` or `⋯` overflow popover.
5. **Monospace strictly for data:** Addresses, hex bytes, coordinates, disassembly, `.evs`, and tabular numeric columns — never prose or headings.
6. **Motion explains state changes:** Short transitions for pane/popover/selection/jump (`ui-flash`), zero decoration, and **zero motion under `prefers-reduced-motion`**.

### 4.2 Module Layout

```text
src/core/webview/ui/                 (proposed shared UI kit; game-neutral, no vscode import)
  tokens.css                         --ui-* palette, type/space/radius/z-index/motion tokens + Light/HC
  base.css                           scoped reset, [hidden], :focus-visible, scrollbars, min-width: 0
  components.css                     .ui-* header, tabs, segmented, chips, buttons, rail, kv, tables, popovers
  ui.ts                              typed builders (pageHeader, segmented, chip, button, emptyState, …) +
                                     runtime primitives (mountTabStrip, mountPopover portal, mountTooltip,
                                     showToast, confirmAction, readUiTokens)
  icons.ts                           crisp monochrome 14×14/16×16 SVG icons aligned with VS Code Codicons
  glossary.ts                        canonical feature/tab/concept vocabulary, short help & soe:// link pattern

src/games/<game>/webview/tokens.css  per-game semantic roles (--ui-role-trigger, --ui-role-interact,
                                     --ui-role-exit, --ui-role-entrance, --ui-role-object, …)
```

- **Map Editor & Overlay Parity Bridge:** Core map roles (`--rg-trigger-step`, `--rg-trigger-b`, `--rg-object`, `--rg-anim`) promote to `--ui-role-*`; `.rg-theme` aliases `--rg-*` → `--ui-*` during migration and is later removed. `overlay-tokens.json` ([overlay-and-ui-parity.md](../todo/overlay-and-ui-parity.md)) generates from the same token table.
- **Radar Security & Lifecycle Fix:** [render-radar.ts](../../src/games/evermore/memory/render-radar.ts) adopts strict `<meta http-equiv="Content-Security-Policy">` + script nonce, loads CSS/JS via `asWebviewUri`, and updates cursor scope changes via `postMessage` instead of tearing down `webview.html`.

### 4.3 Token Specification (`tokens.css`)

| Group | Canonical Tokens | VS Code / Semantic Source |
|---|---|---|
| **Surfaces** | `--ui-bg`, `--ui-bg-raised` (rails/cards), `--ui-bg-float` (popovers), `--ui-bg-hover`, `--ui-bg-sel`, `--ui-bg-sel-quiet` | `--vscode-editor-background`, `--vscode-sideBar-background`, `--vscode-editorWidget-background`, `--vscode-list-hoverBackground`, `--vscode-list-activeSelectionBackground`, `--vscode-list-inactiveSelectionBackground` |
| **Borders & Focus** | `--ui-line`, `--ui-line-strong`, `--ui-focus` | `--vscode-panel-border`, `--vscode-widget-border`, `--vscode-focusBorder` |
| **Text** | `--ui-fg`, `--ui-fg-sel` (**always paired with `--ui-bg-sel`**), `--ui-fg-dim`, `--ui-fg-faint`, `--ui-link` | `--vscode-editor-foreground`, `--vscode-list-activeSelectionForeground`, `--vscode-descriptionForeground`, `--vscode-disabledForeground`, `--vscode-textLink-foreground` |
| **Accent & Status** | `--ui-accent`, `--ui-accent-soft`, `--ui-btn-bg`/`-fg`, `--ui-btn2-bg`/`-fg`, `--ui-ok`, `--ui-warn`, `--ui-err`, `--ui-info`, `--ui-guess` | `--vscode-focusBorder`, `color-mix(..., 16%)`, `--vscode-button-*`, `--vscode-button-secondary*`, `--vscode-testing-iconPassed`, `--vscode-editorWarning-foreground`, `--vscode-errorForeground`, `--vscode-editorInfo-foreground`, purple |
| **Categorical** | `--ui-cat-1 … --ui-cat-8` | Validated Dark + Light palette for WRAM regions, Music voices, Data series, World edges |
| **Stage** | `--ui-stage-bg`, `--ui-stage-fg` | Calibrated neutral backdrop for pixel sprites/maps (never leaks theme dark fg onto dark canvas) |
| **Typography** | `--ui-font` (`--vscode-font-family`), `--ui-mono` (`--vscode-editor-font-family`), `--ui-fs-xs: 10px`, `-sm: 11px`, `-md: 12px`, `-lg: 14px`, `-xl: 16px` | **10 px minimum floor** (10.5–12.5 px for prose/controls); hierarchy by size & weight, never opacity `< 0.6` |
| **Shape & Space** | `--ui-r-sm: 3px`, `--ui-r-md: 6px`, `--ui-r-pill: 999px`; `--ui-s-1..6` (`2, 4, 6, 8, 12, 16px`) | One input/button height (`24–26px`) |
| **Z-Index Ladder** | `10` sticky headers · `20` canvas floating pills · `25` compact backdrop · `30` compact drawers · `40` portal popovers · `50` tooltips · `60` toasts/confirms | Eliminates `z-index: 90` timeline overlapping `z-index: 60` drawers |
| **Motion** | `--ui-t-fast: 120ms`, `--ui-t-med: 200ms`, `--ui-ease: cubic-bezier(0.2, 0, 0, 1)` | All set to `0ms` under `@media (prefers-reduced-motion: reduce)` |

### 4.4 Shared Components, Builders & Runtime Primitives (`base.css`, `components.css`, `ui.ts`)

- **Scoped `base.css`:** Zero unscoped `table`/`th`/`td`/`h2`/`.rdf` rules; universal `[hidden] { display: none !important; }`, `.ui-flex-min { min-width: 0; }`, consistent `:focus-visible` `2px solid var(--ui-focus)` ring, and subtle styled scrollbars.
- **Typed builders (`ui.ts`):** `pageHeader()` (1 row: title · segmented views · search · spacer · `⋯` options · 1 primary CTA), `segmented()`, `chip()` (off = clear outline, not faded opacity), `button()` (`primary` / `secondary` / `ghost` / `icon`, disabled states carry reason in tooltip), `field()` / `select()`, `railList()`, `kv()`, `badge()`, `legend()` (swatch + label, click toggles layer, long notes in popover), `emptyState()` (replaces 11 "no ROM" wordings with icon + 1 sentence + `Switch ROM…` button), and declarative `TAB_TABLE` (`id`, `label`, `icon`, `tooltip`, `order`).
- **Runtime primitives (`ui.ts`):**
  1. `mountTabStrip(root, opts)`: Manages `role="tablist"`/`"tab"`/`"tabpanel"`, `ArrowLeft`/`ArrowRight`/`Home`/`End`, overflow scroll chevron when narrow, and emits `ui:tabchange` so background `rAF` loops (Sprites, Music, Scripts) pause when hidden.
  2. `mountPopover(trigger, menu, opts)`: **Portal-mounted to `document.body`** (`z-index: 40`), viewport-clamped via `getBoundingClientRect()`, immune to `overflow-x: auto` clipping, closes on `Escape` / outside `pointerdown` / scroll.
  3. `mountTooltip(root)`: Single hover + `:focus-visible` runtime (`z-index: 50`) supporting 1-line fast hints (`data-tip`) and rich hover/click cards (sprite preview, palette swatch, `soe://` VFS link, corridor-hold delay; strips native `title=` to prevent collisions). Replaces `.evs-rich-tooltip` (×2), `dat-tip`, `mu-tip`, `rg-status-tip`, and long `title=`.
  4. `showToast(msg, kind)` & `confirmAction(btn, label, fn)`: Non-blocking confirmation toast (`z-index: 60`) and standardized two-step confirmation for destructive actions (`Reset`, `Soft Reset`, `Delete Character`, `Delete Recording`, `Clear Recent`, `Delete Map`).
  5. `readUiTokens()`: Computes `--ui-*` values and updates on VS Code theme changes (`MutationObserver` on `body.className`) so `<canvas>` / `<svg>` views adapt to Light/Dark/HC themes.

### 4.5 Canonical 8-State Highlight Model

Replaces all 14 active/selected class names with one composable state set:

| State Class | Visual Treatment | Used For |
|---|---|---|
| `.is-hover` | `--ui-bg-hover` / `1px` `--ui-line-strong` map outline | Any interactive row, chip, or map box |
| `.is-sel` | `--ui-bg-sel` + `--ui-fg-sel` + `2px` `--ui-focus` left bar (rows) or `2px` outline (map) | Item shown in detail/inspector pane |
| `.is-linked` | `--ui-bg-sel-quiet` / dashed outline | Corresponding item in another pane (row ↔ map box) |
| `.is-current` | `--ui-accent` bar or playhead | Active execution step, frame, or music beat |
| `.is-changed` | `--ui-warn` dashed edge | Edited, unsaved item |
| `.is-err` / `.is-warn` / `.is-guess` | Coloured text or wavy underline + `ⓘ`/popover explanation | Validation errors, warnings, unverified facts |
| `.ui-flash` | `600ms` `--ui-accent-soft` pulse (replaces `.sx-flash` / `.code-flash`) | Jump-to-address / link target |

### 4.6 Progressive Disclosure (`ⓘ` Popovers) & Per-Feature Declutter

- **Tier 1 (Surface):** Plain-English names, current values, status, and primary controls (≤ 1 header row).
- **Tier 2 (Hover Tooltip & `ⓘ` Popover):** Fast 1-line tooltip on controls; rich popover behind `ⓘ` headings, legend swatches, underlined terms, and hex/address/room links holding formulas, evidence, images, and `soe://` links.
- **Tier 3 (Overflow `⋯` & Collapsible Drawers):** Rare filters, raw hex headers, and debug lenses tucked behind `Filters ▾` / `⋯` / `<details>`.
- **Concrete declutter wins:**
  - *World:* 3–4 stacked header bars (30+ controls) → **1 header row** (`Topology | Atlas | Door Check | Seed`, `Act`, `Search`, `Filters ▾` popover, `ⓘ`) + legend in popover.
  - *Emulator:* 14 overflowing menu tabs → **5 grouped tabs** (`Play`, `Overlays`, `Inspect`, `Audio`, `Debug`); real toggle switches for booleans; dynamic keyboard keycaps (`C`/`V`/`Q`/`E`); 16-color CDL legend in `ⓘ` popover; remove dead `#screen-overlay-bar` (keep compact `FPS` pill).
  - *Maps:* Split room actions (`Copy map`, `Delete`, `Export PNG`) out of `More ▾` into header `⋯`; collapse Tile's 20 filter buttons into `Layer` + `Filter ▾`; move Mana/Terra/Evermore `.rs-note` essays into `ⓘ` popovers.
  - *Memory WRAM:* Group 14 filter pills into `Regions ▾`, `Display ▾`, `Source` + `ⓘ Color Key` popover; invert `boring` to positive `"Show used only"`.
  - *Docs, Scaling & Routes:* Move `ASSUMED` methodology, duplicated `"★ = scalable"` note, and VRAM tile-format reminders into `ⓘ` popovers; consider folding static Docs pages into contextual tab popovers.

### 4.7 Canonical Naming & Casing (`glossary.ts`)

- **VS Code Commands & Notifications:** Always `"category": "Everscript"`, Title Case, never repeat `"Everscript"` in `"title"`, end dialog commands with `…` (`Export Room Maps as PNG…`, `Import Recording Bundle…`); prefix all notifications `Everscript: <Sentence case>`.
- **Tabs & Views (Sentence case / concise 1-word nouns + Codicons):** `Memory`, `Maps`, `Characters` (or `Sprites` — align with [rom-panel.js](../../src/core/roms/webview/rom-panel.js#L8)), `Scripts`, `Music`, `Data`, `World`, `Routes`, `Dark Forest` (was `Forest`), `Code`, `Damage` (was `Scaling`), `Odds` (was `RNG`). Rename Scripts sub-views (`Maps` → `Room scripts`, `Music` → `Sequences`).
- **Domain Glossary:** One term everywhere (`room` for place, `map` for picture — or game-aware in shell; `step-on trigger`, `B-trigger`, `exit`, `arrival`, `object`, `Boy`, `Dog`); fix swapped `BG1`/`BG2` in Evermore; align Terra dock order (`Tile`, `Collision`, `Trigger`, `Object`, `Info`); American English (`FAVOURITES` → `Favorites`).

### 4.8 Motion

- Tab/view switch: `120ms` opacity fade.
- Popover/tooltip open: `120ms` fade + `4px` rise (`@starting-style` / `.is-open`, never toggling `display: none` synchronously).
- Selection / button press: `120–200ms` ease + subtle `:active` feedback.
- Jump target: `ui-flash` (`600ms`); loading: subtle shimmer/spinner (`.ui-spinner`) instead of blank boxes; optional `200ms` zoom-to-fit on selection (World/Routes).
- **100% disabled under `prefers-reduced-motion: reduce`.**

---

## 5. AI Files Preparation Plan & Automated Guardrails

Update AI rules *before* writing the shared UI code so every agent follows one standard. Per [tools/check-ai-context.mts](../../tools/check-ai-context.mts), `check-ai-context.allow.json` is empty (`[]`) — **zero line-budget overruns are permitted**.

| AI / Tool File | Current / Limit | Action Required |
|---|---:|---|
| New: `.agents/skills/ui-kit/SKILL.md` | 0 / 200 | Tokens, components, 8-state highlight model, portal popover rule, glossary, how to register a tab, Dark/Light/No-ROM screenshot bar; link `docs/ui/report.md` |
| New: `src/core/webview/AGENTS.md` | 0 / 70 | Kind, ownership, allowed consumers (all webviews), invariants (no game names, no `vscode` import), tests |
| [AGENTS.md](../../AGENTS.md) | 112 / 150 | §0.7 & §3: reference `ui-kit` skill & `src/core/webview/ui/` |
| [AI_ARCHITECTURE_GUIDE.md](../../AI_ARCHITECTURE_GUIDE.md) | 232 / *(link-checked)* | Update `§3.5`, `§3.6`, `§3.13` to point to `src/core/webview/ui/` |
| [feature-validation/SKILL.md](../../.agents/skills/feature-validation/SKILL.md) | 56 / 200 | §2: require Dark + Light + No-ROM screenshots and `ui-kit` compliance |
| [webview-dom-safety/SKILL.md](../../.agents/skills/webview-dom-safety/SKILL.md) | 195 / 200 | Cross-link `ui-kit` popover runtime & `:focus-visible` rule without exceeding 200 lines |
| [map-editor-rules/SKILL.md](../../.agents/skills/map-editor-rules/SKILL.md) | 194 / 200 | Trim 4–6 prose lines when bridging `.rg-*` to `--ui-role-*` |
| [src/core/emulator/AGENTS.md](../../src/core/emulator/AGENTS.md) | 69 / 70 | Condense 2 lines before permitting `core/webview/ui` import |
| [src/games/evermore/AGENTS.md](../../src/games/evermore/AGENTS.md) & per-tab `AGENTS.md` | ≤ 70 each | State *"uses `core/webview/ui`; owns only layout and domain tokens"* |
| New: `npm run check:ui` (`tools/check-ui.mts`) | — | Shrinking-baseline ratchet: raw hex literals, `!important`, inline `style=` colours, off-scale font sizes, unscoped element selectors, `package.json` command lint |
| New: `tools/ui/shoot.mts` | — | Captures Dark, Light, and No-ROM screenshots of every tab into a folder *outside* the repo ([AGENTS.md](../../AGENTS.md) §0.1) |

---

## 6. Decisions for the Owner

Recommended defaults are listed first; confirm before renaming/restructuring user-facing surfaces:

| # | Decision | Options & Recommendation |
|---|---|---|
| 1 | **Main panel name** | **Evermore** (title `Evermore — us`, matching game-view architecture) vs. keeping `Memory Radar` / `Radar: <scope>` |
| 2 | **Tab renames & Docs** | Rename **Scaling → Damage**, **RNG → Odds**, **Forest → Dark Forest**; fold **Docs** into tab `ⓘ` popovers vs. keep Docs as a tab |
| 3 | **Characters vs. Sprites** | Use **Characters** everywhere (including [rom-panel.js](../../src/core/roms/webview/rom-panel.js#L8)) vs. **Sprites** everywhere |
| 4 | **Tab strip icons** | **Monochrome VS Code Codicons** (consistent at any opacity, theme-aware) vs. keeping color emoji |
| 5 | **Map editor theme** | **Follow VS Code Light + Dark + HC** (`--rg-*` → `--ui-*`) vs. stay dark canvas tool |
| 6 | **Emulator quick menu** | Keep **retro OSD look built on `--ui-*` tokens** (with ROM picker & bottom bar fully themed) vs. standard panel UI |
| 7 | **Memory WRAM grid density** | Allow an explicit **dense data-grid exception** (`8–9px` byte cells, `10px+` labels/tables) vs. strict `10px` floor everywhere |
| 8 | **S0 tab migration depth** | **Restructure** Scaling, Docs, RNG, Memory onto S2 1-header/multi-pane layout vs. re-skin first |

---

## 7. Phased Migration Roadmap

| Phase | Scope | Key Deliverables & Exit Bar |
|---|---|---|
| **0. Quick-Win Bugs** | Fix broken controls, wrong math, & CPU leaks immediately | Fix `.replace(/.$/,'')` in `docs-tab.js` & `damage-math.js`; Scaling HTML (`sc-controls`/stray `</div>`/dead `#sc-tgt-lv`/detached drag); WRAM `rest` double-bind & `mkLinks` spaces; World nested room-link shadow, invalid `font:12px inherit`, hidden `Esc`; Dark Forest `#dfo-seed`; Routes `colspan="4"`; Data capture `mouseleave` & `…` error; Scripts `.scr-pal-link` & `scrArrive`; Map Editor `overflow-x:auto` clipping; pause hidden 60 FPS `rAF` loops; Emulator dead DOM IDs & `emuMuted`; `VRAM` empty state; `package.json` command metadata. |
| **1. AI Files & Tooling** | Lock in rules before refactoring code | Create `.agents/skills/ui-kit/SKILL.md` & `src/core/webview/AGENTS.md`; update `AGENTS.md`, `AI_ARCHITECTURE_GUIDE.md`, `feature-validation`, `webview-dom-safety`; ship `check:ui` baseline & `tools/ui/shoot.mts`. Gate: `check:ai-context` = `0 new`. |
| **2. Core UI Layer & Radar CSP** | Build `src/core/webview/ui/` & secure Radar | Implement `tokens.css`, `base.css`, `components.css`, `ui.ts`, `icons.ts`, `glossary.ts`; alias `--scr`/`--mu`/`--rom`/`--ppu`/`--rg` → `--ui-*`; add strict CSP + nonce + `asWebviewUri` + `postMessage` scope updates to `render-radar.ts`; migrate `ROMs`, `Replay Editor`, `soe:// Check`. |
| **3. S2 Tabs onto Kit** | Lowest-friction migrations first | Migrate `Code`, `Data`, `Scripts` first, then `Routes`, `Dark Forest`, `Music` (canvas via `readUiTokens()`), and `World` (collapse 3–4 header bars → 1 row + `Filters ▾`); fix `900px` `@media` specificity bug. |
| **4. S0 Tabs & Characters** | Restructure legacy tabs | Restructure `Scaling`, `RNG`, `Docs` (or fold Docs into `ⓘ` popovers), `Memory` (WRAM out of `shared.css`, PPU live/empty honesty, `ROM`/`Bus` `<thead>` + sub-bar sync), and `Characters` (fix stage overlay overlap, colliding tooltips, read-only stats). |
| **5. S1 Map Editor & Other Games** | Unify Evermore, Mana & Terra maps | Move `--rg-*` → `--ui-*` & `--ui-role-*` (synced with `overlay-tokens.json`); delete `shared-tabs.css` & `hrest hideargs` from Mana/Terra; style `.rs-note`/`.rs-error`/`.forced`; align Terra dock order & Evermore `BG1`/`BG2`; verify Dark + Light themes in Playwright. |
| **6. S3 Emulator, Naming & Motion** | Finish unification & polish | Replace `//@@` splicing; drop dead `#screen-overlay-bar`; fix hidden Tab 0 `VIEW`; group 14 menu tabs into 5; dynamic keycaps + `confirmAction` + toasts; run `glossary.ts` naming pass across UI & VS Code chrome; add `prefers-reduced-motion`-safe motion; pass `test:all` + Light/Dark/No-ROM `shoot.mts` inspection. |
