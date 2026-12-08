---
addr: 7E228C
end: 7E22D7
kind: flags
name: SNIFF_SPOT_FLAGS
title: Persistent dog sniff-spot claimed flags ($228C..$22D7)
lifetime: save
confidence: likely
tags: [flags, save, dog, script]
evidence: ["scan: 573 bit writes in $228C..$22D9 follow LOOT_NATURE across all 127 room scripts", "script: non-sniff exceptions include $22AB:6 (room 0x38 landing) and $22B2:1..6 (room 0x65 swamp paths)"]
---
Save RAM bitmask array (`$7E:228C..$7E:22D7`, 76 bytes) storing one "already sniffed" bit per dog sniff spot (`LOOT_NATURE`), room by room, plus a few embedded room-state exceptions.

## Bits
| Byte | Bit | Mask | Name | Meaning |
|---|---|---|---|---|
| `$7E:2292` | 4 | `$10` | `VILLAGE_ASH_PILE_SNIFFED` | Fire Eyes' Village ash pile sniffed (regrows after `$0258` frames via `$22F7`) |
| `$7E:22AB` | 6 | `$40` | `JUNGLE_LANDING_PLAYED` | Act 1 south jungle landing scene (room `0x38`) has played |
| `$7E:22B2` | 1 | `$02` | `SWAMP_PLOP_PATH_1_STEPPED` | Swamp (room `0x65`) path 1 stepped (`y=91`, objects `0x17..0x23`) |
| `$7E:22B2` | 2 | `$04` | `SWAMP_PLOP_PATH_2_STEPPED` | Swamp (room `0x65`) path 2 stepped (objects `0x24..0x26, 0x31`) |
| `$7E:22B2` | 3 | `$08` | `SWAMP_PLOP_PATH_3_STEPPED` | Swamp (room `0x65`) path 3 stepped (objects `0x27..0x29, 0x34`) |
| `$7E:22B2` | 4 | `$10` | `SWAMP_PLOP_PATH_4_STEPPED` | Swamp (room `0x65`) path 4 stepped (objects `0x2A, 0x2B, 0x33`) |
| `$7E:22B2` | 5 | `$20` | `SWAMP_PLOP_PATH_5_STEPPED` | Swamp (room `0x65`) path 5 stepped (objects `0x2C, 0x2D, 0x32`) |
| `$7E:22B2` | 6 | `$40` | `SWAMP_PLOP_PATH_6_STEPPED` | Swamp (room `0x65`) path 6 stepped (objects `0x2E..0x30`) |
| `$7E:22C8` | 1 | `$02` | `DARK_FOREST_CELL_12_MUSHROOM_SNIFFED` | Dark Forest cell 12 (`0x0C`) mushroom sniffed |
| `$7E:22C8` | 2 | `$04` | `DARK_FOREST_CELL_92_MUSHROOM_SNIFFED` | Dark Forest cell 92 (`0x5C`) mushroom sniffed |
| `$7E:22C8` | 3 | `$08` | `DARK_FOREST_CELL_175_MUSHROOM_SNIFFED` | Dark Forest cell 175 (`0xAF`) mushroom sniffed |
| `$7E:22C8` | 4 | `$10` | `DARK_FOREST_CELL_18_IRON_SNIFFED` | Dark Forest cell 18 (`0x12`) iron sniffed |
| `$7E:22C8` | 5 | `$20` | `DARK_FOREST_CELL_101_IRON_SNIFFED` | Dark Forest cell 101 (`0x65`) iron sniffed |
| `$7E:22C8` | 6 | `$40` | `DARK_FOREST_CELL_61_FEATHER_SNIFFED` | Dark Forest cell 61 (`0x3D`) feather sniffed |
| `$7E:22C8` | 7 | `$80` | `DARK_FOREST_CELL_131_FEATHER_SNIFFED` | Dark Forest cell 131 (`0x83`) feather sniffed |
| `$7E:22C9` | 0 | `$01` | `DARK_FOREST_CELL_188_FEATHER_SNIFFED` | Dark Forest cell 188 (`0xBC`) feather sniffed |
| `$7E:22C9` | 1 | `$02` | `DARK_FOREST_CELL_52_ROOTS_SNIFFED` | Dark Forest cell 52 (`0x34`) roots sniffed |
| `$7E:22C9` | 2 | `$04` | `DARK_FOREST_CELL_75_ROOTS_SNIFFED` | Dark Forest cell 75 (`0x4B`) roots sniffed |
| `$7E:22C9` | 3 | `$08` | `DARK_FOREST_CELL_152_ROOTS_SNIFFED` | Dark Forest cell 152 (`0x98`) roots sniffed |
| `$7E:22C9` | 4 | `$10` | `DARK_FOREST_CELL_136_ACORNS_SNIFFED` | Dark Forest cell 136 (`0x88`) acorns sniffed |
| `$7E:22C9` | 5 | `$20` | `DARK_FOREST_CELL_107_ASH_SNIFFED` | Dark Forest cell 107 (`0x6B`) ash sniffed |
| `$7E:22C9` | 6 | `$40` | `DARK_FOREST_CELL_47_BRIMSTONE_SNIFFED` | Dark Forest cell 47 (`0x2F`) brimstone sniffed |
| `$7E:22C9` | 7 | `$80` | `DARK_FOREST_CELL_78_BRIMSTONE_SNIFFED` | Dark Forest cell 78 (`0x4E`) brimstone sniffed |

Previously believed: part of `STORY_PROGRESSION_FLAGS_228C` (`u8[78]`).
