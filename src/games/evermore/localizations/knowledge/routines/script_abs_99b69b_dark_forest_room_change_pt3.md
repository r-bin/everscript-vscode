---
addr: 99B69B
end: 99B6BE
size: 36
kind: script
category: 📜
name: script_abs_99b69b_dark_forest_room_change_pt3
title: Dark Forest — clean up the last cell (room change, sub 3)
confidence: likely
tags: ["script","vm","event", "dark-forest"]
evidence: ["script: destroy temp[9] and temp[11] if set (NPC, enemy), hide the owl (temp[13])", "decoded from room 0x22's step triggers (dark-forest/model/rom.ts readForest, v0.504.0)"]
see: [docs/scripts/dark-forest.md]
---
Runs before a new cell is drawn.

Previously believed: it ran to $99:B7DE; $99:B6BF is the enemy spawner `rom/99b6bf`.
