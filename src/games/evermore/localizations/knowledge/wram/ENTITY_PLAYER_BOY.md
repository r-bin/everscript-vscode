---
addr: 7E4E89
end: 7E4F36
kind: struct
name: ENTITY_PLAYER_BOY
title: Main player entity record (Boy)
lifetime: session
confidence: confirmed
tags: [entity, player, party]
evidence: ["evs: the everscript compiler's ATTRIBUTE enum (in/core/.../03_sprites.evs) gives _BOY = $4E89, _DOG = $4F37 ($AE apart) and the field offsets below (soe://tags/boy)", "disasm: CONTROLLED_CHARACTER_PTR ($7E:0F42) defaults to $7E:4E89; entity offsets +$1A (x) and +$1C (y) hold player world coordinates", "src/games/evermore/emulator/bottom-bar-views.ts: reads $7E4EA3/$7E4EA5 for player coordinates and manipulates flags at $7E4E99/$7E4E9A"]
see: [knowledge/wram/CONTROLLED_CHARACTER_PTR.md, knowledge/wram/ACTIVE_ENTITY_HEAD.md]
---
Active entity instance record for the controlled player (the Boy).

## Key Fields
| offset | size | name | meaning |
|---|---|---|---|
| +$06 | 2 | SPRITE_ADDR | Sprite graphic definition address |
| +$08 | 1 | SPRITE_BANK | Sprite ROM bank ($C0..$DF) |
| +$10 ($7E:4E99) | 2 | STATE_FLAGS | Entity state and control flags (see `## Bits` below) |
| +$1A ($7E:4EA3) | 2 | POS_X | World X coordinate in pixels |
| +$1C ($7E:4EA5) | 2 | POS_Y | World Y coordinate in pixels |
| +$1E ($7E:4EA7) | 2 | POS_Z | Elevation / Z coordinate in pixels |
| +$2A ($7E:4EB3) | 2 | CURRENT_HP | Entity current health |
| +$5E ($7E:4EE7) | 2 | NEXT_ENTITY | Pointer to next entity in linked list (or $0000) |
| +$60 ($7E:4EE9) | 2 | CHAR_TYPE_PTR | Low 16 bits of pointer to character master struct in bank $8E |

## More fields (offsets from the compiler's ATTRIBUTE enum; the dog's record has the same layout)
| offset | size | name | meaning |
|---|---|---|---|
| +$0C ($7E:4E95) | 2 | PALETTE | Palette in use |
| +$14 ($7E:4E9D) | 1 | FLAGS_5 | Protection bits: $01 aura, $02 force field, $04 barrier, $08 atlas-glitch invincibility, $10 reflect, $20 mute (compiler ATTRIBUTE_FLAGS; the practice ROM's fake_atlas() sets $08, the emulator's Atlas cheat too) |
| +$18 ($7E:4EA1) | 2 | Z_LEVEL | Elevation plane |
| +$20 ($7E:4EA9) | 2 | VELOCITY | Movement speed |
| +$22 ($7E:4EAB) | 2 | FACE_DIRECTION | Facing |
| +$2E ($7E:4EB7) | 2 | STAMINA | Attack charge / stamina |
| +$36 ($7E:4EBF) | 2 | DAMAGE_SOURCE | Who dealt the last damage |
| +$46 ($7E:4ECF) | 2 | STATUS_ID_1 | First status effect |
| +$76 ($7E:4EFF) | 2 | LAST_DAMAGE | Last damage taken |
| +$94 ($7E:4F1D) | 2 | XP_REQUIRED | Experience needed for the next level |
| +$9A ($7E:4F23) | 2 | STATUS_GLOW_BITS | Active status effect outline glow bits |
| +$A0–$A6 ($7E:4F29–4F2F) | 2 each | BOOST_ATTACK / DEFEND / EVADE / HIT | Temporary stat boosts |

## Bits (`+$10` `STATE_FLAGS`)
| Mask | Name | Meaning |
|---|---|---|
| `$0002` | `INVINCIBLE` | Character takes no damage (script attribute command and invincibility cheat) |
| `$0020` | `SCRIPT_CONTROLLED` | Set while a script drives the character (`walk`, `control(NONE)`, freeze); Select will not switch and enemy strikes pass over |
| `$0400` | `NO_CLIP` | No-clip / phasing collision bypass (`+$11` bit `$04`) |
