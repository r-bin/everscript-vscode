---
addr: 7E2525
size: 2
kind: var
name: TRADE_GOOD_QTY_PERFUME
title: Trade good quantity: Perfume
lifetime: save
confidence: confirmed
tags: [item, save]
evidence: ["disasm: pause_menu_window_init reads `lda.l $7E2517,x` in $8C:BC00 name order; $8C:C41B sums the 13 words"]
---
Owned quantity of trade good **Perfume** (`$7E:2525`, 0–99).

Previously believed: `sram_chest_flags_*` (gourd/chest bitmask).
