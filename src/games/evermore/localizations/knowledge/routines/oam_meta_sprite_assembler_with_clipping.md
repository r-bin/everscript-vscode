---
addr: 809040
end: 80904C
size: 13
kind: code
category: 🧠
name: oam_meta_sprite_assembler_with_clipping
title: Draw a sprite frame into the OAM buffer with the caller's attribute mask (bit 0 cleared)
confidence: confirmed
tags: [sprite, oam, widescreen, widescreen.oam, widescreen.cull]
evidence: ["disasm: SEP #$30; LDA #$01; TRB $07; LDA [$26]; BEQ $903D (RTL), else falls into $904A, the body direct_sprite_draw_oam ($80:9033) enters with $07 = $CE (whole body read 2026-12-08)", "C: reconstructed-c/80/809033_direct_sprite_draw_oam.c passes G1 (32 real, 485 fuzzed states) and the recomp walk check (2026-12-08)"]
see: [routines/direct_sprite_draw_oam.md, routines/oam_meta_sprite_assembler_continue.md]
---
The second entry of the sprite assembler (`direct_sprite_draw_oam`, `$80:9033`): the same body, but the attribute
mask in `$07` is the caller's with bit 0 cleared (`TRB $07`), where the first entry sets it to `$CE`. Bit 0 of an OAM
attribute selects the second sprite name table, so a chunk drawn through this entry cannot select it from its own flags;
for 16x16 chunks the slot's table (`$80:9479`) still sets it.

Returns at once (16-bit A, X, Y) when the frame at `[$26]` has no chunks. Otherwise the whole frame is drawn: box test,
then every chunk through the 8x8 or 16x16 VRAM tile cache into low and high OAM. The steps are on the first entry's page.

## Callees
- `$80:A4B5` (`obj_tile_allocate`), `$80:96FE` (`obj_16x16_tile_allocate`), for a chunk whose block is not cached
