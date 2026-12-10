---
addr: $7E:23CF
name: DOG_PALETTE
type: u16
tags: []
confidence: verified
evidence: ["cdl", "disasm"]
---
A room's own colors for the Dog: 0 = his form's palette, otherwise the palette at bank `$90`, this value + `$A7CB`.
Read by `$8F:9471`, cleared on every room load, set by the script `$92:D8FF`. The Boy's: `wram/WEAPON_PALETTE.md`.
