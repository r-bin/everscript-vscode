---
addr: 7E1067
size: 2
kind: var
name: B_TRIGGER_TABLE_SIZE
title: B-trigger table size in bytes
lifetime: room
confidence: confirmed
tags: [map, map.triggers]
evidence: ["cdl", "trace: measured 2026-11-10 room 0x51 ($1067 = $0096, 6 bytes per B-trigger record)"]
see: [knowledge/wram/B_TRIGGER_TABLE_PTR.md]
---
Size in bytes (6 per record) of the current room's B-button (interact) trigger table.

Previously believed: `ROOM_STEP_TRIGGER_COUNT`.
