---
addr: 8E922B
size: 108
end: 8E9296
kind: code
category: 🧠
name: ring_menu_gear_toggle_equip
title: The armour ring's choice: put a piece on or take it off
confidence: confirmed
tags: [ring_menu, equipment, inventory, combat]
evidence: ["disasm: plays gear sfx 0x0012 via JSL $8C:82DC, reads master gear property word $C4:3894,x; if already equipped in $7E:0ABE, clears slot with TDC (toggle unequip); otherwise sets new gear ID in $0ABE; calls character_defense_and_buff_rebuild ($8F:8398) and refresh_hud_stat_blocks ($8F:857D)", "trace: executed on A button press over equipment ring menu items"]
see: [docs/disassembly/combat/defense-buffs.md, routines/character_defense_and_buff_rebuild.md]
---
The ring's item gives X = 2·armour; its record (`$C4:3894,x`) goes into the worn word of its kind by X: below `$1A` body
(`$0AC0`), below `$32` helmet (`$0AC2`), below `$4A` arm guard (`$0AC4`), from `$4A` collar (`$0ABE`). The piece already worn is taken off.
It then recalculates both characters' stats, still inside the open ring, the Boy's via `$8F:8398` and the Dog's via `$8F:857D`.
Full disassembly and clean C reconstruction: `docs/disassembly/combat/defense-buffs.md`.
