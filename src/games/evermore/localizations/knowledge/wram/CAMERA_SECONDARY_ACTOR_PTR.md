---
addr: $7E:143A
name: CAMERA_SECONDARY_ACTOR_PTR
type: entity
tags: [widescreen, widescreen.camera]
confidence: verified
evidence: ["cdl", "disasm"]
---
Pointer to secondary actor entity considered for camera framing (Dog at $7E:4F37).

Not a group camera. With it set, the camera applies the deadzone to `$0F42` first and to this character second, so the
second one wins once they are too far apart. Measured 2026-12-10 (our snes9x core, Boy fixed, Dog moved up): at 80 px
apart nothing scrolls, at 120, 160 and 240 px the Dog stays at screen line 104 and the Boy slides to 224, 264 and 344,
off the screen (`docs/2p/features.md`).

A ring sets it to `RING_CALLER` as it opens (`$8E:A0E7`) and clears it when it closes (`ring_close`), so the ring's character stays in frame.
