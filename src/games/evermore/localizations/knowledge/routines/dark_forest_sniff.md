---
addr: 99BB9D
end: 99BC6C
size: 208
kind: script
name: dark_forest_sniff
title: Dark Forest — sniff B trigger
confidence: confirmed
tags: [script, dark-forest]
evidence: ["script: if temp[1] == 12 / 18 / 47 / 52 / 61 / 75 / 78 / 92 / 101 / 107 / 131 / 136 / 152 / 175 / 188: call its loot sub ($99:A861-$99:AA22)", "room $22, B trigger id $0498, 6 rectangles", "decoded from room 0x22's step triggers (dark-forest/model/rom.ts readForest, v0.504.0)"]
see: [docs/scripts/dark-forest.md]
---
The Dog's sniff spots, one per cell; each loot sub checks and sets its own flag.
