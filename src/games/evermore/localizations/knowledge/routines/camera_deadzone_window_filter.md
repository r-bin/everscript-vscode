---
addr: 909FC9
size: 56
end: 90A000
kind: code
category: 🧠
name: camera_deadzone_window_filter
title: "Camera deadzone: 4-way asymmetric bounding box filter"
confidence: confirmed
tags: [entity, widescreen, widescreen.camera]
evidence: ["docs/disassembly/engine-core/camera-viewport-scroll.md", "c: G1 passed (tools/c-to-rom/g1.mts, v0.351.0): the bound C equals the ROM on 38 entry states sampled from the 2:20 no-input reference and 608 fuzzed ones; snes9x agrees with the interpreter on 38; a mutation is caught"]
---

Smooths camera motion by applying a 4-way asymmetric deadzone bounding box to candidate entity coordinates `(A=X, Y=Y)`:
- Left margin: `$7E:240F`
- Right margin: `$7E:2411` (screen width 256)
- Top margin: `$7E:2413`
- Bottom margin: `$7E:2415` (screen height 224)
Adjusts live viewport origin registers DP `$BF` (X) and DP `$C1` (Y) only when the actor exits the deadzone window.

A room starts with 72, 72, 104 and 56 (`$90:8E90`, measured in five rooms 2026-12-22); scripts write 72-128 left and right, 80-180 at the top and 52-144
at the bottom. It keeps X and Y. Two places one after the other: both end up inside when they fit, otherwise the second wins; the two-player
mode's camera between both (`camera_both`) is built on that. The byte before it is the `rtl` that ends `$90:9F21`.
