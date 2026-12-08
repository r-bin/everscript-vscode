---
addr: 7E2437
size: 2
kind: var
name: MAP_PALETTE_SET
title: Which set of the room's map palettes is loaded (0, 7, …)
lifetime: room
confidence: confirmed
tags: [map, palette]
evidence: ["disasm: $90:D020 loads it as the starting index into the room's palette list, loading up to 7 palettes into BG palettes 1-7", "disasm: $90:CBB3 compares it with $0F8A (loaded set) and reloads when they differ", "script: waterfall 0x6B and castle maps 0x74/0x7B/0x7C/0x7D switch between 0 and 7"]
see: [routines/load_up_to_7_tile_families_from_map_palette.md, docs/map-format/map_palette_extraction.md]
---
Starting index in the room's palette list for the active map palette set (`0` loads the first set of up to 7 BG palettes, `7` loads the second set).

Previously believed: `MAP_PALETTE_INDEX`.
