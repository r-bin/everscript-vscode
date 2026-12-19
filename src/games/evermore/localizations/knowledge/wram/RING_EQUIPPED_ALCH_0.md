---
addr: $7E:0AD2
name: RING_EQUIPPED_ALCH_0
type: u8
tags: []
confidence: verified
evidence: ["cdl", "disasm"]
---
Alchemy Subsystem: Equipped formula ID in active Ring Menu quick-cast slot 0.

The byte is 2 x the formula's number (alphabetical, Acid Rain 0), as it indexes word tables (`FORMULA_RING_ITEMS`);
bit 7 set = empty. Measured v0.552.0: `$0C`, `$1E`, `$24` show Cure, Flash and Heal; odd values draw garbage.

Written only by the alchemy menu (`alchemy_menu_selection_loop`, through `alchemy_inventory_push_ingredient_slot` and `alchemy_inventory_shift_slots_down`) and emptied at a new game (`alchemy_inventory_slots_clear`); learning a formula sets only its bit in `$2258`. The menu runs inside an open ring (its Alchemy option) or from script opcode `$63`. The two-player patch's `OWN_ALCHEMY_RING` swaps a second boy's copy in around both (docs/2p/two-boys.md).
