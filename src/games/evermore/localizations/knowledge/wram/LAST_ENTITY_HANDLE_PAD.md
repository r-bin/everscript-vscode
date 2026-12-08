---
addr: $7E:244B
name: LAST_ENTITY_HANDLE_PAD
type: u8
tags: [entity, unused]
confidence: verified
evidence: ["cdl: 0 hits in vanilla attract/gameplay traces", "disasm: alignment padding / buffer"]
---
1-byte alignment gap (`$7E:244B`) preceding `CURRENT_MAP_ENTRANCE_ID` (`$7E:244C`) (unused to our knowledge).

> **Note**: Unused (to our knowledge: never addressed or written by any instruction in the ROM). Serves as structural alignment padding or reserved space in the SNES WRAM layout.
