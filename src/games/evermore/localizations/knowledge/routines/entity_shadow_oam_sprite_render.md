---
addr: 90DB9E
end: 90DC20
size: 131
kind: code
category: 🧠
name: entity_shadow_oam_sprite_render
title: The projectile pool's sprite pass: a depth-sorted sprite node per live projectile with a sprite
confidence: confirmed
tags: [combat, entity, graphics, sprites]
evidence: ["disasm $90:DB9E-$DC1F: PEA $7E7E; records $6387..$64E7 step $2C; +$10 and +$07 tested; node from $1276 filled at +$0D/+$0C/+$0A/+$04/+$06/+$08; JSL $80:960A; off-screen key (BIT #$FE00) skips", "reconstructed-c/90/90DB9E_entity_shadow_oam_sprite_render.c: G1 34/34 real, 544/544 fuzzed, walk-check on every state (2026-12-08)"]
see: [routines/projectile_pool_update.md, routines/oam_depth_sorted_sprite_insert_node.md]
---
The old name is wrong: nothing here draws shadows. This is the projectile pool's sprite pass. It sets DB to `$7E` and
restores the caller's at the end. It walks the 8 projectile records (`$2C` bytes from `$6387` to `$64E7`, as
`projectile_pool_update` does). For each record that is live (`+$10`, the owner, not 0) and has a sprite (`+$07` not 0),
it fills the sprite node the free list `$1276` offers, then inserts it in depth order (`$80:960A`):

- node `+$0D` = the sprite word `+$07`, then node `+$0C` = the record's `+$06` word. The two stores overlap at `+$0D`.
- node `+$0A` = `+$0C | $C030` (attributes).
- node `+$04` = the depth key: `((+$12 & $30) ^ $30) * 2 + $40 + (+$16 >> 4)` - camera y (DP `$5B`), then + `$80`.
  A key with any of bits 9-15 set before the `+ $80` skips the record: it is off screen.
- node `+$06` = `(+$14 >> 4)` - camera x (DP `$59`).
- node `+$08` = `((+$16 - +$18) >> 4)` - camera y. The height `+$18` lifts the sprite.

Positions are in 1/16 pixel. C: `reconstructed-c/90/90DB9E_entity_shadow_oam_sprite_render.c`; the insert stays a ROM
call, because the recomp hooks it (HleOamInsertNode).
