---
addr: 99AA23
end: 99AA3C
size: 26
kind: script
category: 📜
name: script_abs_99aa23_dark_forest_room_change_pt9_bg
title: Dark Forest — fade in (room change, sub 8)
confidence: likely
tags: ["script","vm","event", "dark-forest"]
evidence: ["script: brightness 1 up to 9, 2 frames each; started with call_async by $99:BC6D", "decoded from room 0x22's step triggers (dark-forest/model/rom.ts readForest, v0.504.0)"]
see: [docs/scripts/dark-forest.md]
---
The fade-in after a cell is drawn, run alongside the walk-in `rom/99b36e`.
