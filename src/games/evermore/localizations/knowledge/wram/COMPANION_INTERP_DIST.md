---
addr: $7E:3C0A
name: COMPANION_INTERP_DIST
type: u16
tags: [companion, dog, navigation]
confidence: verified
evidence: ["disasm: target distance accumulator updated during companion pathfinding traversal step", "c: reconstructed-c/8F/8F9967_companion_breadcrumb_advance_step.c"]
---
Distance accumulator and step interpolator for companion waypoint navigation.

