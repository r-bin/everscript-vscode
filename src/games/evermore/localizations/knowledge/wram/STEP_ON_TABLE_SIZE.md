---
addr: 7E1062
size: 2
kind: var
name: STEP_ON_TABLE_SIZE
title: Step-on trigger table size in bytes
lifetime: room
confidence: confirmed
tags: [map, map.triggers]
evidence: ["cdl", "disasm: $90:8EE2 and $8F:B0B3 read it as byte length of 6-byte step-on records", "trace: measured 2026-11-10 room 0x51 ($1062 = $0036 with 9 records)"]
see: [knowledge/wram/STEP_ON_TABLE_PTR.md, docs/map-format/room-reference.md]
---
Size in bytes (6 per record) of the current room's step-on trigger table.

Previously believed: `ROOM_METATILE_TRIGGER_COUNT` (a byte length, not a record count).
