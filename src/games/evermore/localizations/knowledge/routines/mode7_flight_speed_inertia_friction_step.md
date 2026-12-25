---
addr: 80DB36
end: 80DB8C
size: 87
kind: code
category: 🧠
name: mode7_flight_speed_inertia_friction_step
title: Move the vehicle over the world map by this frame's movement
confidence: confirmed
tags: [mode7]
evidence: ["disasm: the whole body, the high bytes of $14A8 and $14AA are added to $14AC and $14AE, 11 bits", "c: C = ROM on real and random states (G1): reconstructed-c/80/80DB36_mode7_flight_speed_inertia_friction_step.c"]
---
Adds the whole pixels of this frame's movement (the high bytes of `$14A8` and `$14AA`, signed) to the vehicle's position
`$14AC`, `$14AE`. The world is 2,048 pixels wide and high and wraps. There is no friction in it (that is `$80:CE72` and
`$80:CE97`); the name stays for the reconstructed C.

## Callers
- `$80:C1A2`

Previously believed: "Applies atmospheric drag and deceleration inertia to aircraft cruising velocity in Mode 7 flight".
