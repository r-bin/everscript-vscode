---
addr: 8CCE86
size: 19
end: 8CCE98
kind: code
category: 🧠
name: script_queue_thread
title: Script VM — add a thread to the run list
confidence: confirmed
tags: [script-vm]
evidence: ["disasm: stores X (the slot) at $7E2F28 + DP $86, writes a 0 word after it, DP $86 += 2; RTL with X restored"]
see: [routines/script_scheduler_pass.md, docs/scripts/vm.md]
---
Appends the slot in X to the run list at `$2F28` (0-terminated, DP `$86` = its length in bytes), so the
scheduler runs it from the next pass. Used after `$8C:CF18` by thread starts (`0x07`, `0xB4`) and by the
room enter script (`$8C:CE99`). The build menu's Start button (`start_alchemy.asm`) starts its script the same way: `script_allocate_slot`, the slot's
+`$0D` (its character), then this.
