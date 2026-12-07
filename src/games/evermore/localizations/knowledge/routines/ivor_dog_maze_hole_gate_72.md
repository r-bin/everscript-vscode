---
addr: 988C46
end: 988CAD
size: 104
kind: script
category: 📜
name: ivor_dog_maze_hole_gate_72
title: Ivor Tower room 0x72 hole — only the Dog alone may go in
confidence: confirmed
tags: ["script","vm","door","dog"]
evidence: ["read: listing of $98:8C46..$98:8CAD and its wrappers $98:8D1B / $98:8D33 (v0.522.0)", "measured: door walk 2026-12-07, the 0x72 hole exits #523-#531 fire only with $2261 bit 1 set (tools/door-randomizer/walk-doors.mts, Dog alone cheat)"]
see: [src/games/evermore/localizations/knowledge/routines/ivor_dog_hole_gate.md, src/games/evermore/localizations/knowledge/wram/SCRIPT_SCRATCH_24B3.md, docs/door-randomizer/door-walk.md]
---
The gate the holes of room `0x72` call. Like `ivor_dog_hole_gate` (`$98:819B`, rooms `0x71`/`0x72`) it
returns its verdict in `$7E:24B3` (1 = refused, 0 = may go), but it is stricter:

- `$2261` bit 1 set (the Boy away, the Dog alone): allowed, nothing else happens.
- The Boy active: text `0x1701`, refused.
- The Dog active while the Boy is with it: text `0x1704`, refused.
- Refused: the active character faces and walks one step off the hole (`$7E:24B5` = ±1, set by the
  caller), then control comes back (the partner only when the Boy is present).

So these holes are open only in the Dog-solo part. The wrappers:
- `$98:8D33` (`$24B5 = -1`) and `$98:8D1B` (`$24B5 = 1`): call the gate, return if refused, else write
  `$24B7` (the Dog's step, ∓1), run the drop `$98:8CAE` and clear `$24B3`.
- `$98:8CAE`: `IN_ANIMATION = 1`, the Dog steps onto the hole, keeps its position in `$24AB`/`$24AF`,
  plays animation `0x66` or `0x64` by direction, sound `0x5E`, dims the screen from 14 to 7, moves the
  Dog 4 px down, brightness 4, `$234B = 0x96`.
- The hole triggers (`$98:8D4B`, `$98:8D5E`, `$98:8D71`, `$98:8D84`, `$98:8D97`) call a wrapper, return
  when `$24B3` is set, else write the walk-in direction `$238F` and `load_map` into `0x73`.

Because the test sits in a call and returns through a cell, the World graph sees no precondition on
these exits.
