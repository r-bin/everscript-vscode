---
addr: $7E:0615
name: RING_MENU_ORIGIN_X
type: u16
tags: []
confidence: verified
evidence: ["cdl", "disasm"]
---
Screen X center anchor around which revolving ring menu icons orbit.

Set once as a ring opens, at `$8E:A0EA`–`$8E:A0F2`: the x of the character in `RING_CALLER` (`$05A7`), in map pixels; `$0617` gets its y less 13. The ring is drawn around it for as long as it is open. The two-player patch's `SECOND_BOY_RING` puts the second boy's place here when his player opens the Boy's ring (v0.585.1, measured: the ring's items centre on him).
