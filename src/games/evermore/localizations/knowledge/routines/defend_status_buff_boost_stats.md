---
addr: 91B137
size: 145
end: 91B1C7
kind: code
category: 🧠
name: defend_status_buff_boost_stats
title: Apply Defend / status buff stat boosts and configure countdown duration
confidence: confirmed
tags: [combat, status-effects, defend, buffs, stats]
evidence: ["disasm: $91:B137 reads spell final power from +$2A, sets boost_param in status slot +$04, sets duration timer (3600 frames = 60s), sets outline glow bit 0x0002 in entity+$9A, and triggers character_defense_and_buff_rebuild via $8F:8398", "docs/disassembly/combat/defense-barrier.md", "docs/disassembly/combat/defense-buffs.md"]
see: [routines/STATUS_EFFECT_APPLY_REMOVE_DISPATCH.md, routines/status_effect_apply.md, routines/character_defense_and_buff_rebuild.md, docs/disassembly/combat/defense-barrier.md]
---
Applies defensive statistical boosts for Defend and related alchemy formulas:
1. Reads calculated Final Power from spell slot `+0x2A`.
2. Stores the boost value in the entity's status slot parameter field (`+$04`).
3. Sets standard 3600-frame (60.0s) countdown timer in the slot (`+$02`).
4. Activates entity outline color cycling shader bit in `entity->outline_glow_bits` (`+$9A`).
5. Invokes `character_defense_and_buff_rebuild` (`$8F:8398`) to immediately recalculate effective physical and magical defense ratings.

The entry's second part is another status: `$91:B167` is the tick of status `$40`, **Regrowth** (one HP, then a wait of 60 − 6 ×
its level ticks, read at `$91:B193` from `$7E2F98+$36`; ends past 3,600 ticks). Y is the character at its start only: drawing
the new HP (`$8F:9144`) overwrites it. `$91:B153`–`$91:B166` is text, not code.
