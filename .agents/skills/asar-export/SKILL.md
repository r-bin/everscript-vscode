---
name: asar-export
description: Use when a builder writes into a ROM (hook, code, table, script) or an Asar export or patch changes: its scorecard, names over numbers, script macros, WRAM structs, independent review.
---

# The Asar export

The build button's **Export Asar patch** writes a folder: `<name>.asm` and `include/` (the headers it uses). Applied to the
clean ROM it gives the built ROM byte for byte. It is our benchmark export: a modder opens it and understands, switches and
moves each change without our code. Priorities: **exact always, readable first, small second.**
Hand-written patches (`patches/*.asm`, everscript `hacks/`) are judged by the same scorecard.

## The scorecard (how to tell if an export looks right)

Score each line 0-2 (0 fails, 1 passes with named exceptions, 2 clean). Done means no 0, at least 12 of 14, the owner's values
at 10/10, and the independent review (below) agrees. Count, do not guess: the measures in brackets are what to count.

| # | Metric | 2 means |
|---|---|---|
| R1 | **Readable** | A stranger says what each section does from its heading and comments alone [sections whose purpose you had to work out from the bytes: 0] |
| R2 | **Like a hacker would** | A ROM hacker writing it by hand would land on the same or a similar solution: hook the one place, read the game's data in place, a table the code reads; no copied routine or script for one changed byte [copies of game code: 0] |
| R3 | **No walls** | No run of raw `db`/`dw` whose meaning is not on its line: script bytes are commands, records are fields, colors are `rgb()` [raw rows longer than 4 values without a name: 0] |
| R4 | **No magic numbers** | Every address, RAM word, opcode, flag bit and bank is a name; a bare number stays only where it IS the value (a count, a color, a coordinate the player picked) and the line says what it is [unexplained numbers in code and hooks: 0] |
| R5 | **Lean patch** | The patch defines nothing generic: game addresses, RAM, structs, script commands and platform macros live in the includes; the patch holds only its features, settings and its own labels [generic `NAME = $X` lines in the patch: 0] |
| R6 | **Extractable** | What two features or two patches would both need is already in an include (recurring routines as macros, WRAM map, ROM layout); nothing in the patch would be copied into the next one [blocks you would copy: 0] |
| R7 | **Switchable and movable** | Every feature under `if !FEATURE`, every place a setting; each switch off still assembles, all off is the vanilla ROM |

## Layers: what goes where

The patch stays lean because every generic fact has a home. Before writing a name into the patch, put it in the
lowest layer that is true for it, and fix the include in the same commit:

| Layer | File | Holds |
|---|---|---|
| Platform | `src/platform/snes/asar/`: `hirom.asm`, `colors.asm`, `snes.asm` | SNES facts: `%hirom_grow`, `rgb()`, pad bits and registers (`PAD_START`, `JOY1L`), `BRIGHTNESS_FULL`, `OAM_TOP` |
| Game RAM | `src/games/evermore/play-start/asar/evermore-ram.asm` | WRAM words without the bank (`PAD_HELD = $0EC6`; long: `WRAM+PAD_HELD`), direct-page arguments by role (`TEXT_PTR`, `BOX_X`, `SPRITE_ATTR`), records as structs (`Boy.hp`, `Character.flags,y`, `Window.vram,y`) |
| Game ROM and values | `.../asar/evermore.asm` | ROM layout and free space, tables and records (`RingItem.name,x`), palettes, strings, sprite blocks, ring item ids, bits and values (`CHAR_*`, `RING_BOY`), `%palette` |
| Script | `.../asar/evermore-script.asm` | event-script commands as macros (`%write_word`, `%load_map`, `%script_pointer`) |
| Generated | `names.asm` (asar-patch.ts writes it) | only the routines and tables this patch calls that no include names (knowledge entries) |
| Patch | `<name>.asm` | settings, one section per feature, its hooks, code, tables; labels only for its own new things |

`evermoreHeader()` (`play-start/headers.ts`) reads the four files in that order: the builders assemble against it, the
export includes them. A RAM word or value in `names.asm` for every export belongs in an include instead. Never
`NAME = $X ; NAME` lists in a patch; a patch's own names (its RAM as a `struct`, its screen layout) sit at its top.

## WRAM by name: structs

`wram.boy.hp` is written **`Boy.hp`** (a dot in a struct name is refused). evermore-ram.asm declares the record once
in a macro and instantiates it: `%character_record(Character, 0)` (offsets: `lda.w Character.hp,y` with Y a record),
`%character_record(Boy, BOY)`, `%character_record(Dog, DOG)`. A record used through Y (`Window`, `AnimRecord`) is a
`struct Name 0`; a patch's own RAM is a `struct` at its top (the cheat menu's `Menu`, `Rows`). Fields come from knowledge
entries or from code that works; an unknown one is `skip` or named by its offset (`.mode_06`), never invented.
Our assembler reads `struct` (base + skips); `asarConstants` reads includes (values, macros, structs).

## Script bytes as commands

Evermore event-script bytes in a patch are written as **one macro call per command**, named like Everscript and the
script viewer (`script-vm/spec.ts`, `docs/scripts/opcodes.md`); the macro emits the bytes, so the patch reads as a script:

```asm
; was: db $18,$82,$00,$84,$FE,$3F,$18,$E9,$01,$84,$08,$00,$22,$17,$28,$15,$00,$00
    %write_word(WEAPONS_OWNED, ALL_WEAPONS)
    %write_word(WEAPON_REQUEST, WEAPON_LASER_LANCE)
    %load_map($17, $28, ROOM_BRIAN)
    %end()
```

The macros (`%write_word(addr, v)` → `db $18 : dw <addr>-$2258 : db $84 : dw <v>`, `%sleep(frames)`, `%load_map`,
`%jump(label)`, ...) live in the game layer, one per opcode a patch uses, each with a line on what the command does.
They need not cover every operand form: an exact macro for the forms our builders emit beats a perfect generator.
The builder notes script data with its commands (a `lines` per command), not as bytes.

## What a good export reads like

- **Header**: what was built and by which tab; a bullet per feature (`- Two players: ... (!TWO_PLAYERS)`); the ROM it
  applies to; the one Asar command (no `--fix-checksum=off`: Asar writes the standard checksum).
- **Settings** at the top: a switch per feature (`!HOLDS = 1`), the free spaces (`!FREE_SPACE`, `!EXPANSION`, `_END`), each
  feature's place and end (`!CHEAT_MENU_AT = !EXPANSION+$F0000`, `!CHEAT_MENU_END`, which its `warnpc` checks), the
  player's choices (`!LEASH = 0`; a table's rows each, through `PatchPiece.choices`: `!AI_BUTTON_P1 = PAD_SELECT`).
  The ROM grows when a feature that is in sits in the expansion (`!GROW`), wherever its `_AT` moved it.
- **Includes**: the layers above, nothing else.
- **One section per feature**, inside `if !FEATURE ... endif`: hooks, then tables and code in address order. What belongs
  together is one feature (`COLORS`); features in a reader's order (`featureOrder`: the main one first, looks together).
- **Hooks in groups** under one heading that says why the goal needs them; each hook says why this place, when the game runs
  it, what the game did and what happens now (`group`, `why`, `when`, `before`, `after`); shared words: "(as above)".
- **Hooks**, few and exact: `org routine+$1A    ; $80:847A`, `was:` with the game's code by our names, then
  `jsl feature_label` and the rest as instructions (`bra routine+$49`, `nop #4`), never a bare-number branch.
  Hook a routine's **entry** (run the instructions the hook took, then `jml routine+n`) rather than each call site, and
  check every caller (CDL): the reset had a third one nobody hooked. Never insert a routine above a fall-through label.
- **New code as its source**, verbatim, in a `namespace` per file, after only the names it takes that no include has.
- **Settings by name**: `!AI_BUTTON_P1 = PAD_SELECT`, `!HOLDS_FLAGS = CHAR_INVINCIBLE`, `!FREE_SPACE = EMPTY_81`; a
  setting in a code piece is written in its source line (`holds_flags:` / `dw !HOLDS_FLAGS`), not by an `org` after it.
- **Tables by name**: a label and `dw` rows, a row per character or pad (`dw RING_BOY, RING_DOG ; player 1's Boy`);
  records by fields (`lines`), colors as `rgb()`
  placed by `%palette($AD0B)`, the same values in many places as one macro (`prelude`). Data over code: a rule the player
  picks is a table or setting the code reads.
- **Other changed bytes** is the last section and stays empty. Every entry there is a builder that did not tell its piece.

## How builders tell their pieces

A host wraps the build in `journaled(() => build())` and hands `pieces` and `features` to `evermoreAsar(...)` →
`exportBuiltRom({ asar })`. A builder:

- wraps what one checkbox or choice adds in `inFeature({ id, name, about, fixed? }, () => ...)`; `about` is one line as the
  player picked it. `fixed`: why its code cannot move (its tables hold addresses into itself).
- calls `notePiece` where it writes: `kind: 'hook'` (give `mx: 0` when the site runs with 16-bit A/X/Y), `kind: 'code'` with
  `source` from `assembleTold` / `assembleSource` (`settings`, `otherwise`), `kind: 'data'` with `label` and `width: 2`,
  or `lines` (fields, script commands) so no data piece is bare bytes; a one-word setting gives its `value` by name, a
  code setting `{ why, value }`.
- assembles against the shared header (`evermoreHeader().values`), not its own copy of a game constant.

A piece overwritten later drops out, except a hook another feature overwrote: it stays, so switching that one off works.

## Warn before building boilerplate

Moving code that holds its own addresses, a switch for a feature others call into, copying a game script to change one
byte: say so and propose the small way (hook the one place, read the game's bytes in place, a setting) first.

## Asar dialect traps (Asar 1.90pre; our assembler accepts more)

- `bra $C10020` with a number assembles the number's low byte as the distance: branch to a name (`site+$2F`).
- A label cannot be set to a code label (`a = b_label`, error `label_cross_assignment`; a struct field is fine): use a
  define (`!play_holds_next = cheat_menu_cheat_menu_hook`, the export's way for another feature's label; the code
  then reads `jml !play_holds_next`), a value-only name, or `!BANK = LABEL-(LABEL&$FFFF)`.
- Math is left to right (xkas style, with a deprecation warning): parenthesize every mixed expression,
  `WINDOW_MAP+((ROW*32)*2)`; a define that starts with `(` reads as indirect addressing. A macro argument too:
  `$B0+(<v>)`, or `%value(FORMULA_CURE*2)` writes `$B0+FORMULA_CURE*2` = `($B0+6)*2`.
- Defines are text: one used in a struct (`skip !ROWS*2`) must come before it.
- No `pc()`: `warnpc !END`. No `for`: `while` with `!i #= !i+1`. `fill` stops at a bank border.
- `NAME = a - b` needs no spaces: `$B000-SLOTS`. A made-up ROM needs `--no-title-check`.
- Asar sizes `#imm` by the written value: `AND #!MASK` with a small mask is one byte even in 16-bit mode; write `AND.w`.
- Struct names take no dot; `endstruct align N` makes `Name[i].field` step by N (our assembler has no `[i]`).
- Our assembler (`asm65816.ts`) expands Asar text macros from the includes (`library`), labels inside them too, and
  leaves `assert` lines to Asar; it has no `while`. A macro defined inside an `if` that is off breaks Asar: define
  macros in the includes only.
- A routine any patch could take is a **routine macro** in the game layer, put once in a feature's code and called by
  the label it gives: `%full_screen_routines()` (screen_enter ...), `%window_open_routine(layouts, space)`,
  `%flag_routines(word, bit, own)`, `%ai_anchor_routine()` / `%ai_release_routine()`, platform `%pad2_read`. Better still: call the game's own routine and hook where it has the answer
  (two players ask the step-on search where a character stands through a hook at $8F:AD10, no copy of it). The patch's own variables are parameters;
  everything it reads must be in the includes (a macro that reads a patch constant fails R5).
- A shift that multiplies names its size (`asl a ; ·ROW_HEIGHT`) and asserts it (`assert ROW_HEIGHT == 16`).

## Independent review (every patch, no exceptions)

The writer of an export is the worst judge of it. Every Asar patch or export we create or change is reviewed before it
is called done: spawn the **`asar-reviewer`** persona with only the export folder's path (no builder code, no
intentions). It scores the owner's values V1-V10 (least change, readable at once, sub-features switched, no number
walls, lean main file, ...) and R1-R7. Under 10/10 is bad: fix every 0 and every high finding, then run a fresh
reviewer. What cannot reach 10/10 with reasonable work is reported to the owner with the reason, not hidden. Put the
final scores in the commit body and open leftovers in `docs/todo/asar-export.md`.

## Checks

- `tests/tools/asar-patch.test.mts` (unit, Asar optional): exact, a switch off gives the base, a moved feature takes its hooks.
- `tests/tools/evermore-asar-header.test.mts`: the header's layout is the builders'. `tests/memory/party-rom.test.mts`
  (rom): the Party export is exact, every switch off assembles, all off is the vanilla ROM.

Byte checks while renaming: every build before and after must be the same (assemble the old and new source), and the
export must assemble exact with no Asar warning. Journaled today: play-start and the Party tab. World, Dark Forest and
the map editors export exactly but their own writes land under Other changed bytes (`docs/todo/asar-export.md`).
