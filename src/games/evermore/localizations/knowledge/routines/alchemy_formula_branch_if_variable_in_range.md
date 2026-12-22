---
addr: 919DFA
size: 78
end: 919E47
kind: code
category: 🎮
name: alchemy_formula_branch_if_variable_in_range
title: Branch an effect script on its formula's level ($91:9DFA)
confidence: confirmed
evidence: ["disasm: reads variable $2F98,X; compares against lower bound <$16 and upper bound <$18; if in range advances PC +$14,Y by 10; else branches to destination <$1A"]
see: []
tags: ["alchemy","script","branch","range"]
---
Effect script op `$4A`: a branch on a formula's level. `FORMULA_LEVELS` (`$2F98`) indexed by 2 × formula is compared with a lowest (`<$16>`) and a
highest level (`<$18>`). Inside the range the script goes on (its PC `+$14,Y` advances by 10 bytes), outside it jumps to `<$1A>`. Heal, Cure,
Revive and others have a part per level this way (112 uses). It asks while the effect runs on the field, not at the cast.
