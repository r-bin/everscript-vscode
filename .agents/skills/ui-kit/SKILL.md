---
name: ui-kit
description: Use when creating a webview/tab or porting a tab to the new layout: shared --ui-* tokens, components, 8-state highlights, ⓘ popovers, glossary names, light/dark parity, and check:ui.
applyTo: "src/**/webview/**,src/core/webview/**,src/games/**"
---

# Skill: UI Kit & "New Layout" Standard

Apply this skill whenever creating a new webview, tab, or panel, or when asked to **port an existing tab to the "new layout"**.
Reference architecture & catalog: `docs/ui/report.md`, `docs/todo/ui-unification.md`, and `docs/todo/overlay-and-ui-parity.md`.

---

## 1. Design Laws (What Every "New Layout" Page Must Satisfy)

1. **Theme-following tokens (`--ui-*`):**
   - Derive all colours, surfaces, borders, text, and status accents from `--vscode-*` variables in `src/core/webview/ui/` (`tokens.css`) so Dark, Light, and High-Contrast themes work automatically.
   - **Never** hardcode theme hexes (`#101010`, `#1c1c1c`, `#fff`, …) or inline `style="color:..."` / `background:...` in tab CSS or TS/JS.
   - Per-game semantic colours (step-on trigger, B-trigger, exit, object, enemy) belong in `src/games/<game>/webview/` (`tokens.css`) as `--ui-role-*` (synced with `overlay-tokens.json`), never ad-hoc per tab.
   - `<canvas>` and `<svg>` code reads computed `--ui-*` values at runtime and re-renders on `body` theme class changes (`readUiTokens()`).

2. **Typography & contrast:**
   - Use `--ui-font` (`--vscode-font-family`) for all chrome, headings, prose, buttons, and rail rows.
   - Use `--ui-mono` (`--vscode-editor-font-family`, with `tabular-nums`) **strictly for data**: addresses, hex bytes, coordinates, disassembly, `.evs` code, and aligned numeric columns.
   - Type scale: `10 / 11 / 12 / 14 / 16 px` (`10 px` minimum floor for HTML chrome). Establish hierarchy by size, weight, and `--ui-fg-dim`, **never** by `opacity < 0.6`.

3. **Layout & responsive grid:**
   - **One header row max:** `title · view segmented control · search · spacer · Filters ▾ / ⋯ overflow · at most 1 primary button`. Never stack 2–3 filter/toolbar bars. Place view-mode / projection switches inside the Settings inspector's top card when the top bar already holds mode, hints, or export actions.
   - **Floating canvas pill dock:** Canvas-centric tabs float their overlay/filter bar *inside* the canvas wrapper at bottom center (`border-radius: var(--ui-r-pill)`, `overflow: visible` so upward popups never clip) rather than stacking a bar outside the canvas. Keep it a **single line** of **4–6 pill / pill-group controls**, merging secondary toggles/lenses/presets into split-pill `▾` or `More ▾` upward popups, and place the HUD (top-left) and zoom pill (top-right) clear of the bottom dock. Inside pill groups that contain a popup `<div>` sibling, style the trailing button's radius and border with `:last-of-type`, never `:last-child`.
   - **Seamless view persistence & overlay isolation:** Do not reset pan/zoom (`fitGraph()`) on tab return; track `hasFitted`, persist `{ tx, ty, scale, ... }` via `vscode.getState()` / `setState()`, guard `ResizeObserver` against `0×0` hidden dimensions, and ignore `pointerdown` / `wheel` events targeting floating pills or popups inside the canvas wrapper.
   - **Standard pane structure:** 2- or 3-column grid (`rail · detail · preview/inspector`) with `min-width: 0` on flex/grid children (`webview-dom-safety` §7) and a responsive narrow collapse (`@media (max-width: 900px)`). Never let tab-specific selectors beat the collapse selector in specificity.
   - **Zero layout shift:** Keep row/grid tracks fixed when cells span vs. split (`grid-template-rows`), and keep reset/action buttons permanently mounted (toggle `disabled` instead of inserting/removing controls).
   - **Size-adjustable side panels:** Left rails and right inspectors/docks should generally be resizable via `role="separator"` drag splitters updating CSS custom properties (`min`/`max` clamped to protect center width, double-click reset, `ArrowLeft`/`ArrowRight` step, hidden under narrow collapse).
   - **No unscoped global rules:** Never style bare `table`, `th`, `td`, `h2`, or `button` in shared/tab CSS; opt in with explicit classes. Always pair custom `display` rules on hideable nodes with `[hidden] { display: none !important; }`.

4. **Controls & the 8-state highlight model:**
   - A tab that builds a ROM never has its own Play button: it uses the shared Export button (`src/core/webview/ui/export-button.*`: ▶ Play in emulator · Export IPS patch · Export ROM; host `src/core/roms/export.ts`).
   - Reserve primary button fill (`--vscode-button-background`) for **one primary CTA per view** — never for small toggles, scale buttons, or direction grids.
   - Filter chips stay outlined when off (never `opacity: 0.3` / `0.35`, which reads as disabled); disabled controls keep a clear cursor and explain *why* in their tooltip.
   - **Themed toggles & checkboxes (no harsh native white boxes):** Never leave unstyled native `<input type="checkbox">` squares in dark/light inspector panels. Render settings toggles as theme-following `--ui-*` pill switches (`appearance: none`, `--ui-bg-2` / `--ui-border` off, `--ui-bg-sel` / `--ui-fg-sel` on, clickable row container) and checklist boxes with custom `--ui-*` checkmarks + muted styling on mandatory items. Keep segmented active tabs (`.is-sel`) visibly distinct (`--ui-bg-sel` + `--ui-fg-sel`).
   - **Consistent reset & lock affordances:** Use `uiIconSvg('refresh')` in a square `26×26px` icon button (disabled when at default) across pickers/panels instead of ad-hoc text (`Reset`, `Own`). When a picker/palette only edits a subset of slots, keep locked slots inline in the same grid with a subtle `uiIconSvg('lock')` overlay and a hover tooltip explaining why they are locked.
   - **Unified sidebar input grammar (post-makeover target):** All sidebars and inspectors should converge on one consistent input language modeled on Map Editor's Info > Header panel: uppercase section header, muted label + live value summary on one row, rounded pill toggles, compact selects, and compact mono inputs on `--ui-*` tokens.
   - Use real `<button>`, `<a>`, `<input>` (or `tabindex="0"` + `keydown` + ARIA role) and keep `:focus-visible` visible (`2px solid var(--ui-focus)`) on every interactive control.
   - Use the shared highlight grammar instead of inventing `.on`/`.sel`/`.active` variants:
     `is-hover` · `is-sel` (always pair `--ui-bg-sel` with `--ui-fg-sel`) · `is-linked` (row ↔ map hover) · `is-current` · `is-changed` · `is-err` / `is-warn` / `is-guess` · `ui-flash` (jump target).

5. **Low barrier & progressive disclosure (`ⓘ` popovers):**
   - **Surface:** Plain-English labels, current state, and primary controls only. Move raw WRAM/ROM offsets, formulas, methodologies, and colour legends out of permanent `.rs-note` / `.sc-note` paragraphs.
   - **Fast 1-line tooltip (`data-tip`):** Plain text explanation of a control.
   - **Rich `ⓘ` / term / address popover:** Portal-mounted on `document.body` (never inside `overflow: auto` / `overflow-x: auto` bars that clip popups), closes on `Escape` and outside click, reachable by keyboard, and never paired with a colliding native `title=` attribute. Carries formulas, hex evidence, previews, and `soe://` links (`vfs-and-knowledge`).
   - **Clean `ⓘ` build/info summaries:** Use plain-English titles (`Build Summary`), show a calm `uiIconSvg('info')` button unless issues or left-out items exist (`⚠ N`), group attention items separately from included items, and keep internal doc paths in tooltips rather than inline prose.

6. **Honest states, confirmations & motion:**
   - Use one standard empty / loading / no-ROM component with a plain sentence and a direct action button (`Switch ROM…`, `Open Emulator…`). Never invent fake placeholder data when no ROM is loaded.
   - Gate destructive actions (`Reset`, `Delete`, `Clear`) behind a two-step inline confirmation; show non-blocking bottom-right floating toasts (`--ui-z-toast`, concise basename copy, dismiss `✕` + `Escape`, ~4.5s hover-paused auto-dismiss on success, errors kept until dismissed — never a permanent in-flow banner) for one-shot build/export actions; check `emuMuted` before playing UI audio.
   - Keep motion purposeful and lightweight (`120ms` pane/popover fade, `200ms` selection ease, `ui-flash`), zero under `prefers-reduced-motion: reduce`, and pause `requestAnimationFrame` loops when a tab is hidden.

7. **Naming, chrome & security:**
   - **Title Case** for tabs and primary buttons; **Sentence case** for labels, checkboxes, and empty states; **American English** (`Favorites`, `Color`); **monochrome Codicons / SVGs** instead of raw emojis or `[B]`/`[X]`. Never repeat top-level tab names inside sub-views.
   - Commands in `package.json` set `"category": "Everscript"`, never repeat `"Everscript"` in `"title"`, and end prompt-opening titles with `…`. Notifications prefix `Everscript: `.
   - Webviews must set a strict CSP + nonce, load assets via `asWebviewUri` or `tools/bundle-pages.mts` (`*.dom.ts` in `tsconfig.webview.json`), and update scope/data via `postMessage` rather than rebuilding `webview.html`.

---

## 2. Porting an Existing Tab to the "New Layout" (Checklist)

1. **Audit first:** Read the tab's section in `docs/ui/report.md` §3 and `docs/todo/ui-unification.md` §4; fix every listed DOM/CSS/event bug as part of the port.
2. **Adopt shared CSS/UI & domain tokens:** Load `src/core/webview/ui/` (`tokens.css`, `base.css`, `components.css`) when ready; strip per-tab `--scr`/`--mu`/`--rom`/`--ppu`/`--rg` aliases, raw hexes, `!important`s, and `< 10px` fonts; keep game-specific colours in `src/games/<game>/webview/` (`tokens.css`).
3. **Declutter layout & prose:** Collapse multi-row headers to 1 row + `Filters ▾` / `⋯`; move inline manuals/legends into `ⓘ` popovers; align labels with the glossary and `src/core/roms/webview/rom-panel.js`.
4. **Unify states & accessibility:** Switch to `is-*` classes, add `:focus-visible` and keyboard navigation, wire the shared empty/no-ROM state, and stop hidden `rAF` / DOM loops on tab hide.
5. **Validate empirically (`feature-validation` §2):**
   - Run `npm run check:ui` (lower `tools/check-ui.baseline.json` via `node tools/check-ui.mts --baseline`).
   - Run `npm run typecheck`, `npm run check:deps`, and `npm run test:dom`.
   - Capture Dark, Light, and No-ROM screenshots outside the repo with `node tools/ui/shoot.mts --out <dir-outside-repo> --tabs <id>` and inspect them visually. Never commit screenshots.
