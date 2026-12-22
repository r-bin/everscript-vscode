---
addr: $7E:242F
name: CAMERA_PAN_VELOCITY
type: u16
tags: [widescreen, widescreen.camera]
confidence: verified
evidence: ["cdl", "disasm"]
---
Transition panning speed between scripted camera targets.

In 1/16 pixel a frame: the most the field camera moves, for the followed character as well as for a scripted target
(`$90:9F21`). `$90:8E90` sets `$80` (8 px) for each room, scripts set mostly `$20`, `$30` and `$80`. Vanilla's Select therefore pans to the other character
at 8 px a frame (measured in room `$08`, 2026-12-22, `tests/debugger/party/camera.test.mts`).
