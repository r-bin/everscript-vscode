---
addr: 90CDAF
size: 45
end: 90CDDB
kind: code
category: 🧠
name: palette_free_slot_search
title: Search loaded sprite palettes for asset deduplication or empty slot
confidence: confirmed
tags: [sprites, palettes, search, cgram]
evidence: ["disasm: calls $90:CE20, then tests $7E:1280, $1282, $1278, $127A for 0 and takes the first; stores the address, loads the colours ($90:CF3A); none free: $90:CE92 (re-read v0.556.1)"]
see: [docs/disassembly/entities/palette-allocator.md, routines/sprite_palette_allocator.md]
---
Second half of `sprite_palette_allocator`: empties the slots no living character uses (`$90:CE20`), then takes the first empty one of
sprite palettes 4, 5, 0, 1 (words of `$7E:1278`). With none empty it steals sprite palette 2 (`$90:CE92`).

Previously believed: scans slots 2..7 in `$7E:0DE0`.
