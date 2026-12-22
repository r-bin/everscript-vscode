---
addr: 8DAFDA
size: 475
end: 8DB1B4
kind: code
category: 🎛️
name: status_menu_boy_input_loop
title: Status screen input loop of the Dog page (the name says the other one)
confidence: confirmed
tags: [status-screen, input, ui]
evidence: ["disasm: the R branch of this loop sets DP `$4C` to the Boy entity, calls that page's formatter and jumps to $8D:A6F6; the routines around it read the Dog's words", "REA dossier: uploads UI tiles, polls the pad, B closes the view"]
---
Waits on the Dog's status page. R goes to the Boy's page (`$8D:A6F6`), B closes the view. The two loop names are swapped;
where Boy or Dog is decided: [docs/2p/per-boy-data.md](../../../../../../docs/2p/per-boy-data.md) section 4.
