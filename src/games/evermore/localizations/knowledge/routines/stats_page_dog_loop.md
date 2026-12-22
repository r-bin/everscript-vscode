---
addr: 8DAFDA
size: 475
end: 8DB1B4
kind: code
category: 🎛️
name: stats_page_dog_loop
title: Stats page: the Dog's, its drawing and buttons
confidence: confirmed
tags: [status-screen, dog, input, ui]
evidence: ["disasm 2026-12-22: reads WORN_COLLAR and the Dog's stats $0A89-$0A91; R formats the Boy's page (jsl $8D:A0E9 at $8D:B19C, DP $4C = $4E89) and jumps to $8D:A6F6; Y or Start: rtl at $8D:B1B4"]
---
Runs while the Dog's stats page is up: the collar's icon and a bar per stat. R changes to the Boy's page
(`stats_page_boy_loop`), Y or Start returns to whoever opened it.

Previously named `status_menu_boy_input_loop` (from a partial read).
