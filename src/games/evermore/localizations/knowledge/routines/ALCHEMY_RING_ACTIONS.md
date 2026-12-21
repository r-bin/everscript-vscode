---
addr: 8EA777
size: 6
end: 8EA77C
kind: table
category: 📋
name: ALCHEMY_RING_ACTIONS
title: Formula → its cast routine
confidence: confirmed
tags: ["ring-menu","table"]
evidence: ["disasm v0.455.0: $8E:A76B jsr ($A777,x) in ring_alchemy_loop, X = the formula item's index (+6, 2·formula)"]
see: ["docs/open-evermore/resources.md"]
---
36 words (the 35 formulas in index order, Acid Rain first, then one more), code follows. Most are `alchemy_cast_action_direct_targeting` or `alchemy_cast_action_area_targeting`. Open Evermore: `menus/alchemy_actions/`.

Previously believed: "CDL pointer table ($8E:A777)" (ptrs_8EA777).

## The call and its caster (2026-12-19)
The call sits at `$8E:A76B`, after `lda RING_ITEM_POINTERS,x : tax : lda RingItem.index,x : tax` (`$8E:A761`-`$8E:A76A`).
Every cast routine takes its caster from `RING_MENU_CALLER_ACTOR` (`$05A7`): `alchemy_cast_action_direct_targeting` copies it to
`$4C` before `calc_spell_power_and_cast` (`$8E:87A1`), and the others read it at `$8E:867F`-`$8E:8CF1`. On return, carry set leaves
the ring (`$8E:A773` rts), carry clear goes on (`jmp $8E:A6CD`), and the ring reads A as well. A cast does not return: it ends in
`ring_close`, which resets the stack from `$0B1F` and writes the caster's `+$90`. The Party tab's two boys set `$05A7` around this
call to the boy whose player steers the ring (v0.584.0); with the Dog's record as the caster the cast pose and the spell work.
