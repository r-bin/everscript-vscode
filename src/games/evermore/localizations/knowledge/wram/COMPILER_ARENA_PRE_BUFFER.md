---
addr: $7E:2559
name: COMPILER_ARENA_PRE_BUFFER
type: u8[161]
tags: [system, unused]
confidence: verified
evidence: ["cdl: 0 hits in vanilla attract/gameplay traces", "disasm: alignment padding / buffer", "guard pattern intact: 22,942 frames from power-on and 20 points of a 7-hour playthrough, snes9x core (docs/unused-wram.md)"]
---
161-byte unreferenced memory buffer (`$7E:2559..$7E:25F9`) preceding the door-walk harness scratch words (`$7E:25FA..$25FF`) and `COMPILER_ARENA_PRE_BUFFER_TAIL`.

> **Not saved**: the save DMA's last block ends at `$2532` (`$8D:B444`, `ldy #$0020` from `$2513`).
