---
addr: 90C9FC
size: 159
end: 90CA9A
kind: code
category: ⚙️
name: cgram_dynamic_palette_frame_upload
title: Tint the Boy's and the Dog's palette while a status effect is on
confidence: likely
tags: [cgram, palette, dma, effects, ppu]
evidence: ["disasm: called from $91:BB95 during field tick; checks master palette cycle enable bit in $0100; loads dynamic palette index from active room record $0F3E; DMA-uploads updated color swatches to CGRAM via $80:85FA (REA dossier 0x90c9fc)", "disasm (v0.615.1): the two 32-byte copy loops at $90:CA0F and $90:CA38 and the three uploads behind them"]
---
Every second frame (`$0100` bit 0), for the Boy (`$0F3E`) and the Dog (`$0F40`): while a status is on (`+$9A`), copies the character's palette
from the ROM (bank `$90`, address in `$0A2F` / `$0A79`) to `$088A` / `$08AA`, lets `$90:CA9B` change it, and uploads it to CGRAM `$E0` / `$F0`.
