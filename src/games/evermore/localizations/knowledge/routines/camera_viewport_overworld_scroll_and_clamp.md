---
addr: 909E93
size: 57
end: 909ECB
kind: code
category: 🧠
name: camera_viewport_overworld_scroll_and_clamp
title: "Camera viewport: overworld scroll, dual-player midpoint tracking and clamp"
confidence: confirmed
tags: [system, widescreen, widescreen.camera]
evidence:
  - "docs/disassembly/engine-core/camera-viewport-scroll.md"
  - "reconstructed-c/90/909E93_camera_viewport_overworld_scroll_and_clamp.c: the whole frame $90:9E93-$9FC8 (through $9F21) as bound C, G1 34/34 real, 400/400 fuzzed, walk-check on every state (2026-12-08)"
---

Coordinates overworld camera scrolling, stationary cutscene anchors (`$7E:242B`), dual-player / companion midpoint lead tracking (`$7E:0F42` & `$7E:143A`), and room boundary clamping against limits `$7E:23E9`..`$7E:23EF`.
Calls deadzone bounding box filter `camera_deadzone_window_filter` (`$90:9FC9`) and applies Mode 7 flight horizon bias (`$90:9ECC`).

## Widescreen notes

Verified: saves `$BF`/`$C1` to DP `$12`/`$14`, takes `$242B`/`$242D` when non-negative, else runs the deadzone filter on `$0F42` and `$143A`, applies the flight bias, clamps `$BF` to [`$23E9`, `$23ED` − 256] and `$C1` to [`$23EB`, `$23EF` − 224] with signed compares, and falls into `$90:9F21` (asm read 2026-11-09).

## As C (2026-12-08)

`reconstructed-c/90/909E93_camera_viewport_overworld_scroll_and_clamp.c` runs the whole frame, from `$9E93` through
`camera_smooth_tracking_filter_and_screen_bounds` (`$9F21`) to the RTL. The "flight bias" only needs the room header's
flag bit 14 (`$0F84`). It keeps the target's top at most `$0617 - $60`, and is not tied to Mode 7. The scroll (DP
`$59`/`$5B`) is the position plus the shake, at least D (the asm's TDC; D is 0 in the field) and at most `$08F6`/`$08F8`.

The character the camera follows is read once, at `$9EB0` (`ldx $0F42`, then `+$1A`/`+$1C` into the deadzone filter
`$9FC9`); room entry centres separately (`camera_center_and_clamp`, `ldy $0F42` at `$90:94C0`). Reading another record's place
at `$9EB5` moves the field camera without changing the leader: the Party tab's two-player mode does that to keep
the camera on the Boy while the AI plays him (measured 2026-12-18: the Dog put 300 px away no longer pulls the view).
