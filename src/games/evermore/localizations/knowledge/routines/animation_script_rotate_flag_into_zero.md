---
addr: 908C75
size: 9
end: 908C7D
kind: code
category: 🎮
name: animation_script_rotate_flag_into_zero
title: Set bit 1 of the animation record's byte +$26 (an animation opcode)
confidence: confirmed
evidence: ["disasm: 8-bit A, LDA $0026,y; ORA #$02; STA $0026,y; RTS", "c: C = ROM on real and random states (G1): reconstructed-c/90/908C75_animation_script_rotate_flag_into_zero.c"]
see: []
tags: ["animation","state","rotate","flags"]
---
An animation opcode: sets bit 1 of the byte at record + `$26`. Nothing is rotated: the earlier reading decoded the 8-bit code
with 16-bit A. The name stays for the reconstructed C.

Previously believed: "Rotate animation state bit into direct page parameter <$00 ($90:8C75)".
