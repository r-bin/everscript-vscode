---
addr: $7E:97A9
name: tier2_tile_slot_lookup
type: u8[4783]
tags: [sprites, vram, cache]
confidence: confirmed
evidence: ["disasm: 5 Bank-$80 sites ($80:923D, $80:924B, $80:93D9, $80:93E7, $80:9721) index $7E:97A9,X by 16x16 block ID", "MesenCE: adding >=122 new 16x16 blocks (id >= 4975) writes into $7E:AB18 (VRAM_TILE_LRU_PREV) and collapses the 96-slot LRU queue unless relocated"]
---
Tier 2 dynamic 16×16 sprite block forward lookup table (`$7E:97A9`..`$7E:AA57`, 4,783 nominal bytes), mapping 16×16 block IDs (`X`) to 96-slot VRAM cache indices.

Because vanilla has 4,854 16×16 blocks (`0..4853`), IDs `4783..4853` already spill 71 bytes into `TIER2_CACHE_SLOT_TILES` (`$7E:AA58`..`$7E:AB17`), causing harmless cache misses; adding custom blocks with `id >= 4975` (`$7E:97A9 + 4975 = $7E:AB18`) overwrites `VRAM_TILE_LRU_PREV` (`$7E:AB18`), creating cycles in the LRU list and corrupting VRAM/OAM. Open Evermore (`sprite-blocks.mts`) relocates all five Bank-`$80` operands (`$80:923E`, `$80:924C`, `$80:93DA`, `$80:93E8`, `$80:9722`) to `$7E:CE00+` when `sprite_blocks_16` grows past 4,854.
