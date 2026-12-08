---
addr: 7E24F7
size: 2
kind: var
name: DARK_FOREST_ARRIVAL_CELL
title: Dark Forest arrival cell passed from previous room
lifetime: room
confidence: confirmed
tags: [scripts, cutscene, trigger, dark-forest]
evidence: ["disasm", "cdl", "script: room 0x21 writes -6, Doubles clearing writes 119/169, Timberdrake's clearing writes 146; room 0x22 enter ($99:C2CA) reads it into temp[1]"]
see: [docs/scripts/dark-forest.md]
---
The Dark Forest's arrival cell: the room the party leaves writes the forest cell (`-6`, `119`, `169`, `146`) that room `0x22`'s enter script starts the maze at.

Previously believed: `CUTSCENE_TRIGGER_INDEX_F7`.
