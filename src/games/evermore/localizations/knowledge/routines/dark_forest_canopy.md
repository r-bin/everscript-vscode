---
addr: 99AABB
end: 99AF96
size: 1244
kind: script
name: dark_forest_canopy
title: Dark Forest — canopy per cell (room change, sub 10)
confidence: confirmed
tags: [script, dark-forest]
evidence: ["script: arg[0] = temp[1]; 12 blocks if arg[0] in {...}: write_tile_pair FOREGROUND_OFFSET_X/Y, x, y", "called from the camera sub $99:AF97", "decoded from room 0x22's step triggers (dark-forest/model/rom.ts readForest, v0.504.0)"]
see: [docs/scripts/dark-forest.md]
---
Picks which piece of the canopy layer (BG1) hangs over the screen for each cell: 12 choices, (0,88) (44,88) (24,88) (0,124) (50,124) (6,124) for the wide areas 1-2, (114, 0/18/38/48/70/96) for the narrow areas 3-5. Cosmetic. Cells 45, 61, 64 and 72 are listed twice (first wins); one test is `== 101 | == 137` (bitwise or, works since `==` gives 0/1). Play's generated maze replaces it with its own chain (`call` at its first byte).
