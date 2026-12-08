# UI report: how every tab looks today, and one shared UI layer

> Audit date 2026-12-08 (v0.526.0). Scope: every webview page of the extension: the Memory Radar
> panel and its 13 tabs, the emulator panel, the Mana and Terranigma Maps panels, the ROMs panel.
> Goal: the input for **one shared UI layer** (tokens + components + naming + highlight rules) that
> every tab uses, and for the AI files that keep new work on it.
> The work list is [docs/todo/ui-unification.md](../todo/ui-unification.md).

---

## 1. Summary

The extension has grown about four visual styles, one per period of work. Each is fine on its own,
but side by side, tab to tab, they read as four tools:

| Style | Where | Font | Colours | Recognise it by |
|---|---|---|---|---|
| **S0: dense debug** | Memory (WRAM/Bus/ROM grids), Scaling, Docs, RNG, the Rooms detail tables in `shared.css` | monospace 7–11 px | hard-coded hex (`#1c1c1c`, `#388bfd` …), opacity for hierarchy | uppercase 9 px headings at 32 % opacity, rounded "pill" toggles that fade to 30 % when off |
| **S1: map editor design** | Maps (Rooms) editor, Mana / Terranigma Maps (`src/core/map-editor/`) | UI font + mono for numbers | `--rg-*` tokens in fixed dark `oklch()` values | segmented pills, floating tool pill, card canvas, dark even in a light VS Code theme |
| **S2: theme-following panes** | Scripts, Data, Routes, World, Forest, Code, Music, ROM, VRAM/OAM/CGRAM | UI font 12–14 px + editor mono | VS Code theme variables with dark fallbacks, re-aliased per tab (`--scr-*`, `--mu-*`, `--rom-*`, `--ppu-*`) | title + segmented control + filter in a header row, three columns (list · detail · picture) |
| **S3: retro OSD** | Emulator quick menu, ROM picker overlay, emulator bottom bar | monospace | hard-coded near-black (`#0f0f11`, `#141414`) | game-menu rows with a `>` cursor and `< OFF >` steppers |

S2 is the closest to the goal: it follows the user's theme and has a repeatable page layout. S1 has
the most finished components (the redesign: `docs/map-editor-redesign-plan.md`) and the only real
token set. The shared layer should take **S2's theme-following and layout** and **S1's components**,
then move S0 onto them. S3 may keep a game-like look on purpose, but on the same tokens.

Headline numbers (all CSS under `src/`, 42 files, without the emulator core's own docs):

| Measure | Count | Why it matters |
|---|---|---|
| Hex colour literals | **1,263** (369 distinct) | the same "blue", "border", "dim" typed 20 different ways |
| `rgb()/rgba()` literals | 343 | |
| `var(--vscode-*)` uses | 320 | only S2 and the ROMs panel follow the theme |
| Token prefixes that alias the *same* VS Code variables | 4 (`--scr`, `--mu`, `--rom`, `--ppu`) | four copies of `line / dim / card / mono` |
| Separate token systems | 2 (`--rg-*`, the four above) + none in `shared.css` | |
| Distinct `font-size` values | **22** (7 px … 16 px, incl. 9.5, 10.5, 11.5, 12.5) | no type scale |
| Distinct `border-radius` values | 12 | |
| Button / chip / toggle / segment class families | **~140 classes** across 25 prefixes | the same toggle built ~10 times |
| Names for "this one is active/selected" | **14** (`.on .sel .selected .active .scr-on .rsel .hi .sel-row .tab-active .sc-active .mem-sub-on .hi-row .doc-btn-active .chi`) | no shared highlight model |
| Native `title=` tooltips | 494 | plain text, delay, cannot hold a picture or a link |
| Custom tooltip styles | 5 (`evs-rich-tooltip` *twice*, `dat-tip`, `mu-tip`, `rg-status-tip`) | |
| Wordings of "no ROM" | **11** | |
| Rules for a light theme / high contrast | 1 / 0 | S0, S1, S3 are dark islands in a light theme |
| `:focus-visible` rules | 2 | keyboard focus is mostly invisible |
| `!important` | 161 | layering fights between shared and tab CSS |
| Inline `style="…"` in webview code | ~200, plus ~300 hex colours in TS/JS | colours that no stylesheet can theme |

Reproduce: `find src -name '*.css' -not -path '*/doc/*' | xargs cat | grep -oE '#[0-9a-fA-F]{3,8}\b' | wc -l`
(and the same pipe with the other patterns). Screenshots for this report were taken locally (the DOM
tests' `*_TAB_SHOT=<dir>` and a scratch script that clicks every radar tab in a dark theme). They are
**not** checked in: they show ROM content (AGENTS.md §0.1).

---

## 2. Surfaces

| Surface (user-visible name) | Internal id / folder | Style | Opened by |
|---|---|---|---|
| Panel "Radar: <scope>" | `everscriptRadar`, `src/games/evermore/memory/render-radar.ts` | — | "Everscript: Open Memory Radar" |
| ⚡ Memory (Bus · WRAM · ROM · VRAM · OAM · CGRAM) | `radar`, `memory/`, `rom/` | S0 (WRAM, Bus), S2 (ROM, PPU) | tab |
| 🗺 Maps | `rooms`, `rooms/` + `core/map-editor/` | S1 (+ S0 tables) | tab |
| 👾 Characters | `sprites`, `sprites/` | own (S2 colours, S0 fonts) | tab |
| ⚔️ Scaling | `scaling`, `scaling/` | S0 | tab |
| 📚 Docs | `docs`, `docs-tab/` | S0 | tab |
| 🎲 RNG | `rng`, `docs-tab/` | S0 | tab |
| 🎵 Music | `music`, `music/` | S2 (`--mu`) | tab |
| 📜 Scripts (Everscript · Maps · Animations · Music) | `scripts`, `scripts-tab/` | S2 (`--scr`) | tab |
| 🗃 Data (Tables · Enums · Palettes) | `data`, `data-tab/` | S2 | tab |
| 🧭 Routes | `routes`, `routes/` | S2 | tab |
| 🌐 World (+ Door Randomizer bar) | `world`, `world-tab/` | S2, densest | tab |
| 🌲 Forest ("Dark Forest") | `forest`, `dark-forest/` | S2 | tab |
| 🧩 Code | `code`, `code-tab/` | S2 | tab |
| Emulator panel (screen, quick menu, ROM picker, bottom bar, CDL, TAS) | `everscriptEmulator`, `core/emulator/webview/`, `games/evermore/emulator/webview/` | S3 | "Open Emulator Panel" |
| "Secret of Mana — Maps", "Terranigma — Maps" | `games/mana/maps/`, `games/terra/maps/` | S1 | game view |
| "ROMs" | `core/roms/webview/` | theme vars (good) | "Switch ROM" |
| "soe:// Check" | `resources/check-panel.ts` | — | "Check soe:// Resources" |

---

## 3. Findings

### 3.1 Colour: one concept, many colours

The same game concept has a different colour in each tab, so learning a colour in one tab does not
help in the next:

| Concept | Colours in use |
|---|---|
| Step-on trigger | `#ff69b4` (shared.css, World), `#ff4fd8` (Scripts, Routes), `oklch(72% .19 350)` (map editor), `#69f` (emulator bottom panel) |
| B-trigger (talk/inspect) | `#ffcc00` (map editor legacy, World), `#ddaa00` (Rooms tables), `#ffd84f` (Scripts, Routes), `oklch(80% .17 95)` (map editor) |
| Exit / room link | `#d2a8ff` purple (Rooms), `#94a3b8` slate (Scripts, World), `#e05aa0` pink (Terranigma), `#ffd84a` yellow (Mana) |
| Selected row | yellow `rgba(255,200,50,.08)` (Memory), blue `rgba(56,139,253,.18)` (Room tree), orange `rgba(255,165,0,.12)` (room tables), theme selection (S2) |
| Selected thing on a map | `orange` stroke (Rooms SVG), `#58a6ff` (objects), `#e3b341` (tile sheet), VS Code focus blue (S2) |
| "Active" button | green (`.doc-btn-active` in Docs), indigo (`.sc-active` in Scaling), VS Code button blue (Characters), secondary grey (S2 segments), accent-soft (S1) |
| Warning / review | `#ffd580`, `#e3b341`, `#ffb454`, `#ffa94d`, `oklch(78% .14 80)`, `--vscode-editorWarning-foreground` |

`docs/todo/overlay-and-ui-parity.md` already wants one colour table for the overlays (editor,
emulator, recomp, Lua). This report extends that to the whole UI; the two should share one token file.

**Light theme.** Only S2 and the ROMs panel follow it. In a light theme, S0 tabs keep `#1c1c1c`
borders and `#101010` table heads, S1 stays a dark oklch block, and S2's own fallbacks make the
"Generate / Play / Fit / Export JSON / Prev / Next" buttons black blocks on white (seen in World,
Forest and Routes screenshots, which render without a theme). High contrast: no rule at all.

### 3.2 Type

- **22 font sizes**, from 7 px (WRAM row labels) to 16 px; half-pixel steps (9.5, 10.5, 11.5, 12.5).
  S0 text at 7–9 px with 0.2–0.4 opacity is below a comfortable reading contrast.
- **Two body fonts.** `shared.css` sets the whole radar in monospace 11 px; S2 panes reset to the UI
  font at 12–13 px. So the **tab strip itself is monospace 10 px** while the pages under it are
  sans-serif. Characters mixes both inside one page (monospace bold "#-- Select a character" beside
  sans-serif side tabs).
- Monospace should mean "this is an address, a byte, code or a number column", not "this is the
  old part of the UI".
- Headings: S0 uses `9px uppercase .08em opacity .32`, S1 `10px uppercase .4px #999`, S2 `14px 600`
  for the page title and `11px uppercase dim` for sections. Three heading systems.

### 3.3 Controls (input elements)

The same control exists in many builds:

| Control | Builds of it |
|---|---|
| Toggle chip (filter on/off) | `.fb` (Memory, opacity .3 when off), `.rdf` (Rooms), `.mem-sub` (Memory sub-bar), `.rg-*` chips (map editor), World's dot chips (`● Doors 514`), Characters' boxed coloured labels, checkboxes in Scripts/Code/World/Forest |
| Segmented control | `.scr-seg` (S2), `.rg-seg`/pill (S1), `.doc-btn` row (Docs), `.sc-toggle-group` (Scaling), Characters' side tabs, Characters' facing grid, Music's `All/Recent/Atk/Loaded/Base` |
| Button | `.scr-btn`, `.mu-btn`, `.rng-sim-btn`, `.rg-pick-btn`, `.rg-zoom button`, `.menu-stepper-btn`, Characters' filled blue buttons, … (about 25 prefixes) |
| Text field | `.mem-search` (pill), `.scr` filter (dark box), Characters' search, Code's routine field, World's search, seed fields |
| Select | `.sc-sel`, `.rng-sel`, `.rr-palette select`, `.mu-src`, World's act select — five sizes, three paddings |
| Tabs | the radar tab strip (`.tab`, underline), Characters' right panel tabs (bold, underline), Memory's sub-bar (pills), S2's segmented "views" |

Concrete problems seen:

- **Filters are chips in one tab and checkboxes in the next** (Memory/Rooms/World chips vs Scripts/
  Code/Forest/World checkboxes; World uses both in one row).
- **Off state by opacity** (`.fb` at 30 %, `.rdf` at 35 %) reads as "disabled", not "off".
- **Primary action has no consistent look.** "Generate", "▶ Play", "Simulate 10,000×", "+ New Map",
  "Export JSON" are each styled differently; in World the primary ▶ Play looks like Fit/Export.
- **Strong blue for small toggles.** Characters fills the facing `S`, scale `3×` and `Default` with
  the VS Code primary button colour; elsewhere that colour means "the main action".
- **Disabled vs empty.** Forest's difficulty segment is faded when it does not apply; nothing says why.
- Header rows overflow into 2–3 rows on World (≈ 20 controls: seed bar, view segment, act select,
  search, zoom, export, 9 kind chips, a checkbox, "Bundle parallel", "Kinds ▾").

### 3.4 Highlight and selection

There is no shared model of hover, selected, focused, "current" (a playhead or a step), linked hover
(hovering a list row lights the map box), error, warning and guess. Each tab picks its own colour,
outline or brightness filter (`filter:brightness(1.8)`, `outline 1.5px rgba(255,255,255,.65)`,
`background rgba(…)`, `stroke:orange`). 14 class names for "active" (§1). Linked hover exists in
Rooms, Scripts, Routes and World but looks different in each.

### 3.5 Layout

- S2 pages share a good skeleton: **header row** (title · view segment · filter · right-aligned
  options) and **three columns** (list · detail · picture). S0 pages have none of it: Scaling stacks
  full-width selects and full-width "OFF" bars down the left; Docs is a button row and a page; RNG is
  a long column of cards; Memory is filter chips above a table.
- Empty space: Scaling, Docs, Memory/WRAM and Characters (no ROM) leave most of the panel empty while
  the controls are cramped into the top-left.
- Column widths, gutters and paddings differ per tab (list rail 200 px in Rooms, ~280 px in S2, 290 px
  in Characters).

### 3.6 Naming

| Shown to the user | Internal id | Folder | Page heading | Notes |
|---|---|---|---|---|
| Memory | `radar` | `memory/` | — | the panel is "Radar: f" and the command "Open Memory Radar", but it holds 13 tabs |
| Maps | `rooms` | `rooms/` | — | skill `rooms-tab`, CSS "Rooms panel"; Scripts also has a "Maps" view |
| Characters | `sprites` | `sprites/` | "Select a character" | |
| Scaling | `scaling` | `scaling/` | — | it is damage math; "Scaling" says little |
| Docs, RNG | `docs`, `rng` | both in `docs-tab/` | — | |
| Music | `music` | `music/` | — | Scripts also has a "Music" view (sequence bytes) |
| Data | `data` | `data-tab/` | "Data" | views Tables/Enums/Palettes; "Palettes" also in Memory › CGRAM and Characters |
| World | `world` | `world-tab/` | "World Map" + "Door Randomizer" | |
| Forest | `forest` | `dark-forest/` | "Dark Forest" | |
| Code | `code` | `code-tab/` | "Code" | |

Other naming issues:

- **Duplicate names for different things**: "Maps" (tab and Scripts view), "Music" (tab and Scripts
  view), "Palettes" (Data view, Characters tab, CGRAM), "Scripts" (tab, Characters' "Script" tab).
- **Case**: Title Case ("Selected Tile Properties", "Timeline View", "Door Randomizer") next to
  sentence case ("Sound effects", "Pseudo rooms", "hide unused args").
- **Emoji as tab icons** render in full colour on some systems and dimmed at 40 % on others; VS Code
  itself uses codicons. Only 3 of 13 tabs have a tooltip saying what they hold.
- **Jargon on the surface**: "Bundle parallel", "Intra-Room 252", "Exit Debug 264/232/198",
  "2 missing invariants", "boring", "alloc", "falloc", "ph" — fine for us, a barrier for anyone else;
  each needs a plain label plus a popover.
- The same idea worded several ways: "room" / "map" / "screen"; "B-trigger" / "B trigger" /
  "interact"; "Step-on" / "step trigger"; "Boy" / "Player"; "Dog" / "Companion" / "doggo".

### 3.7 Text on the surface vs. in popovers

Explanations are written out on the page where a popover would do:

- Scaling prints its long "★ = scalable …" paragraph **twice** (top and bottom).
- World ends in a two-line legend sentence ("Green=proven · Yellow=…"); Forest has a "How the game
  stores it" paragraph; Music and Data explain their method under the picture; Routes has a sentence
  in its header; the World side panel opens with "Click any room box…".
- VRAM's "Selected Tile Properties" repeats the SNES tile format on every view.

Each of these belongs behind an **ⓘ popover** on the heading it explains, or in a legend popover.
The page then shows names and numbers, and the popover gives the why, the evidence and the
`soe://` link (AGENTS.md §0.9 wants those links, and a popover is where they fit).

**Tooltips today**: 494 native `title=` (plain text only, slow, no links, no pictures) plus five
custom styles. `.evs-rich-tooltip` is defined twice (Characters and Scripts CSS) with the same rules.
The map editor shell has `tip:` fields on its typed buttons (`src/core/map-editor/shell/frame.ts`).

### 3.8 Empty, loading and missing-ROM states

- 11 wordings of "no ROM", e.g. "No Evermore ROM loaded.", "No Secret of Evermore ROM in the ROM
  library. Add your own with Everscript: Switch ROM.", "No ROM: no map.", "No ROM configured. Set …".
- Placement differs: centred faint monospace (Maps "Select a room"), centred bold (Characters), a
  boxed message at the bottom (Scaling), an inline line (Routes).
- No common loading look: "Loading…" text (Music), `rg-busy` pill (Rooms), nothing (others).
- **VRAM without a ROM draws placeholder tiles** (blue squares and orange dots) that look like real
  data. The `map-editor-rules` skill already forbids inventing data the ROM does not have; an empty
  state must look empty.

### 3.9 Motion

42 `transition` and 10 `animation` rules, all ad hoc (`.1s`, `.12s`, `1.2s`). There is one good,
reusable effect: `.sx-flash` (a jump target flashes yellow). There is no tab-switch fade, no popover
fade, no loading shimmer, and 3 `prefers-reduced-motion` rules.

### 3.10 Code-level causes

- `src/core/webview/` has **no `AGENTS.md`** although every page loads its CSS.
- `shared.css` (346 lines) is not shared: most of it is Memory and Rooms rules; `shared-tabs.css`
  holds Scaling, Docs and RNG. Page CSS that every tab needs (buttons, fields, headings) is missing.
- Colours in code: ~300 hex literals in webview TS/JS (World 61, Evermore emulator 45, Memory 37,
  ROM 36) and ~200 `style="…"` attributes. They cannot follow a theme.
- 161 `!important`, mostly to win against `shared.css`.
- The radar's tab strip is a string list in `render-radar.ts`; a tab's label, icon, tooltip and id
  are not declared in one place.

### 3.11 Per tab, the first things to fix

| Tab | Top issues |
|---|---|
| Memory | 7–9 px mono text at 20–40 % opacity; chip colours mean regions (temp/session/sram) but look like the same chips that mean "kind" elsewhere; sub-bar pills differ from S2 segments; empty WRAM table without a ROM |
| Maps | dark-only `--rg` tokens; rail headings in bold uppercase, unlike other rails; empty state is faint mono |
| Characters | own tab style on the right; filled primary blue on toggles; overlay labels as coloured boxes; mono title |
| Scaling | duplicated paragraph; full-width controls; "OFF" bars as wide as the panel; no-ROM box at the bottom |
| Docs | green active button found nowhere else; content in mono; could be a popover/side-sheet source instead of a tab |
| RNG | long uppercase mono tables; blue buttons unlike any other; cards use another radius/padding |
| Music | its own `--mu` tokens; tiny M/S buttons; "Sound effects" side panel looks like a separate app |
| Scripts | good S2 baseline; legend uses checkbox-looking squares that are not checkboxes; badge chips (E0, X0) have no tooltip legend |
| Data | good; tooltip style of its own (`dat-tip`) |
| Routes | kind tags (`start/loot/fight/exit`) coloured differently from the same concepts on maps; dark Prev/Next |
| World | most controls of any tab (3 header rows); mixed chips/checkbox/buttons; text legend in the footer; truncated room names with no tooltip |
| Forest | four control groups in one row; disabled difficulty without a reason; explanatory paragraph |
| Code | "←" back button looks disabled; callee chips use a third chip style |
| Emulator | S3 hard-coded near-black; fine as a game-style OSD, but the ROM picker and bottom bar should use the tokens |

---

## 4. The target: one shared UI layer

### 4.1 Principles (what "professional and similar" means here)

1. **Follows the VS Code theme**: dark, light and high contrast, through one token layer.
2. **Same thing, same look, same name**, in every tab and every game.
3. **Quiet by default**: names and numbers on the page; the explanation one hover or click away.
4. **Low barrier**: a page shows ≤ 1 header row of controls; rare options go to an overflow (`⋯`) menu.
   The design-mock lesson applies: restructure and remove, do not only recolour.
5. **Monospace only for data** (addresses, bytes, code, aligned number columns).
6. **Motion explains a change** (what appeared, what moved, what was jumped to); never decoration;
   off under `prefers-reduced-motion`.

### 4.2 Where the code lives

`src/core/webview/ui/` (game-neutral, no `vscode` import; AGENTS.md §0.4 and §0.6):

| File | Holds |
|---|---|
| `tokens.css` | every colour, size, radius, shadow, duration as `--ui-*`, mapped from `--vscode-*`; light/HC overrides via `body.vscode-light`, `body.vscode-high-contrast` |
| `base.css` | body font, headings scale, links, scrollbars, focus ring, tables |
| `components.css` | the components below, `ui-` classes only |
| `ui.ts` (page bundle) | typed builders that return markup (like `frame.ts`): `button()`, `segmented()`, `chip()`, `field()`, `select()`, `pageHeader()`, `emptyState()`, `badge()`, `legend()`, `kv()`; plus the one popover/tooltip runtime |
| `glossary.ts` | the canonical names of shared concepts (labels, short help, `soe://` link pattern) used by labels and popovers |

Game colours that mean game things (Evermore's step-on trigger, Mana's exit) are **domain tokens**
declared by each game in `src/games/<game>/webview/tokens.css` on top of core roles
(`--ui-role-trigger`, `--ui-role-interact`, `--ui-role-exit`, `--ui-role-entrance`, `--ui-role-object`,
`--ui-role-enemy`, `--ui-role-anim`). The map editor already has these roles in core
(`--rg-trigger-step` …); they move to `--ui-role-*` and `--rg-*` becomes an alias, then goes.
`overlay-tokens.json` from `overlay-and-ui-parity.md` is generated from the same table.

### 4.3 Tokens (first cut)

| Group | Tokens | Source |
|---|---|---|
| Surfaces | `--ui-bg`, `--ui-bg-raised` (cards, rails), `--ui-bg-float` (popovers), `--ui-bg-hover`, `--ui-bg-sel`, `--ui-bg-sel-quiet` | `editor-background`, `sideBar-background`, `editorWidget-background`, `list-hoverBackground`, `list-activeSelectionBackground`, `list-inactiveSelectionBackground` |
| Lines | `--ui-line`, `--ui-line-strong`, `--ui-focus` | `panel-border`, `widget-border`, `focusBorder` |
| Text | `--ui-fg`, `--ui-fg-dim`, `--ui-fg-faint`, `--ui-link` | `editor-foreground`, `descriptionForeground`, `disabledForeground`, `textLink-foreground` |
| Accent and status | `--ui-accent`, `--ui-ok`, `--ui-warn`, `--ui-err`, `--ui-info`, `--ui-guess` | `button-background`, `testing-iconPassed`, `editorWarning-foreground`, `editorError-foreground`, `editorInfo-foreground`, a purple of ours |
| Categorical | `--ui-cat-1 … 8` | one validated palette for kinds, voices, regions, legends (dark and light) |
| Type | `--ui-font`, `--ui-mono`, sizes `--ui-fs-xs 10px`, `-sm 11px`, `-md 12px`, `-lg 14px`, `-xl 16px` | `font-family`, `editor-font-family` |
| Shape | `--ui-r-sm 3px`, `--ui-r-md 6px`, `--ui-r-pill 999px`; spacing `--ui-s-1 … 6` (2,4,6,8,12,16) | |
| Motion | `--ui-t-fast 120ms`, `--ui-t-med 200ms`, `--ui-ease` | 0 under reduced motion |

Minimum text size 10 px; hierarchy by size and weight, not by opacity below 60 %.

### 4.4 Components

| Component | Replaces | Rule |
|---|---|---|
| Page header | `.scr-top`, `.mu-top`, `.head`, World's 3 rows | title · views (segmented) · search · spacer · options (`⋯` overflow) · primary action, one row |
| Segmented control | `.scr-seg`, `.rg` pill, `.doc-btn`, `.sc-toggle-group`, `.mem-sub` | picks one view or mode |
| Toggle chip | `.fb`, `.rdf`, World chips, Characters' overlay boxes, filter checkboxes | a filter/layer on or off; optional colour dot and count; off = outline, not faded |
| Button | ~25 button classes | `primary` (one per page), `secondary`, `ghost`, `icon`; disabled carries a reason in its tooltip |
| Field, select, number, seed | the five selects and five search fields | one height (24 px), one radius |
| Rail list | Rooms tree, S2 lists, Characters list, Code list | group heading, row with name + dim id on the right, selected = `--ui-bg-sel`; from the map editor's rail |
| Key-value grid | Routes "After step", Forest stats, World side panel, VRAM properties | dim key, value, optional badge |
| Badge / tag | `.chip`, `.enum-tag`, `.rte-kind`, `.pool-badge`, proof badges | small, outlined, role colour |
| Legend | map legends, chart legends, Music voices | swatch + name; click toggles the layer; its long text in a popover |
| Popover / rich tooltip | 494 `title=`, 5 tooltip styles | §4.6 |
| Empty / loading / no-ROM state | 11 wordings, VRAM placeholder | one component, one sentence, one action button (Switch ROM) |
| Tabs | radar strip, Characters' tabs | declared in one table (id, label, codicon, tooltip, order) |

### 4.5 Highlight model

| State | Look | Used for |
|---|---|---|
| hover | `--ui-bg-hover` / 1 px `--ui-line-strong` outline on map items | anything clickable |
| selected | `--ui-bg-sel` + `--ui-focus` left bar (rows) or 2 px outline (map items) | the thing the detail pane shows |
| linked | `--ui-bg-sel-quiet` / dashed outline | the same thing in the other pane (row ↔ map box) |
| current | `--ui-accent` bar or playhead | the running step, frame, note |
| focus (keyboard) | `:focus-visible` 1 px `--ui-focus` ring | every control |
| changed | `--ui-warn` dashed edge | edited, not saved |
| error / warn / guess | text or wavy underline in `--ui-err` / `--ui-warn` / `--ui-guess` + popover with the reason | checks, unverified facts |
| jump target | `.sx-flash` (kept, renamed `ui-flash`) | after a link or "go to" |

One set of classes (`is-hover`, `is-sel`, `is-linked`, `is-current`, `is-changed`, `is-err`, `is-warn`,
`is-guess`) replaces the 14 names.

### 4.6 Popovers: what goes on the page and what goes behind ⓘ

- **On the page:** names, numbers, the state the user is in, the one main action.
- **Hover tooltip (fast, plain):** what a control does, in one line.
- **Popover (on hover-intent or click, can hold links and pictures):** why, how it was found, the
  formula, the evidence, the `soe://` link, a thumbnail. Triggered by an ⓘ after a heading, by a
  legend swatch, by an underlined term, or by an address/flag/room name anywhere (the same
  hover card everywhere, filled from the VFS: AGENTS.md §0.9).
- One runtime: positions itself, one at a time, Esc closes, stays open while hovered, keyboard
  reachable. Replaces `.evs-rich-tooltip`, `dat-tip`, `mu-tip`, `rg-status-tip`, and long `title=`.

### 4.7 Naming

A glossary (`glossary.ts`, and a table in the `ui-kit` skill) with one name per concept, used in labels,
popovers, docs and skills. Proposals to decide (§6):

- Panel: "Memory Radar" → **"Evermore"** (the game view; its tabs are the features), title
  "Evermore — us".
- Tabs, sentence case, one word each, codicons: Memory · Maps · Characters · Scripts · Music · Data ·
  World · Routes · Forest · Code · Damage (was Scaling) · Odds (was RNG) · and Docs folded into the
  popovers of the tabs it explains.
- Scripts' views renamed so they do not repeat tabs: Everscript · Room scripts · Animations ·
  Sequences (was Music); "Maps" there → "Room scripts" or "By room".
- Concepts: room (not map/screen) for a place; map for the picture; step-on trigger; B-trigger;
  exit; arrival (entrance); object; Boy; Dog.
- Internal ids follow the label where cheap (`sprites` → `characters`, `rooms` → `maps`), else the
  tab table maps label ↔ id in one place.

### 4.8 Motion

- Tab and view switch: 120 ms fade of the pane.
- Popover: 120 ms fade + 4 px rise.
- Selection: 200 ms background ease; jump target: `ui-flash`.
- Loading: a shimmer on the box that is coming, not a blank pane.
- Map/graph: animated zoom to fit on selection (World, Routes) at 200 ms.
- All of it zero under `prefers-reduced-motion`.

---

## 5. AI files to prepare (before writing the shared code)

| File | Change |
|---|---|
| new skill `.agents/skills/ui-kit/SKILL.md` | the tokens, components, highlight model, popover rule, naming glossary, "no hex in tab CSS, no `style=` colours", how to add a tab (one entry in the tab table), how to check it (screenshots dark + light) |
| new `src/core/webview/AGENTS.md` | kind, owner, what may import it (every page), invariants (no game names, no `vscode`), tests |
| `.agents/skills/feature-validation/SKILL.md` §2 | point to `ui-kit`; "working" includes dark + light screenshots and the empty/no-ROM state |
| `.agents/skills/webview-dom-safety/SKILL.md` | the popover runtime and focus rules |
| `AGENTS.md` §0.7 and §3 | name the `ui-kit` skill |
| `src/games/evermore/AGENTS.md` and each tab's AGENTS.md | "uses `core/webview/ui`; owns only layout and domain tokens" |
| `docs/todo/overlay-and-ui-parity.md` | the overlay token manifest is generated from `ui/tokens` roles |
| new check `npm run check:ui` (`tools/check-ui.mts`) | a ratchet like `check:legal`: hex literals, `!important`, inline colour `style=` and font sizes outside tokens per file, against a baseline that may only fall |
| new tool `tools/ui/shoot.mts` | screenshots of every tab (dark, light, no ROM) into a folder outside the repo, for reviews like this one |

`npm run check:ai-context` limits apply: keep the skill short and link this report for the why.

---

## 6. Decisions for the owner

1. Is "Evermore" (or another name) the panel's name instead of "Memory Radar"?
2. Rename Scaling → Damage, RNG → Odds; fold Docs into popovers, or keep Docs as a tab?
3. Emoji or codicons in the tab strip?
4. Does the map editor follow the VS Code theme (light too), or stay dark as a canvas tool?
5. Does the emulator's quick menu keep its retro OSD look (on the shared tokens), or become a
   normal panel?
6. Density: is the 12 px UI / 10 px minimum acceptable for Memory's grid, or does Memory keep a
   "dense" variant?
7. Order of migration (§7) and whether S0 tabs are restructured (layout) or only re-skinned first.

---

## 7. Migration order

1. **Tokens and base** (`ui/tokens.css`, `base.css`), aliases from `--scr/--mu/--rom/--ppu/--rg` to
   `--ui-*`; no visual change in S2. `check:ui` with today's baseline.
2. **Components** from the S1 shell and S2 panes; tab table; popover runtime; empty state.
3. **S2 tabs** onto the components (Scripts, Data, Code first, then Routes, Forest, Music, World with
   its header cut to one row).
4. **S0 tabs** restructured (Scaling, Docs, RNG, Memory), not only re-skinned.
5. **S1** map editor tokens → `--ui-role-*`; light theme.
6. **S3** emulator chrome on the tokens.
7. Naming pass from the glossary; popovers replace the long texts; motion last.
