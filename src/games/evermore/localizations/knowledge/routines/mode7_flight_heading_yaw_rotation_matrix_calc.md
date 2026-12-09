---
addr: 80D934
end: 80D9F4
size: 193
kind: code
category: 🧠
name: mode7_flight_heading_yaw_rotation_matrix_calc
title: Fills the per-scanline Mode 7 matrix buffers $7F:D000 (M7A/M7B) and $7F:D380 (M7C/M7D) from a precomputed product table at $7F:0000
confidence: confirmed
tags: [mode7, flight, hdma, ppu, math]
evidence: ["disasm 2026-12-09: $80:D934-$D9F4, one JSR target ($80:DA6B, an angle fold); no call to $80:AD28 or a read of $80:F693 (the earlier entry said so)", "C: reconstructed-c/80/80D934_mode7_flight_heading_yaw_rotation_matrix_calc.c (not G1-checked: no run reaches the flight)"]
see: [routines/mode7_flight_shadow_projection_geometry_calc.md, docs/disassembly/engine-core/mode7-overworld-engine.md]
---
Fills the per-scanline Mode 7 matrix buffers in bank `$7F` that HDMA channels 6 and 7 stream to `M7A..M7D`
(`$211B..$211E`) during the split-screen Mode 7 flight (`$80:D9F5` sets the channels up). RTS, 16-bit A, X, Y.

1. The angle: DP `$BD = (DP $BB - $40) & $FF` (DP `$BB` is the heading, set by the caller).
2. `$80:DA6B` folds an angle `0..$FF` into a quarter-wave index `0..$40` (`a`, `$80 - a`, `a - $80`, `$100 - a` by
   quadrant; DP `$16` is scratch). The index `<< 9` is a row of 256 words in the product table `$7F:0000`: DP `$B5` for
   `$BD`, DP `$B7` for `$BD + $40`. The table holds each angle's value times each distance step, filled before the
   flight starts; the routine multiplies nothing itself.
3. From the scanline `60 + $7E:14B8` (`X = that * 4`) to the end of the buffers (`$0380` bytes), with DB = `$7F`:
   - the column is DP `$B3`, the high byte of DP `$08`, which grows by DP `$B9` (the distance step) every scanline;
   - the word at row + column * 2. When that address is the same as on the scanline before (DP `$0A` for `$B7`'s row,
     DP `$0E` for `$B5`'s, kept from the previous call), the word is the rounded-up mean with the word two columns on
     (`ADC $0004,x` with the carry CPX left set, then LSR);
   - the word is negated (`DEC; EOR #$FFFF`) when its angle is `$80` or more;
   - `$B7`'s word goes to `$7F:D000,X` (M7A) and `$7F:D382,X` (M7D); `$B5`'s to `$7F:D002,X` (M7B) and, negated,
     `$7F:D380,X` (M7C).
4. DP `$B3` is restored from DP `$02`. On return A = the last column, Y = `$BD`, C set (the end test's CPX), V from the
   last `ADC $B9`.

The read of `$14B8` happens before `PLB` to `$7F`, under the caller's DB.

## Callers
- `$80:C95B` (the flight's setup) and its per-frame loop (`$80:CA58`), as the earlier entry had them (not re-checked).

## Callees
- `$80:DA6B` (the angle fold, inline in the C).
