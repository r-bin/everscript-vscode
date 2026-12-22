---
addr: 8DA6F6
size: 682
end: 8DA99F
kind: code
category: 🎛️
name: status_menu_dog_input_loop
title: Status screen input loop of the Boy page (the name says the other one)
confidence: confirmed
tags: [status-screen, input, ui]
evidence: ["disasm: the R branch of this loop sets DP `$4C` to the Dog entity, calls that page's formatter and jumps to $8D:AFDA; the routines around it read the Boy's words", "REA dossier: uploads UI tiles, polls the pad, B closes the view"]
---
Waits on the Boy's status page. R goes to the Dog's page (`$8D:AFDA`), B closes the view. The two loop names are swapped;
where Boy or Dog is decided: [docs/2p/per-boy-data.md](../../../../../../docs/2p/per-boy-data.md) section 4.
