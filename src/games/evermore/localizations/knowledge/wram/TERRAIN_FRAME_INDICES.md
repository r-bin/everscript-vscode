---
addr: $7E:107E
name: TERRAIN_FRAME_INDICES
type: u8[80]
tags: []
confidence: verified
evidence: ["cdl", "disasm"]
---
The state wanted for each of up to 80 map objects, as a script set it (opcodes 0x5C, 0x5F, 0x60, 0x61). What is shown is TERRAIN_THRESHOLDS (`$7E:10CE`), which follows it step by step.
