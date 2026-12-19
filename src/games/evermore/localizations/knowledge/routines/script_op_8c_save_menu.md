---
addr: 8CE39A
size: 107
end: 8CE404
kind: code
category: 🧠
name: script_op_8c_save_menu
title: Script opcode 0x8C: save menu
confidence: likely
tags: [script-vm, widescreen, widescreen.menu]
evidence: ["disasm: handler reads a string key, resolves and decompresses it through $8C:CD33, clears $0106 and sets $0B83 to $800F, runs the fixed transition/tick sequence, clears $143A, and returns Carry Set", "evs: Everscript save(id) emits 0x8C; disasm: $8D:CF1A, string key through $8C:CD33, $8D:D303, field back"]
see: [docs/scripts/vm.md, docs/scripts/opcodes.md, docs/disassembly/script-vm/opcode-8c-save-menu.md]
---
Handler of script opcode [0x8C](soe://rom/assets/scripts/opcodes/8c.md). What it does, why it exists and how scripts use it: the opcode entry `knowledge/opcodes/8c.md`, served at `soe://rom/assets/scripts/opcodes/8c.md`.

The call-order reconstruction and its unresolved helper boundaries are in [opcode-8c-save-menu.md](../../../../../../docs/disassembly/script-vm/opcode-8c-save-menu.md) and `reconstructed-c/8C/8CE39A_opcode_8c_save_menu.c`.

## Addresses
Read from the handler's code (direct calls only; data bank tracked, default `$7E`):
- Calls: `$80:858C` Spin until the NMI handler has bumped the frame counter; `$80:8FEE`; `$8C:AB10`; `$8C:AF23`; `$8C:B743`; `$8C:CD33`; `$8D:CF1A`; `$8D:D303`; `$8E:E08B`; `$8E:E56A`; `$8F:87FE`; `$90:92C7`
- Reads WRAM: `$7E:0F3E`
- Writes WRAM: `$7E:0106` PPU register shadows, copied to the PPU every NMI; `$7E:0B83`; `$7E:143A`
- Opcode table entry: `$8C:E9D5` (0x8c)

## Where the slot is written
The call `jsl $8D:D303` (`save_menu_slot_picker_loop`) is at `$8C:E3CB`; the picker writes the chosen slot (the DMA blocks
`$8D:B323`-`$B46F` into SRAM). Everything the save keeps must be in its WRAM places while that call runs. The Party tab's two-boys
code hooks this call (`save_first`) to put the first boy's ring and bag back for the save (docs/2p/two-player-mode.md).
