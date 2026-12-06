---
addr: 99AA70
size: 25
end: 99AA88
kind: script
name: dark_forest_step_west
title: Dark Forest — step one cell west
confidence: confirmed
tags: [script, room, dark-forest]
evidence: ["script: temp[3] = temp[1]; temp[1] -= 1; walk 2 tiles west, call $99:BC6D", "room $22, trigger id $048F (5 rectangles: the west openings of all areas)", "in game: tools/dark-forest/walk.mts walked 39 cells of a generated maze, temp[1]/temp[5] matched (v0.504.0)"]
see: [docs/scripts/dark-forest.md]
---
As `rom/99aaa2`, a cell west (`temp[1] - 1`).
