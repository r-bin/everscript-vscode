---
addr: 80C308
end: 80C35D
size: 86
kind: code
category: 🧠
name: mode7_camera_altitude_matrix_parameters_set
title: Place the vehicle on the straight line between two world map tiles (scripted flight)
confidence: confirmed
tags: [mode7]
evidence: ["disasm: the whole body, $0E72 is a factor 0-255 of two 8-bit multiplications per axis", "c: C = ROM on real and random states (G1): reconstructed-c/80/80C308_mode7_camera_altitude_matrix_parameters_set.c"]
---
Where the vehicle is during a scripted flight. `$0E72` is the flight's progress: 0 at the departure tile (`$0E74` x, `$0E75` y),
`$0100` and more at the arrival tile (`$0E76`, `$0E77`), and in between the point on the line,
`(arrival * t + departure * (256 - t)) / 256`. The result, the tile's centre in pixels (tile * 16 + 8, 11 bits), goes to
`$14AC` (x) and `$14AE` (y). There is no altitude in it; the name stays for the reconstructed C.

## Callers
- `$80:C35E` (`mode7_camera_altitude_zoom_perspective_calc`)

Previously believed: "Calculates and stores Mode 7 altitude scaling and camera tilt parameters in flight registers".
