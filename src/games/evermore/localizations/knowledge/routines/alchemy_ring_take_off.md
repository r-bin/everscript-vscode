---
addr: 91CCAB
size: 24
end: 91CCC2
kind: code
category: 🎮
name: alchemy_ring_take_off
title: Take a formula off the alchemy ring: shift the slots down, the first empty ($91:CCAB)
confidence: confirmed
evidence: ["disasm: copies $0AD1,Y into $0AD2,Y decrementing Y down to 1; writes $FF into vacant top slot $0AD2; callers: formula setup $8D:B98F"]
see: ["routines/alchemy_menu_selection_loop.md"]
tags: ["alchemy","inventory","ingredient","shift"]
---
Shifts ingredient slots down to remove an item. Copies `$0AD1,Y` into `$0AD2,Y` while decrementing Y down to 1; writes `$FF` into the newly vacant top slot `$0AD2`.

Correction (v0.585.0): `$0AD2..$0ADA` is the alchemy ring's nine formula slots (`RING_EQUIPPED_ALCH_0`, 2·formula), not an ingredient list; the ingredients are `$22FF`. Called only by the alchemy menu (`alchemy_menu_selection_loop`).

Previously named `alchemy_inventory_shift_slots_down` (v0.599.0 renamed it for what it does).
