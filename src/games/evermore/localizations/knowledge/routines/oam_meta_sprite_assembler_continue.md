---
addr: 80904D
end: 8090F7
size: 171
kind: code
category: 🧠
name: oam_meta_sprite_assembler_continue
title: Sprite assembler, box test: whether a frame is off screen, fully on screen, or drawn chunk by chunk
confidence: confirmed
tags: [sprite, oam, culling, widescreen, widescreen.oam, widescreen.cull]
evidence: ["disasm: whole body read 2026-11-09 and 2026-12-08: LDX #$7E; PHX; PLB; CMP #$03 on the chunk count, then the box at [$26]+2..5 against the screen", "C: part of reconstructed-c/80/809033_direct_sprite_draw_oam.c (G1 and the recomp walk check, 2026-12-08)"]
see: [routines/direct_sprite_draw_oam.md, routines/oam_sprite_composite_blit_and_clip.md, routines/sprite_slice_clip_and_emit.md]
---
Not a routine of its own: the part of the sprite assembler (`direct_sprite_draw_oam`, `$80:9033`) after the entry,
reached by falling in from `$80:904C` (PHB). It sets DB to `$7E` and decides how the frame is drawn:

- fewer than 3 chunks: no box, every chunk is tested on its own (`$80:90F8`);
- otherwise the box at `[$26]` + 2..5 (x, y signed from the position `$02` / `$04`; width, height) is tested against the
  screen, X in [0, 256), Y in [0, 224), signed 16-bit: fully outside returns (`$90F2`: PLB, RTL), fully inside goes to
  the unclipped emitter (`$80:92EB`, chunk positions added in 8 bits), anything else to the per-chunk tests (`$90F6`).

`$12` and `$14` keep the box's left and top edges.

## Widescreen notes

Read whole (2026-11-09): a sprite with 3 or more chunks has a box (`+2` x s8, `+3` y s8, `+4` w, `+5` h). Signed tests against screen [0, 256) x [0, 224): a box fully inside goes to the fast emitter `$80:92EB` (8-bit coordinates), a box crossing an edge goes to the clipping emitters `$80:90F8`/`$80:91FD`, a box fully outside is skipped. Widescreen must widen this window and the emitters' windows together (framework rules P7/P8).
