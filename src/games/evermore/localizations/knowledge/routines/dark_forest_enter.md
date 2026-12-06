---
addr: 99C2CA
end: 99C3FE
size: 309
kind: script
name: dark_forest_enter
title: Room 0x22 (Dark Forest) — enter script
confidence: confirmed
tags: [script, dark-forest]
evidence: ["script: loot table; arrival cell from CUTSCENE_TRIGGER_INDEX_F7 (-6, 119, 169, 146); owl; Wings hook by temp[1] < 140; call the step script for the first cell; start the owl's turns", "decoded from room 0x22's step triggers (dark-forest/model/rom.ts readForest, v0.504.0)"]
see: [docs/scripts/dark-forest.md]
---
Where the forest starts: the previous room wrote the arrival cell into `CUTSCENE_TRIGGER_INDEX_F7` (`$7E:24F7`).
