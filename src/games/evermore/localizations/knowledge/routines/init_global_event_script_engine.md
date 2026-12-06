---
addr: 8CCE2A
size: 35
end: 8CCE4C
kind: code
category: 🧠
name: init_global_event_script_engine
title: Global background event script VM bootstrapper ($8C:CE2A)
confidence: confirmed
evidence: ["disasm: switches DBR to $7E; loads root script pointer from $92:800C into DP $26..$27; calls script unpacker $8C:CF18; stores root thread in $7E:2F28; clears $7E:2F2A; sets active thread flag $86 = 2; caller: title bootstrap $80:8CC9", "asm: $8C:CF18 is entered with DB $7E (this routine's own PLB) and A = the word at $92:800D; the caller's DB comes back only at the final PLB; the bound C (reconstructed-c/8C/8CCE2A_*.c) called it with the entry DB until v0.502.1 (recomp replay 01 parted at key 360)"]
see: [routines/gameplay_session_subsystems_init.md]
tags: [scripts, vm, bootstrap, script-vm]
---
Initializes the global background event script VM during system bootstrap (`$80:8CC9`). Loads the root event script entry point from `$92:800C` into direct page `$26..$27`, unpacks the bytecode via `$8C:CF18`, and registers the active script thread in WRAM `$7E:2F28`, setting execution flag `$86 = 2`.
