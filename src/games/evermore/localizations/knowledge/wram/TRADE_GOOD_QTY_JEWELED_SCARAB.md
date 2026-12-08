---
addr: 7E2521
size: 2
kind: var
name: TRADE_GOOD_QTY_JEWELED_SCARAB
title: Trade good quantity: Jeweled Scarab
lifetime: save
confidence: confirmed
tags: [item, save]
evidence: ["disasm: pause_menu_window_init reads `lda.l $7E2517,x` in $8C:BC00 name order; $8C:C41B sums the 13 words"]
---
Owned quantity of trade good **Jeweled Scarab** (`$7E:2521`, 0–99).

Previously believed: `sram_chest_flags_*` (gourd/chest bitmask).
