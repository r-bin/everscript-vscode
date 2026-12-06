---
addr: 99B7DF
end: 99BB9C
size: 958
kind: script
category: 📜
name: script_abs_99b7df_dark_forest_room_change_pt6
title: Dark Forest — NPCs, the owl and the enemies per cell (room change, sub 6)
confidence: confirmed
tags: ["script","vm","event", "dark-forest"]
evidence: ["script: vendor at cell 95, Oglin at 155 (flags), the owl teleported per list of cells (else invisible); arg[0] = random() & 3: 0 none, else enemies at fixed spots per area via $99:B6BF", "Play with enemies off writes the roll as constant 0 (v0.504.0)", "decoded from room 0x22's step triggers (dark-forest/model/rom.ts readForest, v0.504.0)"]
see: [docs/scripts/dark-forest.md]
---
Everything here is keyed by cell number (`temp[1]`), not by place.

Previously believed: it ran to $99:BC6C; $99:BB9D is the sniff B trigger `rom/99bb9d`.
