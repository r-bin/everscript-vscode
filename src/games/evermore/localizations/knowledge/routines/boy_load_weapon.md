---
addr: 8F81C9
size: 177
end: 8F8279
kind: code
name: boy_load_weapon
title: Load the held weapon's animations and palette into the Boy's record
confidence: verified
tags: [entities, weapons, sprites, reconstructed-c, g1-pass]
evidence: "[\"disasm: X = weapon index (×2); X = $1A (Bazooka) takes `$C4:388E[$2349]`, else `$C4:3874[X]`: a 36-byte entry in bank $C4; +$06 → $0A39 (record +$13), +$08-+$14 → $0A58-$0A64 (+$32-+$3E), +$16 → $0A6E (+$48), +$18 → $0A66 (+$40), +$1A/+$1C → $1460/$1462, +$04 (unless $23CD) → $0A2F (+$09), then $90:CF3A\"]; G1 pass (9/9 reference states, 0/0 fuzzed states, mutation caught)"
see: [routines/character_records.md, routines/weapon_entries.md]
---
Equipping a weapon rewrites the Boy's WRAM record (`$0A26`) from the weapon's entry: its stand,
walk, run and four attack animations, its dodge (`+$48`) and knockback (`+$40`), its range
(`+$13`) and its palette (`+$09`), which it loads at once. The Bazooka picks its entry by the
ammo it holds (`$2349`). `sprites/character-model.ts` reads the same entries.

## Note (2026-11-28)
X = 0 (the fist) is not a weapon record: loading it fills the Boy's record from unrelated bytes and the game hangs.
It happens if `EQUIPPED_WEAPON` is 0 while `PACIFIED` is 0 and the loaded-weapon word is `$FFFF` (reproduced in
MesenCE); vanilla's "no weapon" state sets `PACIFIED` instead.

## Who chooses the Boy's colors (2026-12-10)
Two places, both run by the per-tick check `$8F:92EF`: here from the weapon's entry, and at `$8F:9342` for the unarmed Boy
(constant `$AD0B`). Both take `WEAPON_PALETTE` (`$23CD`) + `$A7CB` instead when it is not 0. The check only
reloads when `$1434` (the weapon loaded last) differs from `EQUIPPED_WEAPON`, so writing `$FFFF` there, or asking for the
weapon again through `$2441`, makes him choose again. Record 58 (Bad Boy) has the same animations as weapon entries 2-4:
he is the Boy in another palette. The Party tab (v0.553.0) gives the Boy his colors per act at these two places.

## The Boy's pictures (2026-12-11)
Every main sprite his animation scripts name lies in `$CA:0003`-`$CB:17DC` (945 sprites; scripts `$C7:0DDF`-`$C7:33EB`), and no other script names
one from there (scan of all 783 animations). So his picture can be told from any other by its address. All characters are drawn at
`$8F:C6C5` (`sprite_sorting_canopy_occlusion_and`), from `+$06` (sprite) and `+$09` (the second one, mostly the shadow). The Party tab swaps the
Boy's picture there and leaves his scripts alone.

## The stats record's fields it writes (2026-12-19)
Shared names (play-start `evermore-ram.asm`, struct macro `character_stats`): `BoyStats` `$0A26`, `DogStats` `$0A70`, `.palette`
`+$09`, `.anims` `+$32`-`+$41` (stand, walk, run, attacks 0-3, knockback), `.dodge` `+$48`; `SPRITE_PALETTES` `$1278` with
`SPRITE_SLOT_BOY` `$0C`, `SPRITE_SLOT_DOG` `$0E`. It also writes `+$46` = `$414E` (meaning not read; the Dog's stays 0 and a Dog-record caster still casts),
`$4EFD` = `$0C0C` and `$4E95` = `$000C` (the Boy's character record). `dog_load_form` fills the same fields of the Dog's record, so
the Party tab's second boy mirrors the Boy's weapon by copying `+$32`-`+$40`, `+$48` and `+$09` (v0.584.0).
