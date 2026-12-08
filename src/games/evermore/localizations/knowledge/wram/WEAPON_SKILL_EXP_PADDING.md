---
addr: $7E:0AF9
name: WEAPON_SKILL_EXP_PADDING
type: u8[14]
tags: [weapon, unused]
confidence: verified
evidence: ["cdl: 0 hits in vanilla attract/gameplay traces", "disasm: alignment padding / buffer"]
---
14-byte alignment padding gap (`$7E:0AF9`..`$7E:0B06`) between `LEVEL_BAZOOKA` (`$7E:0AF7`) and `BOY_CHARGE_CAPACITY` (`$7E:0B07`) (unused to our knowledge).
