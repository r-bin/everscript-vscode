---
addr: 7EFFFE
size: 2
kind: var
name: SCRIPT_VM_ZERO_WORD
title: Constant zero word at top of Bank $7E read by script VM
lifetime: boot
confidence: confirmed
tags: [scripts, vm, constant, script-vm]
evidence: ["cdl: wram.flags marks $7E:FFFE as READ | WORD | SCRIPT ($29) with zero writes during execution", "audit: docs/unused-wram.md §$7E:FFFE-FFFF confirms script VM reads this location as a constant zero operand", "MesenCE exec trace: $8F:A162 reads it with X = 0 (docs/2p/free-memory-test.md)"]
see: [docs/unused-wram.md, knowledge/wram/HIGH_OAM_ALIGN_PAD.md]
---
16-bit constant zero word located at the top of Bank `$7E` (`$7E:FFFE`–`$7E:FFFF`).
Evaluated by the script VM as a literal zero reference operand and never modified during gameplay.
Engine code reads it too: `$8F:A162` loads `$7E:FFFE,X`, the word before entry X of `$7F:0000`, so X = 0 lands here.
Only the boot code writes it (zero). Hacks that use the free range below must leave it at 0.
