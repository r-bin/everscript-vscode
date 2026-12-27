---
addr: 80CBD1
size: 432
end: 80CD80
kind: code
category: ✈️
name: mode7_flight_waypoint_path_step
title: Mode 7 steering behind the wings: lists of buttons, or the pad
confidence: confirmed
tags: [mode7, flight, cutscene, path]
evidence: ["disasm: $80:CBE1 takes the list of scene $0E70 from $80:CAAD, counts $0E72 down and puts the entry's buttons into $0104 ($80:CC55)", "rom: the lists of 0x0A, 0x0B and 0x14-0x17 decoded whole, each ends in a zero word, 2026-12-27", "disasm: from $80:CD04 on every bit of $0104 is tested"]
---
A flight with a number of 10 or more is a recording of the pad, not a path of places. An entry is two words, steps and buttons. `$FFFF` before one
sets the flight down somewhere first: x, y in tiles of the middle of the view, height (`$14BA`) and heading. Any other word with bit 15 set starts the fade out. A zero word ends the flight.

Then, for every flight, the pad in `$7E:0104`: up and down are speed (`$14B6`), left and right turn (`$14B2`), B climbs (`$80:CDF3`; at `$7F` it changes to the view from above), A sinks,
L or R change the view, X turns faster, Start switches the little map. Y (`$4000`) ends the flight (`$80:CE23`); from the player it is masked out at `$80:CD01`.
