---
addr: 7E23B9
size: 2
kind: var
name: TARGET_X
title: Script waypoint / target position X in world pixels
lifetime: room
confidence: confirmed
tags: [scripts, movement, party]
evidence: ["script: written by opcode 0x1B (write_tile_pair) in 30 room scripts alongside $23BB", "script: used by 22 rooms (84 occurrences) as target X coordinate for walk_to() and teleport()", "script: Omnitopia elevators (e.g. R0, R66, R68, R73) position boy at TARGET_X + 8 and dog at TARGET_X - 8", "script: 0x5F gate exits write 1 / 2 before load_map(0x5D); the 0x5D enter script opens object[1] / object[2] (else object[0]) while the party walks in when $238F == 3, then sets it to 0 (2026-12-07)"]
see: [knowledge/wram/TARGET_Y.md, routines/script_op_1b_write_tile_pair.md]
---
General-purpose target X coordinate used by event scripts for positioning characters, NPCs, or vehicles.
Often set as a pair with `$7E:23BB` (`TARGET_Y`) via opcode `0x1B` (`write_tile_pair`), then referenced by `walk_to()` or `teleport()` commands.

Second use, as a door signal: the Ebon Keep courtyard `0x5D` reads it as *which gate the party comes
through*. The `0x5F` gate exits write `1` (west) or `2` (east) right before `load_map`; `0x5D`'s enter
script opens that gate's object (`0` = the main gate) during the walk-in and clears the cell. A door
randomizer must carry the value into the arrival, or the party walks in through a closed gate
(`docs/door-randomizer/open-problems.md` P19).
