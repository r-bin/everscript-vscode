---
addr: 80D1FF
size: 46
end: 80D22C
kind: code
category: 🧠
name: mode7_sky_row_step_to_middle
title: Move the flight's sky row $14C6 towards 15 by 2, then copy the row (never recorded)
confidence: likely
tags: [mode7, unused]
evidence: ["disasm: LDA $14C6; CMP #$000F; equal: no change; below: + 2, at most 15; above: - 2, at least 15; STA $14C6; JMP $CFA9", "cdl: no recording has run it"]
see: [routines/row_table_low_bytes_from_bank_b0.md]
---
Steps the row of the Mode 2 offset table (`$7E:14C6`, 0-30) by 2 towards 15, the middle, and goes on in `$80:CFA9`
(`mode7_camera_matrix_projection_update`), which copies that row. No recording has run it and no caller is known.
