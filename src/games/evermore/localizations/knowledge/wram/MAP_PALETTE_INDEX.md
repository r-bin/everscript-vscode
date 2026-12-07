---
addr: 7E2437
size: 2
kind: var
name: MAP_PALETTE_INDEX
title: Which set of the room's map palettes is loaded (0, 7, …)
lifetime: room
confidence: likely
tags: [map, palette]
evidence: ["disasm: $90:D020 loads it as the first index into the room's palette list (blob, $0F9C), loads up to 7 palettes from there into BG palettes 1–7 (docs/map-format/map_palette_extraction.md §3.1)", "disasm: $90:CBB3 compares it with $0F8A (the set loaded) and reloads when they differ (docs/disassembly/maps/palette-families.md)", "read: the only long write in the ROM is at $90:907E (STA $7E2437); 18 rooms list 14 palettes, one (room $44) 12, three 8 (v0.328.0)", "script: the waterfall 0x6B enters with 7 ($97:DD76); the drop behind the falls writes 0 ($97:DA9A) and keeps the camera at x 512..768 px (2026-12-07)", "script: castle maps 0x74/0x7B/0x7C/0x7D write 7 on one side of LOAD_EAST_CASTLE (STORY_ROOM_FLAGS_22DC, 2026-12-07)"]
see: [routines/load_up_to_7_tile_families_from_map_palette.md, docs/map-format/map_palette_extraction.md]
---
A room lists up to 14 map palettes ("tile families") but the PPU has only 7 BG palettes for them.
This value is the index of the first one to load: 0 loads the first set, 7 the second. Scripts
change it to swap a room's colours (day/night, a boss's palette); when it differs from the set
already loaded (`$0F8A`) the palettes and their tiles are reloaded. A second set with fewer than 7
entries loads only those; the remaining BG palettes keep their colours.

One map can be two places this way. The waterfall `0x6B` shows its left half (from Horace's camp) with set 7
and its right half, where the drop behind the falls lands, with set 0. The castle maps shared by Ebon Keep and
Ivor Tower show one town with set 7 (`STORY_ROOM_FLAGS_22DC`, bit `$22DD.6`). The World tab draws each place
in its own set (`docs/door-randomizer/pseudo-rooms.md`).
