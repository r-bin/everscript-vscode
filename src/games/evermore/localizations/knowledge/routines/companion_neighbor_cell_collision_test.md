---
addr: 8F9EC3
size: 66
end: 8F9F04
kind: code
category: 🧠
name: companion_neighbor_cell_collision_test
title: Can the follower take one metatile step from its cell in a direction (map edge, then one stepper step)
confidence: confirmed
tags: [entities, companion, collision, grid]
evidence: ["disasm $8F:9EC3-$9F04: PHA; PEA $0001; TAX; SEP #$20; JMP ($A3E8,x); eight edge handlers on DP $66/$67, $9EFF refuses (PLA PLA CLC RTS), $9EFA goes on at the line stepper's $9F14", "reconstructed-c/8F/8F9EC3_companion_neighbor_cell_collision_test.c: G1 37/37 real states, walk-check on every state (2026-12-08)"]
see: [docs/disassembly/entities/companion-steering.md, routines/companion_waypoint_raycast_probe.md, routines/companion_metatile_raycast_line_stepper.md]
---
Asks whether the follower can step one metatile from the cell (`$66` column, `$67` row) in direction A, an even
index 0..`$E` in the line stepper's order (0 up, 2 up-right, 4 right, 6 down-right, 8 down, `$A` down-left, `$C` left,
`$E` up-left).

- **Map edge first.** The table `$8F:A3E8` holds eight handlers (index 0 → `$9ED1`, 2 → `$9EE5`, 4 → `$9EE9`,
  6 → `$9ED8`, 8 → `$9EDD`, `$A` → `$9EF1`, `$C` → `$9EF6`, `$E` → `$9ECD`). They test, in 8-bit A, whether the step
  would leave column or row 0..`$FF` (`LDA $66` = 0, or `LDA $66; INC A` = 0). The diagonals test two bytes by falling
  into the straight handler's code. At the edge: `$9EFF` returns C clear, A = the direction (the two pushes pulled).
- **Otherwise one stepper step.** It pushes (direction, 1) itself, the frame `companion_metatile_raycast_line_stepper`
  keeps at `$03,s` / `$01,s`, and jumps into the stepper at `$9F14` (its first-cell setup). The stepper's walk then
  answers: C set when the step can be taken, C clear when not.

Any other A jumps through whatever follows the table; no caller passes one. C: one file,
`reconstructed-c/8F/8F9EC3_companion_neighbor_cell_collision_test.c`, sharing `raycast_first_cell` and `raycast_step`
with the stepper (`reconstructed-c/include/raycast.h`).
