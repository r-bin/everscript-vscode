---
addr: 8D82F0
size: 764
end: 8D85EB
kind: code
category: 🎛️
name: action_screen_formatter
title: Action screen: draw the rows, levels and their greying
confidence: likely
tags: [ring-menu, action, companion-ai, ui]
evidence: ["disasm: called by $8E:9450 (ring_option_action); level words greyed by $0ADE+WEAPON at $8D:8525-857F (top row) and by $0B08 at $8D:8596/85B0/85CA (bottom row)", "played 2026-12-22: tests/debugger/party/screens.test.mts, pictures"]
---
Draws the *Action* page of the ring (how the partner behaves, and how far each charges): the Boy's row on top, the
Dog's below, each with the levels 0 to 3. A level the character has not reached is grey: the Boy's from the level of
the weapon in his hand, the Dog's from `DOG_ATTACK_LEVEL`. The words at the row ends come from
`routines/action_screen_labels_draw.md`, the markers from `routines/action_screen_markers_draw.md`; the page then runs in
`routines/action_screen_loop.md`.
