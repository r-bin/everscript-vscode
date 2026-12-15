---
addr: 908E90
size: 208
end: 908F5F
kind: code
category: 🧠
name: reset_per_room_state
title: Reset per-room state
confidence: confirmed
tags: [entity, map, script, system, widescreen, widescreen.activation, widescreen.streaming]
evidence: ["disasm: called at $8E:E4F7 by enter_room; clears collision grid via $91:9795, step-on triggers via $8F:B229, zeroes screen shake $C3-$C9, sets camera margins $7E:240F-$7E:2415, sets camera target $7E:242B/$7E:242D = $FFFF, sets VRAM safety lock $7E:0F3A, and unpacks room dimensions from $9F:FDE7 + (room_id * 4) (docs/disassembly/engine-core/room-enter.md)", "disasm 2026-12-15: three JSL callers: $8E:E4F7 (enter_room), $8C:DB9C (the opcode that loads a room) and $8E:9898 (the room drawn again on the way out of a full-screen ring menu, after window_system_reset_and_buffers_clear; the enter script runs again there via $8C:CE99); entry phb : phk : plb : jsl $80:8507, 7 bytes"]
see: [docs/disassembly/engine-core/room-enter.md, src/games/evermore/localizations/knowledge/routines/enter_room.md]
---
Called by enter_room $8E:E4E2 before starting room scripts. Clears entity collision and trigger bounding lines, zeroes screen shake and animation counters, configures default camera follow deadzones and speeds, forces camera to follow the main character at $0F42 by setting target coordinates to $FFFF, increments VRAM upload lock $0F3A, and loads room metatile dimensions from ROM table $9F:FDE7.
