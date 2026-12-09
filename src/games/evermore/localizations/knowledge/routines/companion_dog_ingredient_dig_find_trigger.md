---
addr: 8FDCD0
size: 227
end: 8FDDB2
kind: code
category: ⚙️
name: companion_dog_ingredient_dig_find_trigger
title: Keep or pick the Dog's roam target (a qualifying metatile cell near it)
confidence: confirmed
tags: [dog, companion, ai]
evidence: ["disasm $8F:DCD0-$DDB2: $1459/$145B/$1453/$1455/$1457, collision word gate bits 11-8 and bit 15, |Dog - target| < $80, Dog +$78 = 9, random & $1F0F around the Dog's cell +$62/+$63 inside $08EE x $08F0, JSL $8F:A933", "reconstructed-c/8F/8FDCD0_companion_dog_ingredient_dig_find_trigger.c: G1 34/34 real, 16/16 fuzzed, walk-check on every state (2026-12-08)", "corrected 2026-12-08: nothing here touches ingredients or digging (the old title)"]
see: [routines/companion_dog_sniff_and_forage_timer_tick.md, routines/spawn_eval_tile_plane_elevation.md]
---
The old name says ingredients and digging. The code only keeps the Dog's roam target: a metatile cell near the Dog
that it may wander to. Called from `companion_dog_sniff_and_forage_timer_tick` (`$8F:DC34`). Everything is
DB-relative (`$7E`).

The target lives in five words:

- `$1459`: a target is set.
- `$145B`: its cell's offset in the room grid (`$7F:0000`).
- `$1453` / `$1455`: its centre in pixels (cell × 16 + 8).
- `$1457`: its plane (DP `$44` from `$8F:A933`).

A cell qualifies by its collision word (`$7F:0004` + the cell's metatile): either bits 11-8 are neither 0 nor 2, or they
are 0 and bit 15 is set.

1. **With a target.** It stays while its cell still qualifies and the Dog (`$4F51` / `$4F53`) is within `$7F` pixels
   of it on both axes. Then, if the Dog's `+$78` is 9, the routine is done. A target that no longer holds is dropped
   (`$1459` = 0). A kept target whose Dog `+$78` is not 9 still draws a candidate.
2. **A candidate.** The random word & `$1F0F` gives dx 0..`$F` and dy 0..`$1F`. The candidate cell is the Dog's cell
   (`+$62` / `+$63`) + dx - 8 and + dy / 2 - 8. These are 8-bit ADCs; the first takes the generator's C. The cell must
   lie inside the room (`$08EE` × `$08F0`, unsigned). A candidate that qualifies becomes the target.
