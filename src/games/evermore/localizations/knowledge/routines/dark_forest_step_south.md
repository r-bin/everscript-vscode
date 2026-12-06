---
addr: 99AA89
size: 25
end: 99AAA1
kind: script
name: dark_forest_step_south
title: Dark Forest — step one cell south
confidence: confirmed
tags: [script, room, dark-forest]
evidence: ["script: temp[3] = temp[1]; temp[1] += 10; walk 2 tiles south, call $99:BC6D", "room $22, trigger id $048C (5 rectangles; area 2 has two)", "the enter script calls it to walk in from room 0x21 (cell -6 -> 4) and from Timberdrake (146 -> 156)", "in game: tools/dark-forest/walk.mts walked 39 cells of a generated maze, temp[1]/temp[5] matched (v0.504.0)"]
see: [docs/scripts/dark-forest.md]
---
As `rom/99aaa2`, a row down (`temp[1] + 10`). The enter script `rom/99c2ca` also calls it for the first step in from room 0x21 and from Timberdrake's clearing.
