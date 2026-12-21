---
addr: 91CCC3
size: 21
end: 91CCD7
kind: code
category: 🎮
name: alchemy_ring_find
title: Is formula X on the alchemy ring? Carry clear and Y its slot ($91:CCC3)
confidence: confirmed
evidence: ["disasm: searches 9 active formula slots $0AD2,Y (Y=8 down to 0) for ingredient ID in X; returns with carry clear and slot in Y if found, SEC if not found; callers: formula setup $8D:B98F"]
see: ["routines/alchemy_menu_selection_loop.md"]
tags: ["alchemy","inventory","ingredient","search"]
---
Searches the 9 active alchemy formula ingredient slots `$0AD2..$0ADA` (Y=8 down to 0) for ingredient ID in X. Returns with carry clear and slot index in Y if found; returns carry set if ingredient is absent.

Correction (v0.599.0): the slots are the alchemy ring's nine formula slots (`ALCHEMY_RING`, 2·formula), X the formula; the alchemist's
menu (`$8D:BC80`) asks it before B takes a formula off (`$91:CCAB`, found) or puts it on (`$91:CC90`, not found).

Previously named `alchemy_inventory_find_ingredient_slot` (v0.599.0 renamed it for what it does).
