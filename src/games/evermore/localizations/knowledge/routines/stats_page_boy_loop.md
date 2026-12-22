---
addr: 8DA6F6
size: 682
end: 8DA99F
kind: code
category: 🎛️
name: stats_page_boy_loop
title: Stats page: the Boy's, its drawing and buttons
confidence: confirmed
tags: [status-screen, boy, input, ui]
evidence: ["disasm 2026-12-22: reads the Boy's words only: WEAPON, WORN_CHEST to WORN_GLOVE, the stats $0A3F-$0A47; R ($0104 bit $0010) formats the Dog's page (jsl $8D:A9A0 at $8D:A987, DP $4C = $4F37) and jumps to $8D:AFDA; Y or Start ends it at $8D:A997"]
---
Runs while the Boy's stats page is up: icons of his weapon and armour, a bar per stat, every frame. R changes to the Dog's
page (`status_menu_dog_stats_screen_formatter`, then `stats_page_dog_loop`), Y or Start returns to whoever opened the page.

Previously named `status_menu_dog_input_loop` (from a partial read). The two loops had each other's name.
