---
addr: $7E:300A
name: FORMULA_USAGE_LIGHTNING_STORM
type: u16
tags: []
confidence: likely
evidence: ["disasm: the only indexed access from `$2FDE` uses the ingredient number, not the formula (routines/calc_spell_power_and_cast.md)"]
---
Wrong name: there is no cast counter per formula. `$2FDE`-`$2FF3` is a byte per ingredient spent and `$2FF4` on is
scratch text; see [FORMULA_USAGE_ACID_RAIN](FORMULA_USAGE_ACID_RAIN.md).
