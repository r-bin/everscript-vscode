---
addr: 7E2FDE
end: 7E2FF3
kind: table
name: FORMULA_USAGE_ACID_RAIN
title: Alchemy ingredients spent, a byte per ingredient
lifetime: save
confidence: confirmed
tags: [alchemy, statistics]
evidence: ["disasm: the payment in calc_spell_power_and_cast adds each of the two quantities to the byte at `$2FDE` plus the ingredient number (8-bit `adc`), then takes it from the bag at `$22FF`", "disasm: save_slot_load and the save writer carry it in the 162-byte block from `$2F52`; no other reader found (static scan, vanilla CDL library)"]
see: [knowledge/wram/VM_SCRIPT_SLOTS.md, knowledge/wram/FORMULA_XP_ACID_RAIN.md]
---
22 bytes, `$2FDE`-`$2FF3`: how much of each ingredient the party has spent on spells. It is **not** a cast count per
formula, whatever the name of this entry and of the other `FORMULA_USAGE_*` entries says; `$2FF4` on is scratch
text. Who owns it with two boys: [docs/2p/per-boy-data.md](../../../../../../docs/2p/per-boy-data.md).
