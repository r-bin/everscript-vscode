---
addr: 99AA57
end: 99AA6F
size: 25
kind: script
name: dark_forest_step_north
title: Dark Forest — step one cell north
confidence: confirmed
tags: [script, dark-forest]
evidence: ["script: temp[3] = temp[1]; temp[1] -= 10; walk 2 tiles north, call $99:BC6D", "room $22, trigger id $0495 (3 rectangles: areas 3, 4, 5)"]
see: [docs/scripts/dark-forest.md]
---
As `rom/99aaa2`, a row up (`temp[1] - 10`). Only areas 3-5 have a north opening.
