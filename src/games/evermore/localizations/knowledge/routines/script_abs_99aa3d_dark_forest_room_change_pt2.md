---
addr: 99AA3D
end: 99AA56
size: 26
kind: script
category: 📜
name: script_abs_99aa3d_dark_forest_room_change_pt2
title: Dark Forest — fade out (room change, sub 2)
confidence: likely
tags: ["script","vm","event", "dark-forest"]
evidence: ["script: arg[0] = 8; while arg[0] >= 0: set_brightness(arg[0]); sleep 2; arg[0] -= 1", "decoded from room 0x22's step triggers (dark-forest/model/rom.ts readForest, v0.504.0)"]
see: [docs/scripts/dark-forest.md]
---
Called first by `rom/99bc6d` when the party has been in the forest before (`temp_flag[0] & 1`): brightness 8 down to 0.

Previously believed: it ran to $99:AA6F; $99:AA57 is `rom/99aa57` (step north).
