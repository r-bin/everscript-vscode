---
addr: 7E0E70
end: 7E0E71
kind: enum
name: MODE7_FLIGHT_STATE
title: Mode 7 Windwalker vehicle flight navigation state machine
lifetime: room
confidence: confirmed
tags: [engine, mode7, flight, vehicle, widescreen, widescreen.mode7, widescreen.gate]
evidence: ["disasm: written by script opcode 0x99 ($8C:E673); $80:BD28-$80:BE08 sets each scene up; $80:C192 picks its first view", "disasm: $80:C4A3 (from above) and $80:CC64 (behind the wings) steer it; at 10 and above $80:CBE1 reads buttons from the lists at $80:CAAD", "rom: scripts use only 1, 2, 4, 5, 0x0B and 0x14-0x17; 0x0C-0x13 have no list (pointer 0)", "played: all eleven flights started from a script, 2026-12-27"]
see: [docs/disassembly/engine-core/mode7-overworld-engine.md, docs/map-format/world-map.md, knowledge/opcodes/99.md, knowledge/wram/MODE7_FLIGHT_PITCH_ANGLE.md]
---
Which flight runs, the first operand of opcode `0x99`; it changes to 0 as soon as the player steers:
- `0`: the player steers. `Y` (`$4000`) is masked out, so only landing ends it.
- `1`: free flight. Begins over the landing place in `$7E:237D`, from above, and sinks by itself. With `$7E:22EF` bit 0 set it climbs away to Omnitopia and ends.
- `2`: a fall from the departure to the arrival, from above only (out of the volcano). Over when its clock `$7E:0E72` reaches `$0200`.
- `4`: the opening's fall: behind the ship until the clock reaches `$0180`, then from above until `$0200`.
- `5`: the ship comes down from Omnitopia: behind the wings, climbs until `$7E:14BA` is `$30`, then `0`. It sets no place, so it is always 128, 224, over open sea.
- `0x0A`, `0x0B`, `0x14`-`0x17`: flights that play a list of button presses (`$80:CAAD`); `0x0B` is the credits, `0x14`-`0x17` the four flights of the ending.
