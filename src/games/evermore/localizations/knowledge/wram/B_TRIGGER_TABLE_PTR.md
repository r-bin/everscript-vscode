---
addr: 7E1069
size: 3
kind: var
name: B_TRIGGER_TABLE_PTR
title: 24-bit ROM pointer to B-trigger table
lifetime: room
confidence: confirmed
tags: [map, map.triggers]
evidence: ["cdl", "trace: measured 2026-11-10 room 0x51 ($1069 = $A9:AF1E)"]
see: [knowledge/wram/B_TRIGGER_TABLE_SIZE.md]
---
24-bit ROM pointer to the current room's B-button (interact) trigger records.

Previously believed: `ROOM_STEP_TRIGGER_TABLE_PTR`.
