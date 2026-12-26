---
addr: 8faf48
size: 102
end: 8FAFAD
kind: code
category: 🧠
name: probe_metatile_collision
title: Composite 3-tier entity movement probe (Plane gate, Room bounds, Body collision)
confidence: confirmed
tags: [collision, map, physics, actor, elevation, widescreen, widescreen.collision]
evidence: ["disasm: checks flying flag bit 11 in +$10,Y; fetches cell collision word via $90:9815; validates plane gate via $8F:A946; tests viewport boundary $90:9561; evaluates actor body overlap via $8F:B4AB", "trace: called before every entity step and knockback movement", "c: G1 passed (tools/c-to-rom/g1.mts, v0.399.44): 32/32 states (32/32 oracle) and 9/9 fuzzed match ROM, mutation caught"]
see: [docs/disassembly/maps/elevation-transfer.md, routines/elevation_plane_update_bits_5_4_kept_on.md, routines/elevation_plane_transition_gate.md, routines/test_entity_pair_overlap.md]
---
By the mover's `+$10` (re-read v0.342.1): `$0800` checks nothing; `$0400` only keeps it in view of
the camera (`$90:9545`); `$0080` checks walls and room bounds but no bodies; otherwise walls, bounds
and bodies (`$8F:B46D`, where contact damage fires). Previously believed: bit 11 = flying; the
`$0400` / `$0080` paths were missing.

Composite entity movement gatekeeper. Performs a 3-tier movement eligibility test:
1. **Flying / Ghost Bypass**: If bit 11 of entity flags (`+$10,Y`) is set, bypasses ground terrain,
   updates elevation plane via `$8F:A906`, and returns immediately with Carry Set.
2. **Elevation Plane Test**: Calls `$8F:A946` to enforce layer plane boundaries (bridges, ledges, ramps).
3. **Viewport & Room Bounds**: Calls `$90:9561` to prevent actors from exiting active room limits.
4. **Body Hitbox Collision**: Calls `$8F:B4AB` to detect impassable solid actor-to-actor collisions.
Returns Carry Set if step is permitted, or Carry Clear if blocked.
Full disassembly and clean C reconstruction: `docs/disassembly/maps/elevation-transfer.md`.

A step that ends outside the room-edge box is refused wherever it starts, so a character put outside the box (an entrance
places the follower 16 px behind the leader: room `$06` from `$05`, x = 1272, box to 1265) cannot walk in again. Only the AI's
trail bit `$0800` gets it out (played in vanilla, 2026-12-26, `tests/debugger/party/play-edge.test.mts`).

## Widescreen notes

Read whole (2026-11-09): `+$10` bit `$0800` (trail follower) skips everything; `$0400` (phasing) only tests the room-edge box; otherwise `tile_property_at_pixel_xy`, the elevation gate, the room-edge projection `$90:9561` and the body test `$8F:B46D` (skipped with `$0080`). No test depends on the camera, so an off-screen awake entity collides with walls exactly as an on-screen one.
