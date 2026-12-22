---
addr: 8D88F7
end: 8D896A
size: 116
kind: code
category: 🧠
name: action_screen_labels_draw
title: Action screen: the words of its two rows
confidence: confirmed
tags: [menu, ui, sprites]
evidence: ["disasm 2026-12-22: four direct_sprite_draw_oam calls: $CC3A24 at ($18,$30), $CC3A57 at ($8F,$30), $CC3A8F at ($18,$97), $CC3AB3 at ($A7,$97)", "test: the pictures of the Action screen read DEFENSIVE, AGGRESSIVE above the Boy's row and SEARCH, FIGHT below the Dog's"]
---
Four sprite records in bank `$CC`, drawn every frame: DEFENSIVE and AGGRESSIVE above the Boy's row, SEARCH and FIGHT below the
Dog's. Fixed: it never asks who is in the party.

Previously named `status_menu_player_name_and_portrait_formatter` (from a partial read).
