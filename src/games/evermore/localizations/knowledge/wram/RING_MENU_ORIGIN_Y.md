---
addr: $7E:0617
name: RING_MENU_ORIGIN_Y
type: u16
tags: []
confidence: verified
evidence: ["cdl", "disasm"]
---
Screen Y center anchor around which revolving ring menu icons orbit.

Set as a ring opens (`$8E:A0F5`–`$8E:A0FD`): the y of the character in `RING_CALLER` less 13, the ring's centre above the feet. See `RING_MENU_ORIGIN_X`.
