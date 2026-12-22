---
addr: $7E:05A9
name: RING_MENU_STATUS_FLAGS
type: u16
tags: [widescreen, widescreen.gate, widescreen.hud]
confidence: verified
evidence: ["cdl", "disasm"]
---
Ring menu state and visibility bitflags (bit 15 $8000 set = ring menu active/open).

The low bits are requests: bit 1 (`$0002`) the Boy's ring, bit 2 (`$0004`) the Dog's. The field loop (`$8E:E508`,
`$8E:E527`) serves them one after the other, so two requests in one tick queue by themselves (disasm, 2026-12-10).

Bit 15 is not a test for "a ring is open": it stays set after the ring closes (measured in play, 2026-12-22,
`tools/2p/compare.mts`, our snes9x core). The direct-page word `$95` is one: the open ring's buffer, 0 when none is open.
