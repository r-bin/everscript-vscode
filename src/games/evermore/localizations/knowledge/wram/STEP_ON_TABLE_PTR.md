---
addr: 7E1064
size: 3
kind: var
name: STEP_ON_TABLE_PTR
title: 24-bit ROM pointer to step-on trigger table
lifetime: room
confidence: confirmed
tags: [map, map.triggers]
evidence: ["cdl", "disasm: $90:8EE2 reads 24-bit ROM pointer to 6-byte step-on trigger records", "trace: measured 2026-11-10 room 0x51 ($1064 = $A9:AEE6)"]
see: [knowledge/wram/STEP_ON_TABLE_SIZE.md]
---
24-bit ROM pointer to the current room's step-on trigger records (6 bytes each: `y1 x1 y2 x2 id`).

Previously believed: `ROOM_METATILE_TRIGGER_TABLE_PTR`.
