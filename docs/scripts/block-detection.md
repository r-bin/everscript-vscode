# Script Block Detection

How Everscript classifies room scripts and groups decoded instructions into readable semantic blocks in the **Scripts** tab (`src/games/evermore/script-model/` and `src/games/evermore/scripts-tab/`).

---

## 1. Design Principles

Script analysis serves two different consumers, and mixing their needs into one noisy UI was the main reason earlier block output was hard to read:

1. **Human script reading (Scripts tab)** — When inspecting a room's enter script or a trigger, you want to know **what kind of script or section** you are looking at: *Room initialization*, *Room arrival*, *Exit room*, *Cutscene*, *Dialog*, *Loot*, *Shop / trade*, *Save point*, *Debug*, *Loop*, or *Switch / puzzle*.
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

`segmentMergedScript` (for merged listings with inlined local calls and async threads) and `segmentInstructions` (for flat instruction rows) group instructions into **11 `SectionKind` block types**:

| `SectionKind` | Title | Detection Signals | Typical Role |
|---|---|---|---|
| `room_init` | `Room initialization` | Top-level container on `enter` scripts before trailing `loop`/`thread` units when camera, invariant, handshake, setup, debug, object, spawn, or arrival signals appear | Owns room setup while nesting major embedded blocks |
| `enter` | `Room arrival` | Branch (`if` / `else if`) testing arrival selector (`ARRIVAL_COND_RE`: `WW_LANDING_*`, `WINDWALKER_LOCATION`, `DOORWAY_ARRIVAL`, `CASTLE_DOORWAY_ARRIVAL`, `DUCT_EXIT_ARRIVAL`, `HUT_HOUSE_TO_ENTER`, `CAVE_ENTRANCE`, `CAVE_EXIT`, `PIPE_DEST`, `DUCT_SECTOR`, `DUCT_ENTRANCE_SECTOR`, `PYRAMID_ENTRANCE_SECTOR`, `WARP_RETURN`) whose body places objects, spawns, cutscenes, or dialog without `load_map` | Per-entrance or per-landing setup inside an enter script |
| `exit_room` | `Exit room` | Anchored on `0x22` (`load_map`), `0x21`, or `0x99`, pulling preceding exit preamble/departure/prep lines and trailing `return` | Door/warp transition; holds `ExitSectionMeta` for door randomizer |
| `cutscene` | `Cutscene` | `0x81` (`cutscene_lock`), movement/animation opcodes (`0x6C`–`0x79`, `0x62`, `0x9D`), fade (`0x26`, `0x90`, `0x91`), scripted camera-pan writes (`SCENE_CAMERA_CELLS`: `$7E:242B`, `$7E:242D`, `$7E:242F`); absorbs adjacent `dialog` lines and `wait`/`sleep`/`yield`/`freeze`/`unfreeze` steps inside `room_init` | Scripted actor movement, camera pans, animations, and scene sequences |
| `dialog` | `Dialog` | Text opcodes (`0x50`–`0x5B`) or textbox globals (`TEXTBOX_GLOBALS`) without cutscene motion | Standalone NPC/sign/flavor text |
| `loot` | `Loot` | Loot mailbox writes (`LOOT_CELLS`) + shared sniff (`0x39`) or container (`0x3A`/`0x3B`) driver call | Sniff spots, gourds, pots, chests |
| `shop` | `Shop / trade` | Shop opcodes (`0x88`–`0x8A`), currency opcodes, `MARKET_ITEM_ID` (`$7E:2463`), or `SHOP_GLOBALS` | Shops, alchemy trades, market vendors |
| `save_point` | `Save point` | `0x8C` (`save_menu`) or `SAVE_GLOBALS` (`0x4D`–`0x4F`) | Inn/alchemist save prompts |
| `debug` | `Debug` | Conditional branch testing `DEBUG` flag (`$7E:22EB` bit 3, `isDebugBranch`) | Developer-only warp/test branches |
| `loop` | `Loop` | `while (...)` loops or branches wrapping only a loop + glue | Ongoing per-frame room/boss/AI loops (kept at `depth = 0`) |
| `puzzle` | `Switch / puzzle` | Fallback for substantive non-init logic (e.g. switches, triggers, combat/alchemy effects) not matching a more specific kind | Triggers that toggle state/objects without a transition or scene |

---

## 3. Anti-Fragmentation Rules (What Stays Absorbed)

To keep listings scannable without a header banner every two lines:

- **No micro-blocks for objects, enemy spawns, guards, or state writes.**
  Inside `room_init`, `enter`, `cutscene`, or `exit_room`, routine `object[i] = ...`, `spawn(...)`, single entry guards (`if (!IN_ANIMATION)`), scratch writes, and bare `freeze(...)` are **absorbed** into their parent block (`isInitCompat` in `block-units.ts`). Enemy creation (`spawn()`) only triggers a block if it sits inside a `cutscene` or `enter` branch — it never spawns a standalone `Spawns` banner.
- **Bare `freeze()` does not create a `cutscene`.**
  Freeze opcodes (`0x2A`–`0x2D`, `0xBC`–`0xC1`) are separated from real cutscene signals (`hasCutscene` vs `hasFreeze` in `block-units.ts`) so `freeze(active()); object[3] = 1;` before a door does not falsely announce a cutscene.
- **Adjacent sibling coalescing (`coalesceSiblings`).**
  Contiguous sibling blocks at the same scope (`(parentRef, depth)`) with no intervening parent code merge automatically:
  - `cutscene` + `cutscene`, `cutscene` + `dialog`, `dialog` + `cutscene` → single `Cutscene` block
  - `dialog` + `dialog` → single `Dialog` block
  - `debug` + `debug` → single `Debug` block
  - `puzzle` + `puzzle` → single `Switch / puzzle` block
- **Non-exclusive nesting only for major blocks.**
  `room_init` owns scattered setup lines (`ownLines` / `ownInstructionCount`) while nesting only major embedded blocks (`debug`, `enter`, `cutscene`, `exit_room`, `dialog`, `loot`, `shop`, `save_point`). Trailing `loop` and `thread` blocks stay at top level (`depth = 0`).
- **Keep `if / else if / else` chains intact (`isElseBranch`).**
  When a nested block inside `room_init` (such as `} else if (INSIDE_OUTRO) {`) is an `else if` or `else` branch, its banner starts on the **first body line** inside the branch so the `} else if (...) {` header remains visually attached to its parent `if` chain.
- **Absorb leading glue/prep before branches and recognize dialog/Windwalker ops.**
  Leading `flow`/`audio`/`departure`/`handshake` lines before an `if` branch (`carryGlue`) attach to that branch rather than emitting a 1-instruction `Switch / puzzle` block. Dialog helpers (`OPEN_MESSAGE_BOX`, `NPC_DIALOGUE_START`/`STOP`, `DIALOGUE_SELECTION` `$7E:2545`, `dialogue_next` `0x80`) classify as `dialog`, and Windwalker landing/flight cells (`WINDWALKER_LOCATION` `$7E:237B`, `WINDWALKER_LOCATION_HELPER` `$7E:237D`, `WW_LANDING_SET_BEFORE_LOADING_FIRE_PIT_FROM_OW` `$7E:22E5:3`) classify as transition handshakes (`destination_prep` inside `exit_room`).

---

## 4. Door-Randomizer Exit Extraction Under the Hood (`exit-blocks.ts`)

Even though `exit_room` displays as **one clean block** in the Scripts tab (instead of splitting out nested `Room objects` or `State / logic` headers), `computeExitLogic` and `extractExitLogic` still partition every line inside an `exit_room` span:

- **`departureLines` / `departureAddrs`**: `FADE_OUT_STOP_MUSIC`, `PREPARE_ROOM_CHANGE_*`, fade-out (`0x27`), music stop (`0x59`), `CHANGE_MUSIC` writes.
- **`destinationPrepLines` / `destinationPrepAddrs`**: `load_map` (`0x22`), destination selectors (`HUT_HOUSE_TO_ENTER`, `CAVE_ENTRANCE_ID`, `WINDWALKER_LOCATION`, `WINDWALKER_LOCATION_HELPER`, etc.), and transition handshakes (`IN_ANIMATION`, `TRANSITION_ENTER_DIRECTION`, `DOORWAY_ARRIVAL`, `CASTLE_DOORWAY_ARRIVAL`, `WW_LANDING_SET_BEFORE_LOADING_FIRE_PIT_FROM_OW`).
- **`exitLines` / `exitAddrs`**: union of `departureLines` + `destinationPrepLines`.
- **`excludedLines` / `excludedAddrs` / `excludedKinds`**: source-room work (`objects`, `state`, `scene`, `debug`, `spawns`, `dialog`) that stays behind in the source room when an exit is wired to a new destination.

If an `exit_room` contains a *major* embedded block (such as a `debug` branch or pre-transition `cutscene`/`dialog`/`state` work flagged in `unknownAddrs`), `extractExitLogic` still surfaces both `excludedLines` and `nestedSections`.

### Real ROM Walkthrough Examples

| Room / Script | Old Behavior | Simplified High-Level Blocks |
|---|---|---|
| **`0x04` Crustacia > fire pit** (`enter`) | `Room initialization` + `Room objects` (2 ins) + `Spawns` + 2× `Cutscene` | `Room initialization` (absorbs `object[]` & `IN_ANIMATION`/`CHANGE_MUSIC`) nesting `Room arrival` (`WW_LANDING_*`) and 1 merged `Cutscene` |
| **`0x04` Crustacia > fire pit** (`step:1`) | Split with bogus 1-ins `Switch / puzzle` blocks on `FADE_OUT_STOP_MUSIC`, `OPEN_MESSAGE_BOX`, `DIALOGUE_SELECTION`, `WINDWALKER_LOCATION_HELPER` | Clean `Cutscene` + `Exit room` blocks (`WINDWALKER_LOCATION_HELPER` inside `exit_room`; zero `Switch / puzzle` splits) |
| **`0x18` Thraxx's chamber** (`enter`) | `Room initialization` + `Debug` + `Room objects` + `Spawns` + `Cutscene` + `Loop` | `Room initialization` nesting `Debug` + `Cutscene` (boss `object[]`/`spawn()` absorbed), followed by top-level `Loop` |
| **`0x36` Fire pits > both pits** (`enter`) | `Cutscene` banner above `} else if (INSIDE_OUTRO) {`, broken blue rail across `Debug` | Unbroken `Room initialization` left rail around nested `Debug`, `Room arrival`, `Cutscene` (banner inside `} else if`), `Exit room`, and top-level `Loop` |
| **`0x33` Strong Heart's hut** (`enter` / `step:0`) | 1 `Room initialization` / 1 `Exit room` | 1 `Room initialization` / 1 `Exit room` (`✓ clean split`) |
| **`0x7B` Ebon Keep** (`step:4`) | `Exit room` + nested `Room objects` (5 lines) | 1 `Exit room` (`extractExitLogic` still isolates 3 `exitAddrs` vs. 5 `excludedLines`, `excludedKinds: ['objects']`) |
| **`0x0D` Queen's room** (`step:3`) | `Exit room` + nested `Room objects` (`object[5] = 1`) | 1 `Exit room` (`extractExitLogic` still extracts non-contiguous `[0, 3, 4, 5]` vs. excluded `[1, 2]`) |
| **`0x25` Fire Eyes' Village** (`step:9`) | `Cutscene` + `Exit room` + nested `State / logic` | `Cutscene` → `Exit room` (`unknownAddrs` and `excludedKinds: ['state']` preserved in `exit.logic`) |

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
