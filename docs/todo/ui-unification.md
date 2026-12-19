# UI unification: one look, one set of controls, one set of names

> Domain: every webview page (`src/core/webview/`, the radar tabs under `src/games/evermore/*/webview/`,
> `src/core/map-editor/`, `src/core/emulator/webview/`, Mana and Terranigma Maps).
> Why and evidence: [docs/ui/report.md](../ui/report.md) (combined audit 2026-12-08, v0.526.0–v0.528.0, synthesizing [report-opus.md](../ui/report-opus.md) and [report-gemini.md](../ui/report-gemini.md)) · **Progress tracker:** [docs/ui/progress.md](../ui/progress.md).
> Related: [overlay-and-ui-parity.md](overlay-and-ui-parity.md) (overlay colours across editor,
> emulator, recomp, Lua): its token manifest comes from the same roles.
> Status key: 🔴 bug · 🟡 to do · 🟢 designed, not built · ❓ needs the owner's decision

## 0. Decisions first (report §6)

- ❓ Panel name instead of "Memory Radar" / "Radar: <scope>"
- ❓ Tab names: Scaling → Damage? RNG → Odds? Docs as a tab or as popovers?
- ❓ Characters vs. Sprites canonical name (tab + ROMs matrix)
- ❓ Emoji or codicons in the tab strip
- ❓ Map editor follows the light theme, or stays a dark canvas
- ❓ Emulator quick menu: retro OSD on shared tokens, or a normal panel
- ❓ Memory grid: dense variant allowed below the 10 px minimum?
- ❓ S0 tabs (Scaling, Docs, RNG, Memory): restructure layout or re-skin first

## 1. AI files (before any code; report §5)

> Budget note (`check:ai-context` allowlist is empty): `map-editor-rules` is at 194/200, `webview-dom-safety` at 195/200, `src/core/emulator/AGENTS.md` at 69/70 — trim slightly before adding cross-links.

- ✅ Skill `ui-kit`: tokens, components, 8-state highlight model, portal popover rule, glossary, how to add/port a tab, how to check it (`.agents/skills/ui-kit/SKILL.md`)
- ✅ `src/core/webview/AGENTS.md` + `README.md` + `.depcruise.js` game-neutrality rules
- ✅ `feature-validation` §2, `webview-dom-safety` §9, `release-ritual`, `AGENTS.md`, `AI_ARCHITECTURE_GUIDE.md`, and game `AGENTS.md`s updated to enforce `ui-kit`
- ✅ `npm run check:ui` (`tools/check-ui.mts` + `tools/check-ui.baseline.json`): ratchet on hex literals, `!important`, inline `style=`, `<10px` fonts, command lint
- ✅ `tools/ui/shoot.mts`: captures every tab in dark, light, and without a ROM into a folder outside the repo

## 2. Shared code (`src/core/webview/ui/`; report §4)

- ✅ `tokens.css`: `--ui-*` from `--vscode-*`, light and high-contrast overrides, core roles `--ui-role-*` (next), canonical z-index ladder (`10..60`)
- 🟢 Alias the four copies (`--scr`, `--mu`, `--rom`, `--ppu`) and `--rg-*` to `--ui-*`, then remove them
- 🟢 `base.css`: scoped reset (no global `table`/`h2`/`.rdf` leaks), one body font, type scale 10/11/12/14/16, universal `[hidden]`, `:focus-visible`, scrollbars, `min-width: 0`
- 🟢 `components.css` + `ui.ts`: page header, segmented, toggle chip, button (primary/secondary/ghost/icon), field/select, rail list, key-value grid, badge, legend, empty/loading/no-ROM state, `showToast`, `confirmAction`, `readUiTokens()` canvas/SVG bridge
- 🟢 Portal-mounted `mountPopover` (`document.body`, immune to `overflow: auto` clipping, `Esc`/outside-click close) & unified hover+focus `mountTooltip`; drop the second `.evs-rich-tooltip` copy, `dat-tip`, `mu-tip`, `rg-status-tip`
- 🟢 Highlight classes `is-hover/sel/linked/current/changed/err/warn/guess` + `ui-flash` instead of 14 names
- 🟢 Post-makeover sidebar input unification: unify all sidebar/inspector input controls across the app on the Map Editor Info > Header element grammar (uppercase section label, muted key + live value summary row, rounded pill toggles, compact selects, compact mono inputs on `--ui-*` tokens)
- ✅ `mountTabStrip` + declarative tab table (`RADAR_TABS`: `id`, `label`, `icon`, `tooltip`) + `ui:tabchange` event instead of the string list in `render-radar.ts` and `rooms/webview/tab-init.js`
- 🟢 Strict CSP + nonce + `asWebviewUri` + `postMessage` scope updates in `render-radar.ts` (stop tearing down `webview.html` on cursor move)
- ✅ `icons.ts`: monochrome 14×14 Codicon-style SVG icons (`uiIconSvg`); `glossary.ts` (next)
- 🟢 Per-game domain tokens: `src/games/<game>/webview/tokens.css` (step-on, B-trigger, exit … one colour each)

## 3. Tabs onto the shared layer (report §1.2, §7)

- 🟡 Native panels (`ROMs`, `Replay Editor`, `soe:// Check`) + `ui/` foundation first
- 🟡 S2 baseline: Code, Data, Scripts, then Routes, Music, World (header in one row + `Filters ▾`; fix `scripts-tab.css:233` 900px collapse); ✅ Forest (3-column `--ui-*` layout, credited sidebar, Settings/Stats/Templates tabs, `ⓘ` popover)
- 🟡 S0 restructure: Scaling, Docs, RNG, Memory (WRAM, Bus, PPU) + Characters
- 🟡 S1 Map editor and Mana/Terranigma Maps: `--rg-*` → `--ui-*`, light theme, drop `shared-tabs.css` & `hrest hideargs`, align Terra dock order & Evermore BG1/BG2
- 🟡 S3 Emulator: drop `//@@` splicing, fix hidden Tab 0 `VIEW` & dead `#screen-overlay-bar`, group 14 menu tabs into 5, dynamic keycaps, `confirmAction` + toasts, theme ROM picker & bottom bar

## 4. Bugs and quick wins

- 🔴 **Scaling (`render-radar.ts:131–150`, `scaling/webview/`):** missing `.sc-controls`, premature `</div>`, stray `</div>`; duplicated paragraph; `.replace(/.$/,'')` percentage truncation (`damage-math.js:8`); crosshair drag detaches `svgEl`; dead `#sc-tgt-lv`
- 🔴 **Docs (`docs-tab.js`):** `.replace(/.$/,'')` percentage truncation (`:17`); synchronous 65k loop per slider drag; stale prose; cross-feature `escH` import
- 🔴 **Memory WRAM & PPU (`shared.js`, `render-memory-tab.ts`, `render-ppu-tabs.ts`):** `rest` pill double-bound; `mkLinks` joins line links without spaces; arg cells click `NaN`; CDL vs `group` border clash; static mock PPU data shown as real; CGRAM `#673900` bug; OAM `1.5x` clip & hover scroll hijack; dead VRAM controls
- ✅ **Map Editor (Evermore + Core Shell):** removed `overflow-x:auto` tooltip/popup clipping, bridged `--rg-*` → `--ui-*` (with fallbacks), styled `.rs-note`/`.rs-error`, fixed stale lock hint, unified `--ui-z-*` ladder (timeline below compact drawers), fixed swapped BG1/BG2 labels, fixed clipped Tile trait filters, removed duplicate `Ready only`/`works` toggle & `Copy map` duplicate (Mana/Terra cleanups next)
- 🔴 **World (`world-tab.dom.ts`):** nested room links shadowed by `data-wld-edge`; invalid `font:12px inherit`; hidden `Esc` leak (✅ Forest bugs fixed in Forest `ui-kit` port)
- 🔴 **Scripts, Data, Routes & Sprites:** `.scr-pal-link` dead + `scrArrive` shadowed; hidden 60 FPS `rAF` loops (Sprites, Scripts Anim/Music) & 60 FPS `innerHTML` thrash (Music); Data capture `mouseleave` tip flicker & stuck `…` palette error; Routes empty row missing `colspan="4"` & global arrow hijack; Sprites mutable read-only stats & colliding `title` + `.evs-rich-tooltip`
- 🔴 **Emulator (`01-screen.css`, `01-menu.css`, `menu-sound.js`):** dead `#screen-overlay-bar` / unreachable FPS; hidden Tab 0 `VIEW`; broken IDs (`screen-wrapper`, `menu-row-8-1`, `#mon-boy-*`, `#ss-*`); unconfirmed `Reset` / `Delete Character`; `menu-sound.js` ignores `emuMuted`
- 🔴 **VS Code Chrome & ROMs (`package.json`, `rom-panel.js`):** `openMemoryRadar` missing `category`, `openSettings` double prefix, `table.features` horizontal overflow, `dragleave` flicker
- 🟡 11 wordings of "no ROM" → one empty-state component with a Switch ROM button
- 🟡 Step-on, B-trigger and exit have 3–4 colours each across tabs → one per game
- 🟡 Scripts' "Maps" and "Music" views repeat tab names
- 🟡 Truncated names (World list, Data list, Characters `#sp-frame-info`) without a tooltip
- 🟡 `:focus-visible` on every control (2 rules today)
- 🟡 Long explanations → ⓘ popovers (World legend, Forest "How the game stores it", Music, Data, Routes header/ASSUMED, Mana/Terra `.rs-note`, VRAM properties)

## 5. Motion (last; report §4.8)

- 🟢 Pane fade on tab/view switch, popover fade, selection ease, `ui-flash` for jump targets, loading shimmer, zoom-to-fit on selection; all off under reduced motion
