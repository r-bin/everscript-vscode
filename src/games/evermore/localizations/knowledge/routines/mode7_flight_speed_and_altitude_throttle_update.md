---
addr: 80DBB3
end: 80DCE0
size: 302
kind: code
category: 🧠
name: mode7_flight_speed_and_altitude_throttle_update
title: Place the Mode 7 map under the vehicle, with the half-pixel correction of a turned map
confidence: confirmed
tags: [mode7]
evidence: ["disasm: the whole body, results in $010E, $0110, $14A0, $14A2; no joypad word is read", "c: C = ROM on real and random states (G1): reconstructed-c/80/80DBB3_mode7_flight_speed_and_altitude_throttle_update.c"]
---
Sets the background's scroll (`$010E`, `$0110`) and the centre of the rotation (`$14A0`, `$14A2`) from the vehicle's position
(`$14AC`, `$14AE`). The map is shown at half size, so an odd position is half a map pixel off. That half pixel would make the
ground jitter while the map is turned, so it is put back in screen space: a vector of length one half (one odd axis) or the
diagonal of a half (both), turned by the heading (DP `$BB`) and divided by the scale for the height `$14BA` (table `$80:F893`).
DP `$0A` is that length (0, 256 or 362), not a speed; the name stays for the reconstructed C.

## Callers
- `$80:C1A2`

Previously believed: "Updates flight throttle, forward speed, and altitude climbing/diving limits during Mode 7 sequences".
