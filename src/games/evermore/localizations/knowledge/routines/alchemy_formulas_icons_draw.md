---
addr: 8DC887
end: 8DC8FB
size: 117
kind: code
category: 🧪
name: alchemy_formulas_icons_draw
title: Alchemy Formulas screen: the ingredient icons of each formula
confidence: confirmed
tags: [alchemy, menu, ui, sprites]
evidence: ["disasm 2026-12-22: for ring slots 8 to 0, skips $FF; the formula's two ingredients ($C4:601F, +1) pick sprite records from $C4:5CC7; draws them at x $C2 and $E2, y from the table $8D:C8FC by slot", "pictures 2026-12-22: three formulas in slots 6-8 stand beside their rows, in slots 0-2 at the lower end of the page"]
see: ["routines/alchemy_ring_put.md"]
---
Draws two ingredient icons per formula on the ring. **The place goes by ring slot** (slot 8 on top), while the text rows
skip empty slots. That fits as long as the ring is filled from slot 8 down, as `alchemy_ring_put` does. A ring filled from slot 0,
as our test kit did until 2026-12-22, shows its icons apart from their rows. A gap in the ring moves the icons below it, too.

Previously named `options_menu_stereo_mono_audio_toggle` (from a partial read).
