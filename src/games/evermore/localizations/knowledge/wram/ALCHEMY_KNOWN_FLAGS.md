---
addr: 7E2258
end: 7E225C
kind: table
name: ALCHEMY_KNOWN_FLAGS
title: Alchemy formula learned bitfield
lifetime: save
confidence: confirmed
tags: [alchemy, flags]
evidence: ["docs/item-icons.md and src/games/evermore/maps/item-icons.ts: formula 'known' bit occupies bits from $2258 alphabetically from Acid Rain (bit 0) to Super Heal (bit 34)"]
see: [knowledge/wram/VM_SCRIPT_SLOTS.md, knowledge/wram/FORMULA_XP_ACID_RAIN.md]
---
5-byte bitfield (35 bits) recording whether each of the 35 alchemy formulas has been learned by the player.

Bit allocation order is alphabetical:
- `$7E:2258`: bits 0..7: Acid Rain, Atlas, Barrier, Call Up, Corrosion, Crush, Cure, Defend
- `$7E:2259`: bits 0..7: Double Drain, Drain, Energize, Escape, Explosion, Fireball, Fire Power, Flash
- `$7E:225A`: bits 0..7: Force Field, Hard Ball, Heal, Lance, Laser, Levitate, Lightning Storm, Miracle Cure
- `$7E:225B`: bits 0..7: Nitro, One Up, Reflect, Regrowth, Revealer, Revive, Slow Burn, Speed
- `$7E:225C`: bits 0..2: Sting, Stop, Super Heal

Corrected v0.456.0: five bytes ($2258-$225C), as the learned table `$C4:5C3B` says; bits 3-7 of `$225C` are no formula's (bit 7 is a Call Bead caller's, `RING_ITEMS` sites).

`$2258` bit 0 (Acid Rain known) also gates room `0x5A`'s scene: its enter script (`$93:AF06`)
freezes the giver and calls the gift scene `$93:AE82` (which sets the bit) while the formula is
unknown. Measured 2026-12-07: with the bit set the room gives control and exit #400 fires (door walk).
