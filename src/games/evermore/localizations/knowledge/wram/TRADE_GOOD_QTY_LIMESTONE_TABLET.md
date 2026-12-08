---
addr: 7E2523
size: 2
kind: var
name: TRADE_GOOD_QTY_LIMESTONE_TABLET
title: Trade good quantity: Limestone Tablet
lifetime: save
confidence: confirmed
tags: [item, save]
evidence: ["disasm: pause_menu_window_init reads `lda.l $7E2517,x` in $8C:BC00 name order; $8C:C41B sums the 13 words"]
---
Owned quantity of trade good **Limestone Tablet** (`$7E:2523`, 0–99).

Previously believed: `sram_chest_flags_*` (gourd/chest bitmask).
