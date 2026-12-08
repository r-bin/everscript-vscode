---
addr: 7E1516
size: 2
kind: var
name: HDMA_SCANLINE_TABLE_INDEX
title: HBlank IRQ / HDMA scanline table step index
lifetime: room
confidence: confirmed
tags: [graphics, ppu]
evidence: ["disasm: hblank_color_gradient_init_line_32 ($90:9C33) increments $1516 by 2, adds to HDMA_ACTIVE_BANK_PTR, and resets with stz; hblank_color_gradient_dma_setup zeroes it"]
---
Byte index into the active HBlank IRQ / HDMA color gradient scanline table (`$7E:1516`). Incremented by `2` per scanline step and reset to `0` at table end.

Previously believed: `HDMA_DOUBLE_BUFFER_ALIGN_PAD` (alignment pad).
