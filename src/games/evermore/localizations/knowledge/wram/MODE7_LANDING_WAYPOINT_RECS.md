---
addr: $7E:237F
name: MODE7_LANDING_WAYPOINT_RECS
type: u16[5]
tags: [mode7, flight, scripts]
confidence: verified
evidence: ["disasm", "cdl"]
---
Mode 7 / Flight Subsystem: Array of 5 16-bit registers staging landing destination region ID, world X/Y landing coordinates, heading angle, and elevation parameters ($7E:237F..$7E:2388, 10 bytes; configured by Windwalker flight scripts at $92:A411 and $95:932F). In the pyramid `$7E:2381`-`$7E:2388` are where the two were left: the Dog's x, y, the Boy's x, y (saved by `$92:A411` / `$92:A3F3`, put back by `$92:A422` / `$92:A404`; `docs/2p/one-character-scenes.md`). Also reused in Prehistoria `0x59` (Quicksand Field) as a fall counter: `$93:a59a` forces the first sandpit fall (`== 0`) to Pit 0 and `$93:a817` increments `$7E:237F` after tutorial text.

