---
addr: $7E:234F
name: PRISON_TOWN_EXIT
type: u16
tags: []
confidence: verified
evidence: ["cdl", "disasm"]
---
Game script variable: PRISON TOWN EXIT

## Notes

Read 2026-12-07 (`routines/ivor_prison_cell_exit.md`, `$98:A535`): with `LOAD_EAST_CASTLE` set, a
room-`0x74` cell leaves only when this byte equals the cell's number (2, 4–7, to `0x7B`); cell 3 leaves
whenever it is non-zero (to `0x12`). 0 keeps every cell shut. The door walk's `!= 0` gate (from the
graph) is not enough: #564 did not fire with 1.
