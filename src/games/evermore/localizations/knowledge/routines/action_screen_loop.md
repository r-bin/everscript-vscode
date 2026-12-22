---
addr: 8D862A
size: 391
end: 8D87B0
kind: code
category: 🎮
name: action_screen_loop
title: Action screen (ring item "Action"): its loop
confidence: confirmed
tags: [menu, ui, input]
evidence: ["disasm 2026-12-22: jsl from ring_option_action ($8E:948A); row in $0D11 (0 the Boy's aggression $0B09, 2 the Dog's $0B0D, 4 the Boy's charge $0B0B, 6 the Dog's $0B0F; starts on 2 when $05A7 is the Dog); charge limits: $0ADE + WEAPON for the Boy, $0B08 for the Dog"]
---
Draws the Action screen every frame (markers, box borders, buttons, words) and moves its four settings: how aggressive the AI plays
each character and how far it charges. B goes to the next row (order in `$0D11`: 0, 2, 4, 6), Y or Start leaves.

Previously named `ring_menu_weapon_submenu_layout_init` (from a partial read).
