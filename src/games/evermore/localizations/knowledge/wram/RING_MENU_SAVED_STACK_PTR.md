---
addr: $7E:0B1F
name: RING_MENU_SAVED_STACK_PTR
type: u16
tags: []
confidence: verified
evidence: ["cdl", "disasm"]
---
Saved CPU stack pointer (S register) snapshot restored on ring menu closure.

Saved where a ring session starts (`shopkeeper_dialogue_window_init`, the body of the ring routine entered at `$8E:A091`); `sub_8EAD67` loads it back (`tcs`) and returns with `rtl`, so every way out of a ring, a cast too, returns to whoever called the ring routine. Measured v0.585.0: code after the two-player patch's `jsl` into the ring runs after a second boy's Heal cast.
