---
addr: 8D87DA
size: 227
end: 8D88BC
kind: code
category: 🎛️
name: action_screen_markers_draw
title: Action screen: the four markers
confidence: confirmed
tags: [menu, ui, sprites]
evidence: ["disasm 2026-12-22: the Boy's picture [$145D] at y $59 (x $23 + 24 x $0B09), the Dog's [$143E] at y $8B (x by $0B0D), a frame at x $E1 by $0B0B and $0B0F; the row in $0D11 blinks with $0100 bit 3", "disasm: $145D is $CA0165 with every weapon ($8F:92B8), $143E the Dog form's entry +0 ($8F:9480)"]
---
Draws where each of the four settings stands: the Boy and the Dog on their rows, a frame on each row's level. The chosen one blinks.

Previously named `ring_menu_weapon_charge_cursor_sprite_draw` (from a partial read).
