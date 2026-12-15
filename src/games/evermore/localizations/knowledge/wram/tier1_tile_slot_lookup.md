---
addr: 7E7D51
end: 7E95A4
size: 6228
kind: buffer
name: tier1_tile_slot_lookup
title: Dynamic OBJ VRAM LRU allocation lookup table ($7E:7D51..$7E:95A4)
lifetime: room
confidence: confirmed
tags: [sprites, vram, lru, tiles]
evidence: ["disasm: 5 Bank-$80 sites ($80:915E, $80:916C, $80:932F, $80:933D, $80:A4D8) index $7E:7D51,X by 8x8 block ID", "docs: docs/disassembly/entities/sprite-clip-cull.md documents dynamic OBJ VRAM LRU allocation"]
see: [knowledge/wram/tier1_cache_slot_tiles.md, knowledge/wram/tier2_tile_slot_lookup.md, docs/disassembly/entities/sprite-clip-cull.md]
---
6,228-byte nominal dynamic 8×8 OBJ VRAM forward lookup table in Bank `$7E` (`$7E:7D51`..`$7E:95A4`), mapping 8×8 block IDs (`X`) to 128-slot VRAM cache indices.

Vanilla has 6,265 8×8 blocks (`0..6264`), already spilling 37 bytes into `TIER1_CACHE_SLOT_TILES` (`$7E:95A5`); adding custom 8×8 blocks reaching `id >= 6484` (`$7E:7D51 + 6484 = $7E:96A5`) overwrites `OBJ_TILE_LRU_PREV` (`$7E:96A5`) unless relocated. Open Evermore (`sprite-blocks.mts`) relocates all five Bank-`$80` operands (`$80:915F`, `$80:916D`, `$80:9330`, `$80:933E`, `$80:A4D9`) into tested-free Bank `$7E` WRAM (`$7E:CE00+`) when `sprite_blocks_8` grows past 6,265.
