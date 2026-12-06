---
addr: 99B3BF
end: 99B69A
size: 732
kind: script
category: 📜
name: script_abs_99b3bf_dark_forest_room_change_pt5
title: Dark Forest — object states per template (room change, sub 5)
confidence: confirmed
tags: ["script","vm","event", "dark-forest"]
evidence: ["script: per temp[5] sets objects 0-8, 19 (walls) and 18, 20-23 (sniff spots, sign) of room 0x22", "renders of the 14 templates with these states open exactly the inferred sides (dark-forest/render.ts)", "decoded from room 0x22's step triggers (dark-forest/model/rom.ts readForest, v0.504.0)"]
see: [docs/scripts/dark-forest.md]
---
Each template is an area plus these object states (table in docs/scripts/dark-forest.md §3). A sniff spot or sign object is shown in its cell (`temp[1] == c`) until its flag is set.
