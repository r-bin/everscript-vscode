---
addr: 99B0BB
end: 99B36D
size: 691
kind: script
category: 📜
name: script_abs_99b0bb_dark_forest_room_change_pt7
title: Dark Forest — where the party lands (room change, sub 7)
confidence: confirmed
tags: ["script","vm","event", "dark-forest"]
evidence: ["script: temp[7] from temp[1] - temp[3] (10: from the north = 1, 1: from the west = 2, -1: from the east = 4, else 3); per area and temp[7]: PATH_VECTOR_ORIGIN_X/Y and CAMERA_PAN_X/Y; teleport both", "decoded from room 0x22's step triggers (dark-forest/model/rom.ts readForest, v0.504.0)"]
see: [docs/scripts/dark-forest.md]
---
Puts the Boy and the Dog at the opening the party came through, and pans the camera from there. An arrival from a side the area has no opening on shows a debug text (strings $0966-$0968) when `DEBUG` is set: an impossible case.
