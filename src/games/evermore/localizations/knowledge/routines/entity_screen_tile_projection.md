---
addr: 909561
size: 232
end: 909648
kind: code
category: 🧠
name: entity_screen_tile_projection
title: Does a point stand clear of the room's solid metatile shapes (room bounds, then two cells and up to two rows)
confidence: confirmed
tags: [render, camera, shadow, math, widescreen, widescreen.collision]
evidence: ["disasm $90:9561-$9648: bounds $0F48-$0F4E, the multiplier for the grid row, [$56] cells through eval_tile_collision, edge profiles $90:97D5 / $90:97F5, C clear on a touch, C set past the top", "reconstructed-c/90/909561_entity_screen_tile_projection.c: G1 36/36 real, 576/576 fuzzed, walk-check on every state (2026-12-08)"]
see: [docs/disassembly/engine-core/viewport-culling.md, docs/disassembly/engine-core/camera-system.md, routines/camera_frustum_cull_test.md, routines/eval_tile_collision.md]
---
The name is old: the routine projects nothing. It asks whether the point (DP `$46` x, DP `$48` y) of the entity
DP `$4C` stands clear of the room's solid shapes. C clear: outside the room's bounds, or touching a shape. C set: clear.

1. **Bounds.** `$0F48 <= x < $0F4C` and `$0F4A <= y < $0F4E` (signed by N, as CMP leaves it), else C clear at once.
2. **The cell.** Under (x - 8, y - 3): DP `$56` = its word in the room grid, row `(y - 3) >> 4` times the width `$08EE`
   (the multiplier `$4202`/`$4216`) plus column `((x >> 3) - 1) & ~1`. DP `$68` = the pixel row in it + 6, DP `$66` = the
   pixel column + `$10`.
3. **Two cells a row.** For the cell and its right neighbour (`[$56]`, `[$56] + 2`): `eval_tile_collision` gives the
   geometry code of the metatile's collision word (`$7F:0004` + the metatile). Code 0 is open. Otherwise the code picks
   two edge profiles, word pointers at `$90:97D5` and `$90:97F5` to a byte per pixel row (`$90:9649-$97CA`). The right
   cell's edges count `$10` further.
   - The first edge reaches the column (>= DP `$66`): go up a row.
   - Else, if the second does: C clear, a touch.
   - Else (or code 0): the next cell; after the right cell, the row above.
4. **Up a row.** DP `$68` - `$10`. When that is negative: C set. Otherwise DP `$56` + `$0F46` (the row stride), and
   again from 3. DP `$68` starts at 6..`$15`, so at most two rows.

DB is `$90` inside and the caller's on return. N and Z come from that PLB. The long pointer `[$56]` takes its bank from
DP `$58`, which the caller sets.

## Widescreen notes

Read whole (2026-11-09): after the same room-edge test as `$90:9545`, computes the room-grid index of the probe point (`(Y − 3) >> 4` row, `(X >> 3) − 1` column, x2) and walks the metatile words from `$7F:0000`. Works on world coordinates for the whole room; nothing is limited to the screen.
