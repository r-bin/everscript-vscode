---
addr: 8DD303
size: 342
end: 8DD458
kind: code
category: 💾
name: save_menu_slot_picker_loop
title: Save menu slot picker loop
confidence: likely
tags: [save, sram, menu, ui]
evidence: ["disasm: caller is script_op_8c_save_menu; checks SRAM save slot header at $30:6001; sets window 15x5 at $0347/$0349; calls joypad_button_typematic_repeat ($80:8838) with mask $DF00, decrements/increments slot index at $0B3B, and redraws window frame via $8C:B63B (REA dossier 0x8dd303)"]
---
Interactive save menu slot picker loop for script opcode `0x8C`. Reads SRAM at `$30:6001`, handles joypad D-pad input to cycle slot index `$0B3B`, and redraws the save dialog window.


Called from one place, `$8C:E3CB` in opcode `0x8C`'s handler (a 4-byte `jsl`, a clean hook site: the Party tab's `save_first`).
