---
addr: 91D800
size: 136
end: 91D887
kind: code
category: 🧠
name: alchemy_deduct_ingredients_and_award_xp
title: Not a routine - data; the ingredient payment is in the tail of calc_spell_power_and_cast
confidence: guess
tags: [combat, alchemy, inventory, xp]
evidence: ["cdl: the bytes here are read as data, never executed", "disasm: the payment and experience this entry once described are in the routine entered by calc_spell_power_and_cast (`$91:CCD8`)"]
see: [routines/calc_spell_power_and_cast.md, routines/ALCHEMY_COST_DATA.md, knowledge/wram/ING_QTY_WAX.md]
---
`$91:D800` is a data table, not code. What was described here happens in
[calc_spell_power_and_cast](calc_spell_power_and_cast.md): the formula gains experience (`$2F52`, level `$2F98`), each
ingredient's quantity (ROM table `$C4:601F`) is added to its spent counter at `$2FDE` and taken from `$22FF`.
