---
addr: 8D88F7
end: 8D896A
size: 116
kind: code
category: 🧠
name: status_menu_player_name_and_portrait_formatter
title: Draws the four fixed pictures of the Action screen (not names or portraits)
confidence: likely
tags: [ui, ring]
evidence: ["disasm: draws the sprite descriptors `$CC:3A24` and `$CC:3A57` in the Boy's row and `$CC:3A8F` and `$CC:3AB3` in the Dog's, at fixed screen positions"]
---
Part of the Action screen (the ring's aggression and charge level choice): four fixed pictures, two per row, the Boy on
top and the Dog below. Nothing here reads who is who. The name is from an earlier guess.
