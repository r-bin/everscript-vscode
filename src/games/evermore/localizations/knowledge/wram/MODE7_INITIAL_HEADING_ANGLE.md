---
addr: $7E:0E78
name: MODE7_INITIAL_HEADING_ANGLE
type: u16
tags: [mode7]
confidence: verified
evidence: ["cdl", "disasm"]
---
Initial camera heading angle for Mode 7 flight scene (the high byte, 256 to a turn: `$C0` in the free flights; scenes 2 to 4 copy the word to $7E:14B0 in $80:BDCE).
