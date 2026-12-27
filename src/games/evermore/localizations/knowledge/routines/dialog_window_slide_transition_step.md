---
addr: 80D786
size: 42
end: 80D7AF
kind: code
category: 🧠
name: dialog_window_slide_transition_step
title: Slides the little map of a Mode 7 flight in and out
confidence: confirmed
evidence: ["disasm: inspects window state $0E70 (< 10) and active window flag $0B1D; if opening, increments step counter $0E7A up to clamp $1C (28 frames); if closing, decrements $0E7A to 0; calls $80:D763 to refresh window border sprites"]
see: [routines/hide_window_frame_sprites.md]
tags: [ui, dialogue, animation, mode7]
---
The name is an old guess: no dialogue is involved, `$0E70` is the scene of a Mode 7 flight. With the little map switched on (`$0B1D` = 1, only scenes below 10) it counts `$0E7A` up to `$1C` and keeps the map's sprites off the screen meanwhile (`$80:D763`); from then on `$80:D7B0` draws them, with the machine's place (`$14AC`, `$14AE`) and heading as two marks. Switched off, it counts back down to 0.
