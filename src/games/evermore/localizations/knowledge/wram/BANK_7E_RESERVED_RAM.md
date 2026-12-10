---
addr: $7E:AE00
name: BANK_7E_RESERVED_RAM
type: u8[0x51FE]
tags: [system, unused]
confidence: verified
evidence: ["cdl: 0 hits in vanilla attract/gameplay traces", "MesenCE: no read or write after boot in replay 01, guard pattern intact (docs/2p/free-memory-test.md)", "394 save states of a 7-hour playthrough: all zero"]
---
20.5 KB unallocated work RAM buffer ($7E:AE00..$7E:FFFD) in Bank $7E (unused to our knowledge).

> **Note**: Unused (to our knowledge: no recorded code reads or writes it). The boot code clears it at power-on and whenever the demo loops back to the logo. Free for hacks within the tested play: docs/2p/free-memory-test.md. Scripts reach it as save variables (16-bit offset from `$2258`); limits and uses: docs/unused-wram.md.
