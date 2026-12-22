---
addr: 8F8692
size: 46
end: 8F86BF
kind: code
category: 🧠
name: combat_award_exp_and_check_level_up
title: Tail of award_kill_money - adds money and shows the large-gain message (not experience)
confidence: confirmed
tags: [economy, combat]
evidence: ["disasm: adds the enemy record +$27 to `$0AC6` + `$2348` (money), carry into `$0AC8`; a gain of `$01F4` or more builds a message with the currency name", "disasm: experience goes through `$8F:827A`, a different routine"]
see: [docs/disassembly/combat/exp-level-up.md, routines/alloc_circular_hud_text_buffer_slot.md, routines/strcpy_24bit_pointers.md]
---
The rest of [award_kill_money](award_kill_money.md): the amount is **money**, not experience, and the message is for a
gain of 500 or more, not a level up. The name is from an earlier misreading.
