---
addr: 80C35E
end: 80C3E1
size: 132
kind: code
category: 🧠
name: mode7_camera_altitude_zoom_perspective_calc
title: Place the vehicle on its scripted flight; the second leg counts its progress from $0100
confidence: confirmed
tags: [mode7]
evidence: ["disasm: the whole body", "c: C = ROM on real and random states (G1): reconstructed-c/80/80C308_mode7_camera_altitude_matrix_parameters_set.c"]
---
The step of a scripted flight. It calls `$80:C308` with the progress `$0E72`; in flight state 4 (`$0E70`, the second leg) the
progress runs `$0100`-`$01FF` and it takes `$0100` off for the call. No zoom or perspective is computed here; the name stays
for the reconstructed C.

## Callers
- `$80:C4A3`, `$80:CBD1`

## Callees
- `$80:C308` (`mode7_camera_altitude_matrix_parameters_set`)

Previously believed: "Calculates camera altitude scaling and ground perspective foreshortening factors in Mode 7 flight".
