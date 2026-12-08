---
addr: 7E4F37
end: 7E4FE4
kind: struct
name: ENTITY_COMPANION_DOG
title: Companion entity record (Dog)
lifetime: session
confidence: confirmed
tags: [entity, player, party]
evidence: ["disasm: Dog entity record linked directly before the Boy in entity list; offsets +$1A (x) and +$1C (y) hold dog world coordinates", "src/games/evermore/emulator/bottom-bar-views.ts: reads $7E4F51/$7E4F53 for coordinates and manipulates flags at $7E4F47/$7E4F48"]
see: [knowledge/wram/ENTITY_PLAYER_BOY.md, knowledge/wram/ACTIVE_ENTITY_HEAD.md]
---
Active entity instance record for the player's canine companion (the Dog).

## Key Fields
| offset | size | name | meaning |
|---|---|---|---|
| +$06 | 2 | SPRITE_ADDR | Sprite graphic definition address |
| +$08 | 1 | SPRITE_BANK | Sprite ROM bank ($C0..$DF) |
| +$10 ($7E:4F47) | 2 | STATE_FLAGS | Entity state and control flags (same bits as `ENTITY_PLAYER_BOY`: `$0002 INVINCIBLE`, `$0020 SCRIPT_CONTROLLED`, `$0400 NO_CLIP`) |
| +$1A ($7E:4F51) | 2 | POS_X | World X coordinate in pixels |
| +$1C ($7E:4F53) | 2 | POS_Y | World Y coordinate in pixels |
| +$1E ($7E:4F55) | 2 | POS_Z | Elevation / Z coordinate in pixels |
| +$2A ($7E:4F61) | 2 | CURRENT_HP | Entity current health |
| +$5E ($7E:4F95) | 2 | NEXT_ENTITY | Pointer to next entity in linked list (points to Boy at $7E:4E89) |
| +$60 ($7E:4F97) | 2 | CHAR_TYPE_PTR | Low 16 bits of pointer to character master struct in bank $8E |

The other fields sit at the same offsets as in the boy's record (`knowledge/wram/ENTITY_PLAYER_BOY.md`, More fields; the record is $AE bytes).
