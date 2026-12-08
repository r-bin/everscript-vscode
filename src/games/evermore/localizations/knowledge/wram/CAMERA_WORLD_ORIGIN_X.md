---
addr: $7E:2417
name: CAMERA_WORLD_ORIGIN_X
type: u16
tags: []
confidence: verified
evidence: ["cdl", "disasm"]
---
Room camera world horizontal origin anchor (metatiles) used in Mode 7 matrix math.

The light and medium screen-shake profiles mean to clear it and `$7E:2419` but write through DB $90, which leaves both unchanged ([screen_shake_init_light_profile](../routines/screen_shake_init_light_profile.md)); the heavy profile sets them with long addresses.
