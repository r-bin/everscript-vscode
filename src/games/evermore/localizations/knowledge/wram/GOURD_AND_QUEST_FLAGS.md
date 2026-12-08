---
addr: 7E22D8
end: 7E22D9
kind: flags
name: GOURD_AND_QUEST_FLAGS
title: Antiqua gourd and Diamond Eye / Aegis quest flags ($22D8..$22D9)
lifetime: save
confidence: confirmed
tags: [flags, save, story]
evidence: ["script: $95:AAF6, $97:A3DA, $96:D7B6, $97:B4F3, $96:C135 set Antiqua quest bits; gourd bits follow LOOT_GOURD in rooms 0x6F and 0x35"]
---
Save RAM bitmask bytes (`$7E:22D8..$7E:22D9`) holding Antiqua gourd-opened flags and Diamond Eye / Horace / Aegis quest progression bits.

## Bits
| Byte | Bit | Mask | Name | Meaning |
|---|---|---|---|---|
| `$7E:22D8` | 6 | `$40` | `PYRAMID_DIAMOND_EYE_WON` | Rimsala defeated in Pyramid and its Diamond Eye won (`$95:AAF6`) |
| `$7E:22D8` | 7 | `$80` | `HALLS_DIAMOND_EYE_WON` | Halls of Collosia boss defeated and its Diamond Eye won (`$97:A3DA`) |
| `$7E:22D9` | 0 | `$01` | `HORACE_MET_AT_CAMP` | Horace's first talk at camp (`0x2F` step-on `#0`) has played (`$96:D7B6`) |
| `$7E:22D9` | 3 | `$08` | `AEGIS_DEFEATED` | Aegis defeated (`$97:B4F3`); closes Aegis fight triggers and updates Nobilia / Horace's camp |
| `$7E:22D9` | 5 | `$20` | `DIAMOND_EYES_STOLEN` | Diamond Eye theft scene (`0x05` step-on `#7`) has played (`$96:C135`) |

Previously believed: tail of `STORY_PROGRESSION_FLAGS_228C` (`u8[78]`).
