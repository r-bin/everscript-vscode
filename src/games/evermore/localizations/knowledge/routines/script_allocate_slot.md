---
addr: 8CCF18
size: 220
end: 8CCFF3
kind: code
category: 🧠
name: script_allocate_slot
title: Script VM — allocate a slot for a script
confidence: confirmed
tags: [script-vm]
evidence: ["disasm: searches the slots from $28FC (one 0 byte at +3 = free); builds the bus pointer from the packed pointer in DP $26-$28 at $8C:CF2E (address = ($26 << 1) shifted back with bit 15 set, bank = $92 + ($28 << 1 | bit 15 of $26)); zeroes the slot's fields; returns the slot in X", "trace: calls and thread starts the game ran resume where the decoder says (tests/script-vm/goldens.json)", "disasm: the search loop $8C:CF24-$8C:CF2C steps by $4F until +$03 is 0 and has no end test: the 20 slots end at $2F27, where the run list $2F28 begins", "trace: MesenCE, 2026-12-10, Brian's room with N sleeping scripts plus one: vanilla ran on for N = 10, 15, 16, 19, 20 (200 frames each)", "rom: five callers, all jsl: $8C:CE3C, $8C:CE73, $8C:CED8, $8C:D3DA, $8C:D40E (every jsl/jml/jsr of the ROM searched, 2026-12-22)", "trace: MesenCE, 2026-12-22, 20 asleep plus one: the 21st ran and ended in the run list's memory, for a start, a call and an event script (tests/debugger/party/stability-slots.test.mts)"]
see: [docs/2p/why-soe102-crashes.md, docs/scripts/vm.md, ram/7e28fc.md, ram/7e2f28.md]
---
Takes a free script slot and points it at the script whose packed pointer is in DP `$26`-`$28`, with its
local bytes and fields cleared. This is where a packed pointer becomes a bus address: bank
`$92 + (p >> 15)`, address `$8000 | (p & $7FFF)`. Callers then link the slot (a call stores the caller in
+`$0B` and pushes the new slot on the run list; a start queues it with `$8C:CE86`).

There is no "pool full" case. With all 20 slots busy, the search walks past `$2F27` into the run
list and the WRAM after it, and takes the first place where the word at +3 happens to be 0. It
writes a slot header and 32 locals there and queues that address as a thread. Where it lands, and what that does to the formula
levels: `docs/cheats.md`, The 21st script. Nothing recorded
shows this happening yet (recordings peak at 6 scripts, in room `$5C`); it is the likely cause of crashes when many event scripts start at once
(`docs/disassembly/combat/spell-targeting.md` §4).

Nobody checks the answer, so a hack that refuses has to send each caller home itself: the launcher (`$8C:CE73`) through its caller's
`ply : rtl` at `$8C:CE5A`, the opcodes (`$8C:D3DA`, `$8C:D40E`) through `clc : rts` at `$8C:D3FB`. The call's arguments (`$0E80`-`$0E92`) are cleared by this routine
(`$8C:CF92`), so a refusal must still run its end.

FuSoYa's 2 Player Edition hooks `$8C:CF2E` and, from the 17th slot on, returns the 16th even when a script runs there.
The slot then stands twice in the run list. When its script ends, the second entry dispatches a free slot and the CPU
stops (`routines/script_op_unused_stop.md`). A hack that limits the slots must refuse or queue, never reuse.
