---
addr: 99BC6D
end: 99C1A8
size: 1340
kind: script
category: 📜
name: script_abs_99bc6d_dark_forest_room_change
title: Dark Forest — room change: the maze
confidence: confirmed
tags: ["script","vm","event", "dark-forest"]
evidence: ["script: exits -6 -> 0x21, 119 -> 0x1F (west), 169 -> 0x1F (east), 146 -> 0x20; template chain $99:BCD3-$99:C192: 14 blocks if temp[1] in {...}: temp[5] = k; label $99:C193 calls subs 4, 5, 6, 7, starts sub 8, calls sub 9", "the vanilla lists: 140 cells (45 twice, first wins); maze in docs/scripts/dark-forest.md §4", "decoded from room 0x22's step triggers (dark-forest/model/rom.ts readForest, v0.504.0)", "in game: tools/dark-forest/walk.mts walked 39 cells of a generated maze, temp[1]/temp[5] matched (v0.504.0)"]
see: [docs/scripts/dark-forest.md]
---
**The maze lives here.** Called by the four step scripts after they changed `temp[1]`. The template chain maps each cell to one of 14 templates (`temp[5]`); everything else (camera, objects, landing, canopy, extras) follows from `temp[5]` or `temp[1]`. Play (the Forest tab) overwrites the chain's first 7 bytes with `call $BC:C000; goto $99:C193` and writes its own chain there.

Previously believed: it ran to $99:C3FE; the owl's turns (`rom/99c1a9`), the sign trigger (`rom/99c1e4`) and the enter script (`rom/99c2ca`) follow it.
