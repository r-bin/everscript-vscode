---
addr: $7E:127E
name: PALETTE_CYCLE_STEP_2
type: u16
tags: [palette]
confidence: verified
evidence: ["cdl", "disasm"]
---
The palette address sprite palette 3 carries: the word at byte offset 6 of the slot table at `$7E:1278`. Written by animations with
their own colours (`$90:CE78`); the target cursor loads its colours there and clears the word (`$8C:88CC`).

Previously believed: step of a palette cycle.
