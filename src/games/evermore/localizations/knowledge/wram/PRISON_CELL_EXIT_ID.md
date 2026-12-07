---
addr: $7E:2351
name: PRISON_CELL_EXIT_ID
type: u8
tags: [scripts, room]
confidence: verified
evidence: ["disasm", "cdl"]
---
Game Script Subsystem: Ivor Tower prison cell door and exit interaction state index (values 0 and 4; evaluated in room 0x74 dungeon scripts).

## Notes

Read 2026-12-07 (`routines/ivor_prison_cell_exit.md`): the cell triggers of room `0x74` pass their
number (2–7) to `$98:A56E`. Without `LOAD_EAST_CASTLE`, a cell leaves (to `0x79`) only when this byte
equals its number; 0 means no cell is open. So the values are cell numbers, not only 0 and 4.
