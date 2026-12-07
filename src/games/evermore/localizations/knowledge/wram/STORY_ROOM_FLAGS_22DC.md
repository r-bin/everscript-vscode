---
addr: $7E:22DC
name: STORY_ROOM_FLAGS_22DC
type: u8[13]
tags: [flags, save, story, room]
confidence: verified
evidence: ["disasm", "cdl"]
---
Save RAM Subsystem: Persistent room selector, dungeon puzzle, and scene progression flags array (13 bytes, $7E:22DC..$7E:22E8; evaluated in rooms 0x00, 0x06, 0x07, 0x0D, 0x10, 0x11, 0x18, 0x1A..0x1C, 0x24, 0x29, 0x42..0x47, 0x55, 0x56, 0x6C..0x6F, 0x71, 0x7C..0x7E).

## Notes

`$22DF` bit 6 (flag `0x43E`): room `0x11`'s first-visit scene has played. Its enter script tests it at
`$98:EFDF`; clear, it freezes the party, sets the bit and runs the scene `$98:EBE0`. Measured
2026-12-07: with it set the room gives control on arrival, and its exits #78 and #79 fire (door walk,
`docs/door-randomizer/door-walk.md` §1.1).

`$22DD` bit 6 (the script name `LOAD_EAST_CASTLE`): which town the castle maps `0x74`, `0x7B`, `0x7C` and
`0x7D` stand for. Set → the Ebon Keep side (the courtyard `0x5D` writes 1 on its door to `0x7C`), clear → the
Ivor Tower side. The enter scripts branch on it for music, people, object states and the palette set, and the exits test it
to pick a town's door (`0x7C` north door: `0x5D` or `0x6E`; `0x74` stair: `0x0D` or `0x75`). It keeps its value
from map to map, so every link inside the castle exists once per side. Each map shows one side in the colours
it loads with and the other with `MAP_PALETTE_INDEX = 7`: `0x7B` the Ivor Tower side (`$98:C587`), `0x74` /
`0x7C` / `0x7D` the Ebon Keep side (`$98:B0B2`, `$98:CA73`, `$98:E03D`). People, music and `PACIFIED` follow
`LOAD_EAST_CASTLE == WINDWALKER_UNLOCKED` instead (`$98:C435`, `$98:C44F`): the townspeople are in Ivor Tower
before the Windwalker and in Ebon Keep after it. Read from the scripts (2026-12-07); the
World tab shows each side as a pseudo room (`docs/scripts/reused-maps.md`).

`$22DC` bit 3 (`WINDWALKER_UNLOCKED`): the Ebon Keep rooms `0x0D`, `0x0E`, `0x0F`, `0x11`, `0x14` switch to palette set
7 and `0x5E`, `0x60` to set 4 when it is set; Thraxx's chamber `0x18` to 7 when it is set and `$22E8` bit 6 is clear
(enter scripts, 2026-12-07; `docs/scripts/reused-maps.md` §5).
