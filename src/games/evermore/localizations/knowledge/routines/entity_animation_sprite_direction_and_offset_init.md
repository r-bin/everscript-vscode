---
addr: 8FC905
end: 8FCA01
size: 253
kind: code
category: 🧠
name: entity_animation_sprite_direction_and_offset_init
title: Initializes entity directional animation offsets and frame strides from facing angle words
confidence: guess
tags: [unverified, rea-partial-read]
evidence: ["disasm: only the first ~20 instructions plus caller/callee names of the REA dossier were read (v0.387.7-12 batch); the purpose is inferred from those, not verified", "disasm: the multiply through D = $2100 read in full; C = ROM on 2000 synthetic states that multiply (2026-12-28)"]
---
Low confidence — Initializes entity directional animation offsets and frame strides from facing angle words.

> Inferred from a partial read of the routine; names, purposes and variable roles below are hypotheses until the whole body is traced or tested.

Computes facing direction strides and base frame pointers for animated entities.
The routine extracts facing direction bits from entity attribute `$02,X` and indexes direction tables.

It configures animation descriptor offsets at `$07,Y`, initializes step counters at `$06,Y` and `$0A,Y`, and configures hardware Direct Page register to base `$2100` for rapid PPU register operations.

The multiply (read from the whole listing): while `$04,Y` or `$05,Y` is 3 or more, a speed word from `$8FCB18` or
`$8FCA50` goes to M7A (`$211B`, twice through DP `$1B`), a byte to M7B (`$211C`), and the product is read at MPYM
(`$2135`). The reference run of gate G1 (power-on, no input) never calls the routine.

## Callers
- `$90:887B` (`func_90887B`)

## Callees
- None

## Variables and memory (hypotheses)
- `$02,X` (Entity facing angle / direction parameter)
- `$04,Y` (Facing direction mode index)
- `$07,Y` (Directional animation frame offset)
