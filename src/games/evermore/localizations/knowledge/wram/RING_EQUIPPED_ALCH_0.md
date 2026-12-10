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
