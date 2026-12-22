---
addr: 8CD3DA
end: 8CD3FC
size: 35
kind: code
category: 🧠
name: sub_8CD3DA
evidence: ["disasm: `jsl $8CCF18 : ldy $7E : tya : sta $000B,x ... clc : rts` at $8C:D3DA", "c: G1 passed 100% parity"]
---

The end every call opcode shares (`$29`, `$A3`-`$A6`, `$AF`-`$B3`): allocates a slot (`$8C:CF18`) for the callee, stores the calling slot (DP `$7E`)
in the callee's `+$0B` so that `end` can bring it back, gives it the caller's character (`+$0D`, counted in the character's `+$3E`), and puts it
in the caller's place in the run list, one step back so that it runs in this very pass. Returns carry clear: the caller's turn is over.
