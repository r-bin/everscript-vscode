---
addr: 91CC90
size: 27
end: 91CCAA
kind: code
category: 🎮
name: alchemy_ring_put
title: Put a formula on the alchemy ring's first empty slot ($91:CC90)
confidence: confirmed
evidence: ["disasm: scans 9 ingredient slots $0AD2,X (X=8 down to 0); finds first empty slot (bit 7 set); stores ingredient ID <$12 into $0AD2,X; returns CLC on success, SEC if full; callers: formula setup $8D:B98F"]
see: ["routines/alchemy_menu_selection_loop.md"]
tags: ["alchemy","inventory","ingredient","push"]
---
Searches the 9 alchemy ingredient slots `$0AD2..$0ADA` for the first empty slot (marked with bit 7 set / `$FF`). Stores new ingredient ID into `$0AD2,X` and returns with carry clear; returns carry set if all slots are full.

Correction (v0.585.0): `$0AD2..$0ADA` is the alchemy ring's nine formula slots (`RING_EQUIPPED_ALCH_0`, 2·formula), not an ingredient list; the ingredients are `$22FF`. Put on the ring by the alchemy menu (`alchemy_menu_selection_loop`), the only caller.

Note (v0.599.0): it scans from slot 8 down, so the first formula put on an empty ring lands in the last slot. The two-player patch
hooks its one call (`$8D:BCAD`, `alchemy_put`) so that a formula on the other boy's ring is refused as if this ring were full.

Previously named `alchemy_inventory_push_ingredient_slot` (v0.599.0 renamed it for what it does).
