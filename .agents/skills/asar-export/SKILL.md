---
name: asar-export
description: Use when a builder writes into a ROM (hook, code, table) or the Export Asar patch changes: what a good export reads like, how builders tell their pieces, judging it by reading back.
---

# The Asar export

The build button's **Export Asar patch** writes one `.asm` file that turns the user's clean ROM into the
built one. It is our benchmark export: a modder opens it and understands the change without our code.
It is judged by **reading it back**, from the top, as that modder.

## What a good export reads like

- **Header**: what was built, by which tab, with which start and extras; the ROM it applies to; the
  one Asar command line.
- **Hooks first, few and exact.** Each says where it is (`in per_frame_field_tick+$125`), what the game
  had there (`was: jsl per_frame_field_tick`, old targets by our names), and jumps to new code by its label.
  A hook covers only the bytes it must; the rest stays the game's.
- **New code as its source**, verbatim (comments included), in an Asar `namespace` per file, preceded by
  every name it takes from outside: game routines and RAM (with our name in a comment), layout constants.
- **Tables by name**: a label and `dw` rows, with one line on what each holds. Data over code: a rule
  the player picks is a table the code reads, so the patch stays the same and the table says the choice.
- **Other changed bytes** is the last section and stays near empty (the header checksum). Every entry
  there is a builder that did not tell its piece: fix the builder.
- **Exact**: Asar applied to the clean ROM gives the built ROM byte for byte.

## How builders tell their pieces

A host wraps the build in `journaled(() => build())` and hands the pieces to `exportBuiltRom({ asar })`
(Evermore: `play-start/asar.ts` `evermoreAsar`, names from `knowledge/routines`). Where a builder writes, it
calls `notePiece`:

- `kind: 'hook'`, the bytes over the game's code. Its reason is the comment above the target label in the
  source, so write that comment as the hook's reason.
- `kind: 'code'` with `source` from `assembleTold` (or party `assembleSource`), which records the names
  the code took from outside; `assembled` when the builder sets bytes afterwards (they print as
  `org label : db`).
- `kind: 'data'` with `label` and `width: 2` for a table of words; `title` one line, `why` a few.

A piece whose bytes were later overwritten drops out by itself; its bytes still go in, under other bytes.

## Asar dialect traps (our assembler accepts more)

- An expression in `NAME = a - b` needs no spaces: `$B000-SLOTS`.
- No label set to another label; no `for` in Asar 1.90pre; `fill` stops at a bank border.
- A made-up ROM needs `--no-title-check`; real builds use `--fix-checksum=off` (the builder wrote it).

## Checks

- `tests/tools/asar-patch.test.mts` (unit, Asar optional) and the Party round trip in
  `tests/memory/party-rom.test.mts` (rom): applying the export must give the build back exactly.
- Read the export of what you changed back from the top, and fix what a stranger would stumble on.

Journaled today: play-start (starts, intro skip, cheat menu, holds) and the Party tab. World, Dark Forest and
the map editors export exactly but tell only play-start's pieces; their own writes land under other bytes
(docs/todo/README.md).
