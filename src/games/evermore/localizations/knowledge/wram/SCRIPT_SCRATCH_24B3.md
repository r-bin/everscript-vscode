---
addr: 7E24B3
size: 2
kind: var
name: SCRIPT_SCRATCH_24B3
title: Script scratch word, shared by several door scripts (compiler name TRAJECTORY_INITIAL_VY)
lifetime: transient
confidence: confirmed
tags: [scripts, doors, dog]
evidence: ["script: Volcano pipe exits in room 0x3D write it (with $7E:24B5/24B7) before call PIPE_FALL_TRAJECTORY, e.g. $94:AA28 (v0.502.0)", "script: Ivor hole gate $98:819B returns its verdict here (1 = refused); every hole trigger tests it before load_map (v0.502.0)", "script: room 0x73's enter script writes it with the Dog's x before reading it, $98:9531 (v0.502.0)", "script: room 0x71's enter script reads it on arrival from the Dog maze, written by the 0x73 exits as 0 or 1 (World tab room-selector analysis, v0.502.0)"]
see: [src/games/evermore/localizations/knowledge/routines/ivor_dog_hole_gate.md, docs/door-randomizer/world-tab-audit.md]
---
One word of scratch that unrelated scripts reuse; the compiler's name `TRAJECTORY_INITIAL_VY` fits
only the first use. Uses found so far:

- Volcano pipes (`0x3D`): the jump arc's initial vertical speed for `PIPE_FALL_TRAJECTORY`, with
  `$7E:24B5` (max speed) and `$7E:24B7` (horizontal speed).
- Ivor Tower holes (`0x71`/`0x72`): the return value of the gate `$98:819B` (1 = refused), and of
  the stricter `0x72` gate `$98:8C46` (`routines/ivor_dog_maze_hole_gate_72.md`).
- Dog maze (`0x73`): a coordinate of the Dog, written before it is read.
- Dog maze exits back up (`0x73` → `0x71`): a value `0x71`'s enter script reads on arrival
  (which way the Dog comes back up).

Its meaning is only ever local to one script chain, so a door audit must read it by data flow (who
wrote it on this path), never by name.
