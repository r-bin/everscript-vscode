# UI unification: one look, one set of controls, one set of names

> Domain: every webview page (`src/core/webview/`, the radar tabs under `src/games/evermore/*/webview/`,
> `src/core/map-editor/`, `src/core/emulator/webview/`, Mana and Terranigma Maps).
> Why and evidence: [docs/ui/report-opus.md](../ui/report-opus.md) (audit 2026-12-08, v0.526.0).
> Related: [overlay-and-ui-parity.md](overlay-and-ui-parity.md) (overlay colours across editor,
> emulator, recomp, Lua): its token manifest comes from the same roles.
> Status key: 🔴 bug · 🟡 to do · 🟢 designed, not built · ❓ needs the owner's decision

## 0. Decisions first (report §6)

- ❓ Panel name instead of "Memory Radar" / "Radar: <scope>"
- ❓ Tab names: Scaling → Damage? RNG → Odds? Docs as a tab or as popovers?
- ❓ Emoji or codicons in the tab strip
- ❓ Map editor follows the light theme, or stays a dark canvas
- ❓ Emulator quick menu: retro OSD on shared tokens, or a normal panel
- ❓ Memory grid: dense variant allowed below the 10 px minimum?

## 1. AI files (before any code; report §5)

- 🟡 Skill `ui-kit`: tokens, components, highlight model, popover rule, glossary, how to add a tab, how to check it
- 🟡 `src/core/webview/AGENTS.md` (missing today)
- 🟡 `feature-validation` §2 and `webview-dom-safety`: point to `ui-kit`; dark + light + no-ROM screenshots count as "checked"
- 🟡 `AGENTS.md` §0.7 and §3, `src/games/evermore/AGENTS.md`, each tab's AGENTS.md: "layout and domain tokens only"
- 🟡 `npm run check:ui`: ratchet on hex literals, `!important`, inline colour `style=`, off-scale font sizes (baseline may only fall)
- 🟡 `tools/ui/shoot.mts`: every tab in dark, light and without a ROM, into a folder outside the repo

## 2. Shared code (`src/core/webview/ui/`; report §4)

- 🟢 `tokens.css`: `--ui-*` from `--vscode-*`, light and high-contrast overrides, core roles `--ui-role-*`
- 🟢 Alias the four copies (`--scr`, `--mu`, `--rom`, `--ppu`) and `--rg-*` to `--ui-*`, then remove them
- 🟢 `base.css`: one body font, type scale 10/11/12/14/16, headings, focus ring, tables, scrollbars
- 🟢 `components.css` + `ui.ts`: page header, segmented, toggle chip, button (primary/secondary/ghost/icon), field/select, rail list, key-value grid, badge, legend, empty/loading/no-ROM state
- 🟢 One popover / rich tooltip runtime; drop the second `.evs-rich-tooltip` copy, `dat-tip`, `mu-tip`, `rg-status-tip`
- 🟢 Highlight classes `is-hover/sel/linked/current/changed/err/warn/guess` instead of 14 names
- 🟢 Tab table (id, label, icon, tooltip, order) instead of the string list in `render-radar.ts`
- 🟢 `glossary.ts`: one name and one line of help per shared concept
- 🟢 Per-game domain tokens: `src/games/<game>/webview/tokens.css` (step-on, B-trigger, exit … one colour each)

## 3. Tabs onto the shared layer (report §3.11, order of §7)

- 🟡 Scripts, Data, Code (closest to the target)
- 🟡 Routes, Forest, Music
- 🟡 World: header in one row (overflow `⋯` for kinds, bundle, debug counts); legend into a popover
- 🟡 Scaling: restructure (no duplicated paragraph, no full-width controls), not only re-skin
- 🟡 Docs, RNG: restructure; Docs' content as popovers where it explains another tab
- 🟡 Memory (WRAM, Bus): readable sizes, chips from the kit, region colours from the categorical palette
- 🟡 Characters: shared tabs and buttons; primary blue only for the main action
- 🟡 Maps editor and Mana/Terranigma Maps: `--rg-*` → `--ui-*`, light theme
- 🟡 Emulator: ROM picker, bottom bar, CDL/TAS floats on the tokens

## 4. Bugs and quick wins

- 🔴 VRAM without a ROM draws placeholder tiles that look like data: show the empty state
- 🔴 Scaling prints its long note twice (top and bottom)
- 🟡 11 wordings of "no ROM" → one empty-state component with a Switch ROM button
- 🟡 Step-on, B-trigger and exit have 3–4 colours each across tabs → one per game
- 🟡 Scripts' "Maps" and "Music" views repeat tab names
- 🟡 Truncated names (World list, Data list) without a tooltip
- 🟡 `:focus-visible` on every control (2 rules today)
- 🟡 Long explanations → ⓘ popovers (World legend, Forest "How the game stores it", Music, Data, Routes header, VRAM properties)

## 5. Motion (last; report §4.8)

- 🟢 Pane fade on tab/view switch, popover fade, selection ease, `ui-flash` for jump targets, loading shimmer, zoom-to-fit on selection; all off under reduced motion
