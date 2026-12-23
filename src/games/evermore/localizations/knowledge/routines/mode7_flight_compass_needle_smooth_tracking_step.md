---
addr: 80DEC4
end: 80DF3E
size: 123
kind: code
category: 🧠
name: mode7_flight_compass_needle_smooth_tracking_step
title: Everything in the flight's picture that depends on the height and the heading
confidence: confirmed
tags: [mode7]
evidence: ["disasm: the whole body, table lookups by $14BA in bank $80", "c: C = ROM on real and random states (G1): reconstructed-c/80/80DEC4_mode7_flight_compass_needle_smooth_tracking_step.c"]
---
Looks up, by the height `$14BA` (0-127) and the heading DP `$BB`, what the flight's picture needs. There is no compass in it;
the name stays for the reconstructed C.

- DP `$BD`: the heading a quarter turn back, for the Mode 7 matrix (`$80:D934`).
- `$14BC` and `$14B4`: the vehicle's place and tilt on the screen; they follow the tables' values by one a frame.
- `$14B8`: the scanline the ground starts at; `$14C8`: the sky's offset; DP `$B9`: the ground's distance step a scanline.
- `$14C2`: the horizon picture's x scroll. A turn is 1,024 pixels, less the window's slide `$0E7A`.
- `$14C0` and `$14BE`: two more words by height, the vehicle's sprite frame and x in the RAM map.

## Callers
- `$80:C1A2`, `$80:C95B`

Previously believed: "Interpolates compass rose needle heading smoothly towards aircraft yaw during Mode 7 flight".
