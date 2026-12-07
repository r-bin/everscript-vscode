---
addr: 98A56E
end: 98A5C2
size: 85
kind: script
category: 📜
name: ivor_prison_cell_exit
title: Ivor Tower prison (room 0x74) — leave by the cell whose number was set
confidence: confirmed
tags: ["script","vm","door","prison"]
evidence: ["read: listing of $98:A4B4..$98:A5EC (v0.522.0)", "measured: door walk 2026-12-07, #565 (0x74 step-on #26 -> 0x79) does not fire with the graph's gates set, teleported or run in place: $2351 is not written"]
see: [src/games/evermore/localizations/knowledge/wram/PRISON_CELL_EXIT_ID.md, src/games/evermore/localizations/knowledge/wram/PRISON_TOWN_EXIT.md, docs/door-randomizer/door-walk.md]
---
The shared body of the prison's cell triggers. Each cell trigger writes its number into `temp[15]`
and calls it: `$98:A5C3` = 2, `$98:A5CA` = 3, `$98:A5D1` = 4, `$98:A5D8` = 5, `$98:A5DF` = 6,
`$98:A5E6` = 7 (step-on #26 runs `$98:A5C3`).

- `LOAD_EAST_CASTLE` (`$22DD` bit 6) set: `$98:A535` decides instead. Nothing when
  `PRISON_TOWN_EXIT` (`$234F`) is 0; otherwise it leaves when `$234F` equals the cell's number, or
  always from cell 3: cell 3 to `0x12` (122, 11), any other cell to `0x7B` (167, 63).
- Otherwise: nothing when `PRISON_CELL_EXIT_ID` (`$2351`) is 0 or another cell's number. On a match:
  fade out, both characters to (336, 1112), two point pairs into `$23E9`..`$23EF`, fade in, both
  `walk_by_direct(0, -9)`, then `$98:A4B4`: the Boy plays animation `0x26`, both are moved down a few
  pixels a frame for six frames, `IN_ANIMATION = 1`, walk-in direction 3, `load_map(0x79, 73, 13)`.
  Every cell leaves to the same spot in `0x79`.

The World graph gets the targets right but not the gates, and it adds branches vanilla never takes:
- `PRISON_TOWN_EXIT != 0` is only the first test. For cells 2 and 4–7 the gate is `PRISON_TOWN_EXIT ==`
  the cell's number. So the door walk wrote 1 for #564 (step-on #26, cell 2 → `0x7B`), and it did not
  fire.
- `$2351 == cell` is read inside this call, so the exits to `0x79` (#565, #568, #571, #574, #577) carry
  no precondition at all.
- Each trigger has one edge per `load_map` of the call, but only one of the two east-castle targets is
  possible per cell. Never taken: #563, #569, #572, #575 (cells 2, 4–7 → `0x12`) and #567 (cell 3 →
  `0x7B`).
