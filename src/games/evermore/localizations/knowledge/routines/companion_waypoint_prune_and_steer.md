---
addr: 8F9C24
size: 360
end: 8F9D8B
kind: code
category: 🧠
name: companion_waypoint_prune_and_steer
title: Prune stale waypoints from navigation queue and update steering velocity
confidence: confirmed
tags: [entities, companion, navigation, steering, waypoint]
evidence: ["reconstructed-c/8F/8F9C24_companion_waypoint_prune_and_steer.c: $8F:9C24-$9D8B with tails to $9DA6 and $AB92, G1 36/36 real, 52/52 fuzzed, walk-check on every state (2026-12-08)", "disasm: inspects navigation flags in $3C12,X (bit 9 direct override, bit 5 proximity latch), checks remaining nodes against tail in $3BFF,X, calculates angle via $8F:AA51, tests adjacent cell traversability via $8F:9EC3, and sets velocity"]
see: [docs/disassembly/entities/companion-breadcrumb-queue.md, routines/companion_breadcrumb_fifo_delete_node.md, routines/companion_neighbor_cell_collision_test.md]
---
Advances companion steering along the breadcrumb path:
- Verifies direct line of sight override (bit 9) and arrival proximity latch (bit 5) in `$7E:3C12,X`.
- If waypoints are exhausted, halts follower movement and raises arrival flag (bit 4).
- Computes vector angle to the next node using `$8F:AA51`, tests adjacent cell collision with `$8F:9EC3`, and steers velocity vectors.
Full disassembly and clean C reconstruction: `docs/disassembly/entities/companion-breadcrumb-queue.md`.

## As C (2026-12-08)

`reconstructed-c/8F/8F9C24_companion_waypoint_prune_and_steer.c` runs `$9C24-$9D8B`. Record bit 9 and the "not steering"
case (bit 5 clear) hand over to the ROM tails `$9DA6` and `$AB92`. The steer path:

- `$8F:9EC3` tests the next breadcrumb step.
- When the step is free, the aim is the next node's centre: cell × 16 + 8, made by `ROL` with C set, then three `ASL`.
- When it is blocked, the aim is the node's cell plus the edge offsets at `$8F:9D8C` / `$8F:9D99`, indexed by DP `$08`,
  the way the stepper went.
- A straight direction (DP `$0E` bit 1 clear) faces the aim through `$8F:AA51`, with `+$64` from `$8F:A963`.
- A diagonal picks an octant by unsigned byte compares, with `+$64` from `$8F:A97D` or |dx|.

The record index X can be big enough for `LDA $3BFF,x` to cross into bank `$7F`: in C that access is `ABSI16`.
