---
addr: 99AAA2
size: 25
end: 99AABA
kind: script
name: dark_forest_step_east
title: Dark Forest — step one cell east
confidence: confirmed
tags: [script, room, dark-forest]
evidence: ["script: temp[3] = temp[1]; temp[1] += 1; freeze both, walk the controlled character 2 tiles east, call $99:BC6D", "room $22, trigger id $0492 (4 rectangles: the east openings of areas 1-4)", "in game: tools/dark-forest/walk.mts walked 39 cells of a generated maze, temp[1]/temp[5] matched (v0.504.0)"]
see: [docs/scripts/dark-forest.md]
---
The forest is a grid of cells 10 wide: `temp[1]` is the cell (`row * 10 + column`), `temp[3]` the one before. This one moves a cell east; the room-change script `rom/99bc6d` then draws the new cell. Siblings: `rom/99aa70` (west, -1), `rom/99aa89` (south, +10), `rom/99aa57` (north, -10). See docs/scripts/dark-forest.md.

Previously believed: 1,269 bytes long (to $99:AF96). It is 25; the bytes after it are the canopy sub `rom/99aabb`.
