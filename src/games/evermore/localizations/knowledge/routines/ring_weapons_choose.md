---
addr: 8E91AC
size: 67
end: 8E91EE
kind: code
category: ✨
name: ring_weapons_choose
title: The weapons ring's choice: Bazooka ammunition or WEAPON_REQUEST ($8E:91AC)
confidence: confirmed
evidence: ["disasm: plays menu confirmation sound $12 via $8C:82DC; reads formula category from $8E:0006,X; if offensive/special ($1A), calls $8E:9A2F and sets state $97 = $99C6; otherwise stores formula ID in $7E:2441 and jumps to $8E:AD67; caller: $8E:A456"]
see: [routines/play_sound_effect_direct.md, knowledge/wram/ROOM_TILESET_GRAPHIC_BANK.md]
tags: [alchemy, menu, sound]
---
Confirms an alchemy formula selection from the ring menu. Plays menu confirmation sound effect `$12` via `$8C:82DC`, validates the formula category from table `$8E:0006`, stores the confirmed formula ID into active formula slot `$7E:2441`, and commits execution via `$8E:AD67`.

Correction (v0.599.0): this is the weapons ring's choice, not an alchemy one. `ring_weapons_loop` calls it (`jsr $91AC`) on a
confirmed B; `$8E:0006,X` is the chosen ring item's `RingItem.index`, a weapon (2·weapon). The Bazooka (`$1A`) opens its ammunition
ring (`$8E:9A2F`); any other weapon goes into `WEAPON_REQUEST` (`$7E:2441`), which the field code equips (`$8F:92B2`: `WEAPON`,
`boy_load_weapon`), and the ring closes (`ring_close`). Its `rts` at `$8E:91E7` (carry set there) returns to the loop. The two-player
patch hooks `$8E:91D0` (`ring_pick`, docs/2p/two-player-mode.md). The name stays for the C and the patches that name it.

Previously named `alchemy_formula_select_and_confirm` (v0.599.0 renamed it for what it does).
