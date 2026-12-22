---
addr: 91CD44
size: 131
end: 91CDC6
kind: code
category: 🧠
name: alchemy_formula_award_cast_xp_and_level_up
title: Award formula experience on cast and evaluate level-up progression
confidence: confirmed
tags: [alchemy, progression, xp, combat]
evidence: ["disasm: fetches formula level from $7E:2F98,X, queries level XP table $C4:5B9C, adds gain to $7E:2F52,X, checks >= 100 threshold, subtracts 100 on overflow, increments level up to 9, and takes a HUD message buffer $80:B37A", "trace: executed immediately after spell launch in $91:CCD8"]
see: [docs/disassembly/combat/alchemy-xp-growth.md, routines/alchemy_formula_calc_available_casts.md, routines/FORMULA_XP_PER_CAST.md]
---
Awards alchemy formula experience following a successful spell cast. Reads current level from `$7E:2F98,X`, indexes
gain table `$C4:5B9C` (`[10, 5, 4, 3, 2, 2, 1, 1, 1, 1]`), accumulates into `$7E:2F52,X`, and upon reaching 100 XP,
increments formula level (capped at Level 9) and on a level up takes a HUD text buffer (`$80:B37A`) for the message.
Full disassembly and clean C reconstruction: `docs/disassembly/combat/alchemy-xp-growth.md`.
