# Script Block Detection

How Everscript classifies room scripts and groups decoded instructions into readable semantic blocks in the **Scripts** tab (`src/games/evermore/script-model/` and `src/games/evermore/scripts-tab/`).

---

## 1. Design Principles

Script analysis serves two different consumers, and mixing their needs into one noisy UI was the main reason earlier block output was hard to read:

1. **Human script reading (Scripts tab)** — When inspecting a room's enter script or a trigger, you want to know **what kind of script or section** you are looking at: *Room initialization*, *Room arrival*, *Exit room*, *Boss script*, *Cutscene*, *Dialog*, *Loot*, *Shop / trade*, *Save point*, *Debug*, or *Loop* (unmatched routine lines stay unmarked rather than emitting noise banners).
2. **Door-randomizer extraction (`exit-blocks.ts`)** — When decomposing an exit trigger for shuffling, the randomizer needs to know *exactly* which lines perform departure/destination setup vs. unrelated source-room work (`object[3] = 1`, `sound()`, `sleep()`).

**Core rule:** Keep the visual block model focused on **high-level script-kind blocks**. Absorb routine micro-operations (`object[]` writes, enemy/NPC `spawn()` calls, single entry guards, scratch writes, and bare `freeze()`) into their enclosing block, while keeping door-randomizer line partitioning (`extractExitLogic`) intact under the hood.

---

## 2. Two-Layer Classification Model

### Layer 1 — Whole-Script Purpose (`classify.ts`)

`classifyRomScript` / `classifyInstructions` inspects decoded instructions, control-flow paths (`paths.ts`), transitions (`doors.ts`), and loot (`loot.ts`) to assign one of 15 `ScriptReason` labels (`REASON_LABELS` in `line-usage.ts`):

| Group | `ScriptReason` values | Primary evidence |
|---|---|---|
| **Room setup** | `enter`, `enter_redirect` | Enter script (`meta.kind === 'enter'`), or enter script that reaches `0x22` (`load_map`) |
| **Exits** | `exit_door`, `exit_conditional`, `exit_special`, `cutscene_transition` | `load_map` (`0x22`), `restart_room_at` (`0x21`), or `mode7` (`0x99`); distinguished by B-trigger, multi-target/selector guards, or cutscene/dialog/spawn preamble |
| **Pickups** | `loot_sniff`, `loot_container` | Calls global `0x39` (`LOOT_NATURE`) or `0x3A`/`0x3B` (gourd/pot/chest shared drivers) |
| **Events & UI** | `cutscene`, `dialog`, `shop_or_trade`, `save_point` | Cutscene lock (`0x81`)/actors/movement, text globals/opcodes, shop/currency/`MARKET_ITEM_ID`, or save menu (`0x8C`/globals `0x4D`–`0x4F`) |
| **State & fallback** | `puzzle_or_switch`, `noop`, `other` | Object/save-WRAM/combat mutations without higher-priority signals, bare `return`, or unmatched |

### Layer 2 — High-Level Semantic Blocks (`blocks.ts`)

`segmentMergedScript` (for merged listings with inlined local calls and async threads) and `segmentInstructions` (for flat instruction rows) group instructions into **11 `SectionKind` block types** (lines that do not match a specific block kind remain unmarked):

| `SectionKind` | Title | Detection Signals | Typical Role |
|---|---|---|---|
| `room_init` | `Room initialization` | Contiguous room-setup runs on `enter` scripts (camera bounds, invariants, handshakes, music/volume, `object[]` setup, regular `spawn()`, `IN_ANIMATION`/`CHANGE_MUSIC`/`FADE_IN` guards) | Owns room setup while nesting only `debug` |
| `enter` | `Room arrival` | Branch (`if` / `else if`) testing arrival selector (`ARRIVAL_COND_RE`: `WW_LANDING_*`, `WINDWALKER_LOCATION`, `DOORWAY_ARRIVAL`, `CASTLE_DOORWAY_ARRIVAL`, `DUCT_EXIT_ARRIVAL`, `HUT_HOUSE_TO_ENTER`, `CAVE_ENTRANCE`, `CAVE_EXIT`, `PIPE_DEST`, `DUCT_SECTOR`, `DUCT_ENTRANCE_SECTOR`, `PYRAMID_ENTRANCE_SECTOR`, `WARP_RETURN`) whose body places objects, spawns, cutscenes, or dialog without `load_map` | Per-entrance or per-landing setup (top-level `depth = 0`) |
| `exit_room` | `Exit room` | Anchored on `0x22` (`load_map`) or `0x21` (`restart_room_at`), pulling **only** contiguous `isExitPrepOnly` lines (next-room selectors, handshakes, `PREPARE_*`, `FADE_OUT_STOP_MUSIC`) and trailing `return` | Minimal next-room prep + `load_map`; holds `ExitSectionMeta` for door randomizer |
| `boss` | `Boss script` | `0x3F` (`attach_script`) hooking `DAMAGE` (`$0100`) or `DEATH` (`$0200`) onto a spawned entity (`isBossAttachScript`, excluding player/room hooks) | Boss setup/encounter scripts (top-level `depth = 0`, outside `room_init`) |
| `cutscene` | `Cutscene` | `0x81` (`cutscene_lock`), movement/animation opcodes (`0x6C`–`0x79`, `0x62`, `0x9D`), fade/tint (`0x26`, `0x90`, `0x91`, `0x97` `color_filter`), non-boss spawn/lifecycle (`0x3C`, `0x9B` `destroy`, `0xA2`, `0xBA`, `0xC2`, `SPAWN_PARAM_CELLS`: `$7E:2533`), scripted camera/transit writes (`SCENE_CAMERA_CELLS`: `$7E:242B`, `$7E:242D`, `$7E:242F`, `$7E:24A1`, `$7E:24A3`); absorbs adjacent `dialog` lines and `wait`/`sleep`/`yield`/`freeze`/`unfreeze`/`audio` bridges | Scripted actor movement, camera pans, animations, and scene sequences (top-level `depth = 0`) |
| `dialog` | `Dialog` | Text opcodes (`0x50`–`0x5B`) or textbox globals (`TEXTBOX_GLOBALS`) without cutscene motion | Standalone NPC/sign/flavor text |
| `loot` | `Loot` | Loot mailbox writes (`LOOT_CELLS`) + shared sniff (`0x39`) or container (`0x3A`/`0x3B`) driver call | Sniff spots, gourds, pots, chests |
| `shop` | `Shop / trade` | Shop opcodes (`0x88`–`0x8A`), currency opcodes, `MARKET_ITEM_ID` (`$7E:2463`), or `SHOP_GLOBALS` | Shops, alchemy trades, market vendors |
| `save_point` | `Save point` | `0x8C` (`save_menu`) or `SAVE_GLOBALS` (`0x4D`–`0x4F`) | Inn/alchemist save prompts |
| `debug` | `Debug` | Conditional branch testing `DEBUG` flag (`$7E:22EB` bit 3, `isDebugBranch`) | Developer-only warp/test branches (nests inside `room_init`) |
| `loop` | `Loop` | `while (...)` loops or branches wrapping only a loop + glue | Ongoing per-frame room/boss/AI loops (kept at `depth = 0`) |

---

## 3. Anti-Fragmentation & Scoping Rules

To keep listings scannable and reflect what each section of an enter or trigger script actually is:

- **No micro-blocks for objects, enemy spawns, guards, or state writes.**
  Routine `object[i] = ...`, regular `spawn(...)`, single entry guards (`if (!IN_ANIMATION)`), scratch writes, and bare `freeze(...)` stay absorbed into their enclosing block (`room_init`, `enter`, `boss`, or `cutscene`) rather than spawning standalone `Objects` or `Spawns` banners.
- **Bare `freeze()` and `mode7_scene` (`0x99`) are not standalone triggers.**
  Freeze opcodes (`0x2A`–`0x2D`, `0xBC`–`0xC1`) and `mode7_scene` (`0x99`) are excluded from standalone `hasCutscene` and `isLoadMapLine`, so `freeze(active()); object[3] = 1;` before a door does not falsely announce a cutscene and `mode7_scene` before `load_map` does not emit a duplicate `Exit room` block.
- **Minimal `Exit room` blocks & open-call splitting.**
  `exit_room` pulls **only** contiguous `isExitPrepOnly` lines (`departure`, `destination_prep`, `handshake`) + `load_map` (+ trailing `return`), keeping source-room door animations, state writes, and cutscenes outside `Exit room`. Open (unfolded) local `call` blocks are parsed recursively in `block-units.ts` so mixed helpers (such as `call $98:e45d` in room `0x0D`) split cleanly into `Cutscene` + minimal `Exit room`.
- **Adjacent sibling coalescing (`coalesceSiblings`).**
  Contiguous sibling blocks at the same scope (`(parentRef, depth)`) with compatible conditions (`!prev.condition || !d.condition || prev.condition === d.condition`) and no intervening parent code merge automatically:
  - `cutscene` + `cutscene`, `cutscene` + `dialog`, `dialog` + `cutscene` → single `Cutscene` block
  - `boss` + `boss` → single `Boss script` block
  - `dialog` + `dialog`, `debug` + `debug` → single merged block
- **`Room initialization` owns only setup; cutscenes, boss scripts, exits, arrivals, and loops stay top-level.**
  In an enter script, `room_init` wraps only contiguous room-initialization runs (nesting `debug` at `depth = 1`). Whenever a `cutscene`, `boss`, `enter` (arrival), `exit_room`, or `loop` occurs—even mid-enter-script—it is emitted at top level (`depth = 0`).
- **Keep `if / else if / else` chains intact (`isElseBranch`).**
  When a `Cutscene`, `Boss script`, `Room arrival`, or `Exit room` block begins on an `else if` or `else` branch (such as `} else if (INSIDE_OUTRO) {`), its banner starts on the **first body line** inside the branch so the `} else if (...) {` header stays visually attached to its preceding `if`.
- **Absorb leading glue/prep before branches and recognize dialog/Windwalker ops.**
  Leading `flow`/`audio`/`departure`/`handshake` lines before an `if` branch (`carryGlue`) attach to that branch when it emits a block (and only attach to `exit_room` when `isExitPrepOnly`); unattached glue and unmatched fallback lines stay unmarked. Dialog helpers (`OPEN_MESSAGE_BOX`, `NPC_DIALOGUE_START`/`STOP`, `DIALOGUE_SELECTION` `$7E:2545`, `dialogue_next` `0x80`) classify as `dialog`, and Windwalker landing/flight cells (`WINDWALKER_LOCATION` `$7E:237B`, `WINDWALKER_LOCATION_HELPER` `$7E:237D`, `WW_LANDING_SET_BEFORE_LOADING_FIRE_PIT_FROM_OW` `$7E:22E5:3`) classify as transition handshakes (`destination_prep` inside `exit_room`).

---

## 4. Door-Randomizer Exit Extraction Under the Hood (`exit-blocks.ts`)

Even though `exit_room` displays as **one minimal block** in the Scripts tab, `computeExitLogic` and `extractExitLogic` partition transition logic (`departureLines`, `destinationPrepLines`, `exitLines`) from any excluded source-room lines (`excludedLines`, `excludedKinds`):

- **`departureLines` / `departureAddrs`**: `FADE_OUT_STOP_MUSIC`, `PREPARE_ROOM_CHANGE_*`, fade-out (`0x27`), music stop (`0x59`), `CHANGE_MUSIC` writes.
- **`destinationPrepLines` / `destinationPrepAddrs`**: `load_map` (`0x22`), destination selectors (`HUT_HOUSE_TO_ENTER`, `CAVE_ENTRANCE_ID`, `WINDWALKER_LOCATION`, `WINDWALKER_LOCATION_HELPER`, etc.), and transition handshakes (`IN_ANIMATION`, `TRANSITION_ENTER_DIRECTION`, `DOORWAY_ARRIVAL`, `CASTLE_DOORWAY_ARRIVAL`, `WW_LANDING_SET_BEFORE_LOADING_FIRE_PIT_FROM_OW`).
- **`exitLines` / `exitAddrs`**: union of `departureLines` + `destinationPrepLines`.
- **`excludedLines` / `excludedAddrs` / `excludedKinds`**: non-transition lines when a conditional exit wraps source-room work (`objects`, `state`, `scene`, `debug`, `spawns`, `dialog`).

### Real ROM Walkthrough Examples

| Room / Script | Behavior | High-Level Blocks |
|---|---|---|
| **`0x04` Crustacia > fire pit** (`enter`) | Setup, landing branch, `FADE_IN`, Windwalker cutscene | `Room initialization` → `Room arrival` (`WW_LANDING_*`) → `Room initialization` → `Cutscene` (`WINDWALKER_UNLOCKED`) |
| **`0x04` Crustacia > fire pit** (`step:1`) | Takeoff cutscene, destination menu, Mode 7 flight | Clean `Cutscene` + minimal `Exit room` blocks (`WINDWALKER_LOCATION_HELPER` inside `exit_room`; zero stray splits) |
| **`0x18` Thraxx's chamber** (`enter`) | Setup + `Debug`, Thraxx boss hooks, showcase, boss loops | `Room initialization` (nesting `Debug`) → `Boss script` → `Cutscene` (`RUNNING_SHOWCASE`) → 2× `Loop · boss script` (all non-init blocks top-level) |
| **`0x26` Jungle > west** (`enter`) | Setup + camera pan cutscene (`$94E5CA..$94E5E1`) | `Room initialization` → top-level `Cutscene` (7 ins: `walk_by`, `CAMERA_PAN_*`, `wait`, `unfreeze`) |
| **`0x36` Fire pits > both pits** (`enter`) | Setup + `Debug`, `INSIDE_OUTRO` cutscenes, `mode7_scene` + `load_map` | `Room initialization` (nesting `Debug`) → top-level `Cutscene` / `Room arrival` / minimal `Exit room` (single 2-ins Nobilia exit; `mode7_scene` prep stays unmarked and not duplicated) |
| **`0x38` Jungle > south** (`enter`) | Setup + `RUNNING_SHOWCASE` + planetfall | `Room initialization` → top-level `Cutscene` (`RUNNING_SHOWCASE`) → top-level `Cutscene` (`!<0x22ab, 0x40>`) |
| **`0x0D` Ebon Keep** (`enter` & `step:3`) | Open `call $98:e45d` cutscene + exit; `object[5]=1` + `load_map` | `0x0D enter` splits `call $98:e45d` into `Cutscene` + minimal `Exit room`; `0x0D step:3` yields minimal 3-ins `Exit room` |
| **`0x7B` Ebon Keep** (`step:4`) | `object[3]=1` door open + `PREPARE` + `HUT_HOUSE_TO_ENTER` + `load_map` | Unmarked door object animation → minimal 3-ins `Exit room` |
| **`0x33` Strong Heart's hut** (`enter` / `step:0`) | Room setup / clean exit | 1 `Room initialization` / 1 `Exit room` (`✓ clean split`) |
| **`0x34` Strong Heart's hut > inside** (`step:0`) | `music_volume(100%)` before `FADE_OUT_STOP_MUSIC` + `PREPARE` + `load_map` | Unmarked `music_volume(100%)` → minimal 3-ins `Exit room` |

---

## 5. Scripts Tab Presentation (`scripts-usage.dom.ts`, `scripts-tab.css`)

- **Top `Exit` chip row (`X0`, `X1`, …)**: rendered right below `Entrance` in `scripts-room.js`, listing every outgoing `load_map` transition from `Enter`, `Step-on`, and `B-trigger` scripts; clicking an `Exit` chip opens its script (unfolding any enclosing call if needed) and flashes the `load_map` row.
- **Summary bar (`classificationHtml`)**: shows the inferred script reason pill (`Room enter`, `Exit door`, `Sniff spot`, etc.), essential guards (`boy-only`/`dog-only`, `taken: ...`), one compact audit pill (`✓ clean split` / `⚠ N unknown` or `✓ invariants ok` / `⚠ N missing invariants`), and clickable jump buttons when a script has multiple blocks. Detailed evidence, confidence, and selector/flag lists live in hover tooltips.
- **Single-line section headers (`sectionHeaderHtml`)**: each block banner renders on one horizontal line (`<div class="scr-sec-row">`) with icon (prefixed with `↳` when nested inside a parent), block title, optional truncated condition chip (max 34 chars, full expression on hover), optional `✓`/`⚠ N` exit indicator, and right-aligned instruction count. Verbose metadata (`own / total ins`, `contains`, `reads`, `missing`, `exit logic` ratios) is kept in the row's `title` tooltip so it never wraps or repeats the top bar.
- **Unbroken nested rails**: block-covered rows share uniform left padding on `td.scr-a` (no address column jitter); top-level rows draw a 2 px outer rail, while nested headers and rows (`Debug` or `Cutscene` inside `Room initialization`) keep the parent's continuous outer 2 px border and draw the nested block's stripe alongside it via `box-shadow`.

---

## 6. Architecture & CLI Reference

```mermaid
flowchart LR
    VM["script-vm<br/>(decodeAt, facts, walk)"] --> CLS["classify.ts &<br/>transition-audit.ts"]
    VM --> LU["line-usage.ts<br/>(per-instruction category)"]
    CLS --> BU["block-units.ts<br/>(MergedLine tree & Signals)"]
    LU --> BU
    BU --> BLK["blocks.ts<br/>(segmentMergedScript,<br/>segmentInstructions)"]
    BLK --> EX["exit-blocks.ts<br/>(extractExitLogic)"]
    BLK --> UI["scripts-tab<br/>(classification.ts &<br/>scripts-usage.dom.ts)"]
    BLK --> CLI["tools/script-classify/audit.mts<br/>(npm run script:classify -- --blocks)"]
```

Inspect block segmentation from the CLI on any room(s):

```sh
npm run script:classify -- --room 04,18,25,33,7b,0d --blocks
```

For the full-ROM (127-room) block-detection evaluation and door-randomizer readiness scorecard, see [`../plans/door-randomizer-progress.md`](../plans/door-randomizer-progress.md).
