---
addr: 8FDDBB
end: 8FDE97
size: 221
kind: code
category: 🧠
name: dog_foraging_ingredient_node_spawn_dice_roll
title: Spawner: create enemies from spawn records just outside the screen
confidence: confirmed
tags: [spawn, entities, rng, widescreen, widescreen.spawn]
evidence: ["disasm: the whole routine $8F:DDBB-$8F:DE97 traced for the bound C (v0.543.0): 10 points a pass, CMP #$6183 is the end of the point records, timer = ((rand & $7F) x +$0A via $211B/$211C, $2135) x 4 + +$0A >> 1", "g1: reconstructed-c/8F/8FDDBB_dog_foraging_ingredient_node_spawn_dice_roll.c equals the ROM on 34 real and 544 fuzzed states"]
---
Runs every field frame (from `$8F:AFBC`, `entity_physics_and_gravity_tick`). The name is old: the routine has nothing
to do with the Dog. It is the room's respawner.

Visits 10 of the spawn points a frame: 16-byte records from `$5DC3` up to `$6183`, cursor `$0EBE`. `$6185` counts the
frames of a lap; when the cursor wraps, the lap's frame count moves to `$6183` and is taken off each point's timer as
the point is reached. A point spawns when its spawns left `+$0C` are not 0, its timer `+$08` has run out, the awake
count `$1070` is below the budget `$1076`, the spawn count `$1074` is below `$2435`, and the point lies near the screen
but not on it: within −$30..$12F of the camera (`$59`, `$5B`) on both axes and outside −$10..$10F on one (the asm's
N tests of CMP, not signed compares). At most one point spawns a frame: the pass ends there.

The spawn: spawns left − 1; the new timer is `((rand & $7F) × base) >> 8`, × 4, + base (+ the ASL's carry), halved,
with base = `+$0A` and the product from the mode-7 multiplier (`$211C`, `$211B` twice, `$2135`); `$8F:B094` creates the
entity from DP `$02` = `+$00`, `$08` = `+$06` without bit 8, `$46`/`$48` = `+$02`/`+$04`; the entity gets `+$8C` = the
point and `+$40` = the point's `+$0E`.

C: `reconstructed-c/8F/8FDDBB_dog_foraging_ingredient_node_spawn_dice_roll.c` (bound in the recomp).
