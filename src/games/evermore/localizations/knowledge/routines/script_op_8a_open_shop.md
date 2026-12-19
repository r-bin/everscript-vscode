---
addr: 8CE357
size: 46
end: 8CE384
kind: code
category: 🧠
name: script_op_8a_open_shop
title: Script opcode 0x8A: open the shop
confidence: likely
tags: [script-vm]
evidence: ["disasm: evaluates E into $05A7, loads a dispatch byte from $8C:E37B using $0E6C, and conditionally calls $8E:9FA8 to route shop catalog behavior", "disasm: $05A7 = value, $97/$98 from $8C:E37B by $0E6C, $8E:9FA8"]
see: [docs/scripts/vm.md, docs/scripts/opcodes.md, docs/disassembly/script-vm/opcode-8a-open-shop.md]
---
Handler of script opcode [0x8A](soe://rom/assets/scripts/opcodes/8a.md). What it does, why it exists and how scripts use it: the opcode entry `knowledge/opcodes/8a.md`, served at `soe://rom/assets/scripts/opcodes/8a.md`.

The control-flow reconstruction and unresolved indexed-table boundary are documented in [opcode-8a-open-shop.md](../../../../../../docs/disassembly/script-vm/opcode-8a-open-shop.md) and `reconstructed-c/8C/8CE357_opcode_8a_open_shop.c`.

## Addresses
Read from the handler's code (direct calls only; data bank tracked, default `$7E`):
- Operand expressions: `$8C:EA43` (`$8C:EC8E` for an entity: the result also goes to DP `$4C`)
- Calls: `$8E:9FA8`
- Reads WRAM: `$7E:0E6C`
- Writes WRAM: `$7E:05A7`
- Reads ROM: `$8C:E37B`
- Opcode table entry: `$8C:E9D1` (0x8a)

## The shop runs inside the script's turn
`jsl $8E:9FA8` sits at `$8C:E374`. `shop_mode_catalog_loader` loads the catalog, sets up the ring's window and jumps
(`jmp $A0DE` at `$8E:A08E`) into the ring routine, past its entry `$8E:A091` where the two field ring requests come in. The
shop is a ring, and the whole of it runs before the opcode returns (read in the ROM, 2026-12-19). So whatever the shop buys or
sells happens during the turn of the script that opened it, with that script's pad. The Party tab's two-player code relies on
this: with two boys the starter's own bag is in place for the turn, and a hook at `$8E:A091` never sees a shop
(docs/2p/two-player-mode.md).
