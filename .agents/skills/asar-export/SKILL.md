---
name: asar-export
description: Use when a builder writes into a ROM (hook, code, table) or the Export Asar patch changes: what a good export reads like, features and settings, the shared headers, reading it back.
---

# The Asar export

The build button's **Export Asar patch** writes a folder: `<name>.asm` and `include/` (the headers it uses). Applied to the
clean ROM it gives the built ROM byte for byte. It is our benchmark export: a modder opens it and understands, switches and
moves each change without our code. It is judged by **reading it back**, from the top, as that modder.
Priorities: **readable first, small second** (as long as both stay exact).

## What a good export reads like

- **Header**: what was built and by which tab; a bullet per feature (`- Two players: ... (!TWO_PLAYERS)`), from the
  player's checkboxes and choices; the ROM it applies to; the one Asar command (no `--fix-checksum=off` when the builder's
  checksum is the standard one: Asar writes it).
- **Settings**, all at the top: a switch per feature (`!HOLDS = 1`; 0 leaves the game's code there), the free spaces
  (`!FREE_SPACE`, `!EXPANSION` and their `_END`) and each feature's place in one (`!CHEAT_MENU_AT = !EXPANSION+$F0000`),
  and the player's choices: one-word tables and builder-set words (`!LEASH = 0`, `!HOLDS_FLAGS = 2`).
- **Includes**: `hirom.asm` (platform: `%hirom_grow`, growing the ROM is its own section), the game's shared constants
  (Evermore: `play-start/asar/evermore.asm`), and `names.asm`, generated with only the game names the patch uses. No
  `NAME = $X ; NAME` lists in the patch itself.
- **One section per feature**, inside `if !FEATURE ... endif`: its hooks, then its tables and code in address order. A
  reader sees what any line is for from the section it is in. What belongs together is one feature (the Boy's and the
  Dog's colors: `COLORS`), and features come in a reader's order (`featureOrder`: the main one first, looks together).
- **Hooks in groups**: hooks that serve one goal stand under one heading that says why the goal needs them; each hook
  then says why this place, when the game runs it, what the game did and what happens now (`group`, `why`, `when`,
  `before`, `after`). Sites that share the words say "(as above)".
- **Hooks**, few and exact: `org routine+$1A    ; $80:847A`, `was:` with the game's code by our names (calls, RAM words),
  then `jsl feature_label` and the rest as instructions (`bra routine+$49`, `nop #4`), never a bare-number branch.
- **New code as its source**, verbatim, in a `namespace` per file, after only the names it takes that no include has.
- **Tables by name**: a label and `dw` rows, one line on what each holds. A record by its fields (`lines`: a row per
  field with its meaning), colors as `rgb(r, g, b)` (`format: 'colors'`, include/colors.asm) placed by `%palette($AD0B)`
  (`org`), the same values in many places as one macro (`prelude`). Never a wall of `db`. Data over code: a rule the player picks is a
  table or setting the code reads, so the code stays the same and the setting says the choice.
- **Other changed bytes** is the last section and stays empty. Every entry there is a builder that did not tell its piece.

## How builders tell their pieces

A host wraps the build in `journaled(() => build())` and hands `pieces` and `features` to `evermoreAsar(...)` →
`exportBuiltRom({ asar })`. A builder:

- wraps what one checkbox or choice adds in `inFeature({ id, name, about, fixed? }, () => ...)`; `about` is one line
  as the player picked it. `fixed`: why its code cannot move (its tables hold addresses into itself): its place is asserted.
- calls `notePiece` where it writes: `kind: 'hook'` (the hook's reason is the comment above the target label; give `mx: 0`
  when the site runs with 16-bit A/X/Y), `kind: 'code'` with `source` from `assembleTold` / `assembleSource`
  (`settings`: labels whose words come from a choice; `otherwise`: a symbol's value when the feature it points into is
  off), `kind: 'data'` with `label` and `width: 2` for words.
- assembles against the shared header (`evermoreHeader().values`), not its own copy of a game constant.

A piece overwritten later drops out, except a hook another feature overwrote: it stays, so switching that one off still works.

## Warn before building boilerplate

Some requests sound simple and are not: moving code that holds its own addresses, a switch for a feature others call
into, copying a game script to change one byte. Say so and propose the small way (hook the one place, read the game's
bytes in place, a setting) before writing it. Never copy a whole game routine or script to change a detail.

## Asar dialect traps (Asar 1.90pre; our assembler accepts more)

- `bra $C10020` with a number assembles the number's low byte as the distance: branch to a name (`site+$2F`).
- A label cannot be set to a code label (`a = b_label`): use a place setting (`!X_AT+$1234`) or a value-only name.
- No `pc()`: `warnpc !END` (fails only past END). No `for`: `while` with `!i #= !i+1`. `fill` stops at a bank border.
- An expression in `NAME = a - b` needs no spaces: `$B000-SLOTS`. A made-up ROM needs `--no-title-check`.

## Checks

- `tests/tools/asar-patch.test.mts` (unit, Asar optional): exact, a switch off gives the base, a moved feature takes its hooks.
- `tests/tools/evermore-asar-header.test.mts`: the header's layout is the builders'. `tests/memory/party-rom.test.mts`
  (rom): the Party export is exact, every switch off on its own assembles, all off is the vanilla ROM.
- Read the export of what you changed back from the top, and fix what a stranger would stumble on.

Journaled today: play-start (start, intro skip, cheat menu, held extras) and the Party tab (features per checkbox).
World, Dark Forest and the map editors export exactly but tell only play-start's pieces; their own writes land under
Other changed bytes (docs/todo/README.md).
