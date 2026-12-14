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

Score each line 0-2 (0 fails, 1 passes with named exceptions, 2 clean). Done means no 0 and at least 10 of 14, and the
independent review (below) agrees. Count, do not guess: the measures in brackets are what to count.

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
| Platform | `src/platform/snes/asar/hirom.asm`, `colors.asm` | SNES facts: `%hirom_grow`, `rgb()`, register names |
| Game | `src/games/evermore/play-start/asar/evermore.asm` (to grow into an `include/evermore/` set when it passes ~150 lines) | ROM layout and free space, the **WRAM map as structs**, script command macros, recurring game routines as macros, `%palette` |
| Generated | `names.asm` (asar-patch.ts writes it) | only the game names this patch uses, from our records (routines, tables, RAM words) |
| Patch | `<name>.asm` | settings, one section per feature, its hooks, code, tables; labels only for its own new things |

A name that is in `names.asm` for every export belongs in `evermore.asm` instead. Never `NAME = $X ; NAME` lists in a patch.

## WRAM by name: structs

Asar 1.90 has structs, so `wram.boy.hp` is nearly possible: write **`Boy.hp`**, or `Character[1].hp` for the Dog
(checked with the local Asar; a dot in the struct name, `wram.boy`, is refused):

```asm
struct Character $4E89          ; $7E:4E89, a character record; the Dog's follows at +$AE
    .x: skip 2                  ; offsets from knowledge entries only, never guessed
    .hp: skip 2
endstruct align $AE
    lda.w Character[0].hp       ; the Boy's; was: lda.w $4E8B
; or one struct per well-known instance (struct Boy $4E89 ...), read as Boy.hp
```

Structs live in the game layer, built from the WRAM knowledge (`memory-map` skill, `soe://ram/`); a field nobody has
documented is `skip` without a name, never invented. Plain words that are no record stay `NAME = $addr` there.

## Script bytes as commands

Evermore event-script bytes in a patch are written as **one macro call per command**, named like Everscript and the
script viewer (`script-vm/spec.ts`, `docs/scripts/opcodes.md`); the macro emits the bytes, so the patch reads as a script:

```asm
; was: db $18,$82,$00,$84,$FE,$3F,$18,$E9,$01,$84,$08,$00,$22,$17,$28,$15,$00,$00
    %write_word(WEAPONS_OWNED, $3FFE)   ; every weapon
    %write_word(WEAPON_IN_HAND, 8)      ; the Laser Lance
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
  feature's place (`!CHEAT_MENU_AT = !EXPANSION+$F0000`), the player's choices (`!LEASH = 0`).
- **Includes**: the layers above, nothing else.
- **One section per feature**, inside `if !FEATURE ... endif`: hooks, then tables and code in address order. What belongs
  together is one feature (`COLORS`); features in a reader's order (`featureOrder`: the main one first, looks together).
- **Hooks in groups** under one heading that says why the goal needs them; each hook says why this place, when the game runs
  it, what the game did and what happens now (`group`, `why`, `when`, `before`, `after`); shared words: "(as above)".
- **Hooks**, few and exact: `org routine+$1A    ; $80:847A`, `was:` with the game's code by our names, then
  `jsl feature_label` and the rest as instructions (`bra routine+$49`, `nop #4`), never a bare-number branch.
- **New code as its source**, verbatim, in a `namespace` per file, after only the names it takes that no include has.
- **Tables by name**: a label and `dw` rows, one line on what each holds; records by fields (`lines`), colors as `rgb()`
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
  or `lines` (fields, script commands) so no data piece is bare bytes.
- assembles against the shared header (`evermoreHeader().values`), not its own copy of a game constant.

A piece overwritten later drops out, except a hook another feature overwrote: it stays, so switching that one off works.

## Warn before building boilerplate

Moving code that holds its own addresses, a switch for a feature others call into, copying a game script to change one
byte: say so and propose the small way (hook the one place, read the game's bytes in place, a setting) first.

## Asar dialect traps (Asar 1.90pre; our assembler accepts more)

- `bra $C10020` with a number assembles the number's low byte as the distance: branch to a name (`site+$2F`).
- A label cannot be set to a code label (`a = b_label`): use a place setting (`!X_AT+$1234`) or a value-only name.
- No `pc()`: `warnpc !END`. No `for`: `while` with `!i #= !i+1`. `fill` stops at a bank border.
- `NAME = a - b` needs no spaces: `$B000-SLOTS`. A made-up ROM needs `--no-title-check`.
- Asar sizes `#imm` by the written value: `AND #!MASK` with a small mask is one byte even in 16-bit mode; write `AND.w`.
- Struct names take no dot; `endstruct align N` makes `Name[i].field` step by N.
- Our assembler (`asm65816.ts`) must accept every construct an include uses (structs, macros): test it before relying on one.

## Independent review

The writer of an export is the worst judge of it. Before calling an export or patch done, spawn the **`asar-reviewer`**
persona with only the export folder's path (no builder code, no intentions). It scores R1-R7 and lists findings with
lines. Fix every 0 and every finding it marks high, then run it again (a fresh agent). Put the final score in the
commit body and open leftovers in `docs/todo/asar-export.md`.

## Checks

- `tests/tools/asar-patch.test.mts` (unit, Asar optional): exact, a switch off gives the base, a moved feature takes its hooks.
- `tests/tools/evermore-asar-header.test.mts`: the header's layout is the builders'. `tests/memory/party-rom.test.mts`
  (rom): the Party export is exact, every switch off assembles, all off is the vanilla ROM.

Journaled today: play-start and the Party tab. World, Dark Forest and the map editors export exactly but their own writes
land under Other changed bytes. Script macros, WRAM structs and the include split: `docs/todo/asar-export.md`.
