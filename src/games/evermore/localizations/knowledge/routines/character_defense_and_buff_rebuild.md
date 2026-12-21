---
addr: 8F8398
size: 156
end: 8F8433
kind: code
category: 🧠
name: character_defense_and_buff_rebuild
title: Recompute party defensive attributes, clamp Max HP to 999, and evaluate buffs
confidence: verified
tags: [stats, combat, defense, buff, reconstructed-c, g1-pass]
evidence: "[\"disasm: clamps Max HP from $8C:919D,x / $8C:91A7,x to 999 ($03E7 in $0A35) and clamps current HP $4EB3; computes Evade $0A3F with gear $4F29; tests Barrier buff in $2262 bit 7 for MDef $0A41 with gear $4F2B; tests Reflect buff in $2263 bit 2 for MEvade $0A43 with gear $4F31; tests Speed buff in $2262 bit 0 for Critical $0A45 with gear $4F37\", \"trace: executed when equipping armor or when defensive status buffs are applied\"]; G1 pass (17/17 reference states, 272/272 fuzzed states, mutation caught)"
see: [docs/disassembly/combat/defense-buffs.md, docs/disassembly/entities/level-growth.md, routines/ring_menu_gear_toggle_equip.md]
---
Recomputes party combat defense attributes: enforces 999 Max HP cap (`$0A35`) and clamps
current HP (`$4EB3`), calculates Physical Evade (`$0A3F`), Magic Defense (`$0A41`) gated by
Barrier buff, Magic Evade (`$0A43`) gated by Reflect buff, and Critical Hit Rate (`$0A45`)
gated by Speed/Agility buff.
Full disassembly and clean C reconstruction: `docs/disassembly/combat/defense-buffs.md`.

## Which stat is which (2026-12-21)
Read with the record's readers, the words are: `$0A3F` (`+$19`) the **attack**, which `scale_damage_by_stamina` reads for every
strike. This routine adds the held weapon's `WeaponRecord.attack` to it, plus a quarter for school 0 (`$8F:8485`-`$8F:84B4`, `WEAPON_SCHOOL`).
`$0A41` (`+$1B`) is the defence, a quarter of which `physical_damage_into_pending_0x76` takes off a hit. The names *Evade* / *Magic Defense*
above for these two words come from an earlier read and are wrong (the bound C already says attack and defense). The Dog's
counterpart, `companion_stats_scaling_and_form_rebuild`, adds no weapon. The Party tab's second boy gets one at strike time (`weapon_power`, docs/2p/two-player-mode.md).
