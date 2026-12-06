---
addr: 99AF97
end: 99B0BA
size: 292
kind: script
category: 📜
name: script_abs_99af97_dark_forest_room_change_pt4
title: Dark Forest — camera bounds per template (room change, sub 4)
confidence: confirmed
tags: ["script","vm","event", "dark-forest"]
evidence: ["script: by temp[5] sets MAP_X_START/END, MAP_Y_START/END (tiles << 4), calls $99:AABB, sets CAMERA_WORLD_ORIGIN_X/Y", "decoded from room 0x22's step triggers (dark-forest/model/rom.ts readForest, v0.504.0)"]
see: [docs/scripts/dark-forest.md]
---
The five areas of room 0x22 (16px tiles): templates 1/6/7 x 0-26 y 0-15; 2/8/9 x 28-55 y 0-15; 3/10/11 x 0-17 y 18-42; 4/12 x 19-36 y 18-42; 5/13/14 x 38-55 y 18-42.
