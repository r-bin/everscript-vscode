---
addr: 9098FA
size: 162
end: 90999B
kind: code
category: 🧠
name: hud_compass_needle_update
title: BG1/BG2 tilemap streamer: queue the newly exposed metatile row and column
confidence: confirmed
tags: [hud, compass, map, render, widescreen, widescreen.streaming]
evidence: ["reconstructed-c/90/9098FA_hud_compass_needle_update.c: G1 34/34 real states, walk-check on every state (2026-12-08); $90:98FA-$999B, BG1 then BG2, the BG2 column a tail JMP $99FB", "disasm: downsamples world X ($010E) and Y ($0110) via >> 4 into DP $46/$48; computes delta from previous centers $0F90/$0F8C; adds screen margin offset $0FAC; stores projected target to $0F92", "trace: executed when updating minimap blip and compass indicator"]
see: [docs/disassembly/ui/minimap-radar.md, routines/render_map_overlay_compass_hud.md, routines/hud_minimap_vram_blit.md]
---
Runs every field frame (from `$90:9876`). For BG1 and then BG2 it derives the metatile window from the scroll shadows (left = HOFS >> 4, top = (VOFS + 1) >> 4), compares it with the previous window (`$0F90`/`$0F8C`, `$0F98`/`$0F94`) and, when it moved by a cell, builds the new row (`$90:999C`, buffer `$097A`/`$09BA`, `$0FAC` cells) and the new column (`$90:99FB`, buffer `$08FA`/`$093A`, 15 cells) from the room grid `$7F:0000` and the metatile layer words, in VRAM ring order, and queues them on the VRAM DMA queue (`$013D`). Only the window the game shows (17 x 15 cells) is ever streamed. Previously believed: a compass/minimap needle update (asm read 2026-11-09).

C: `reconstructed-c/90/9098FA_hud_compass_needle_update.c`. The pointer `[$26]` is the layer's metatile word table in bank `$7F`: `$7F:0000` for BG1, `$7F:0002` for BG2. DP `$04` carries the tile word's high bits: 0 for BG1, `$0400` for BG2.
