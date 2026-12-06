---
addr: 99B6BF
end: 99B7DE
size: 288
kind: script
name: dark_forest_enemy_spawn
title: Dark Forest — spawn one enemy at TARGET_X/Y (room change, sub 11)
confidence: likely
tags: [script, dark-forest]
evidence: ["script: arg[0] = random() & 15; part 1 (temp[1] < 140): < 7 hedgehog, < 12 green spider, else drake; part 2: < 7 drake, < 13 green spider, else hedgehog", "decoded from room 0x22's step triggers (dark-forest/model/rom.ts readForest, v0.504.0)"]
see: [docs/scripts/dark-forest.md]
---
Called by `rom/99b7df` once or twice per cell.
