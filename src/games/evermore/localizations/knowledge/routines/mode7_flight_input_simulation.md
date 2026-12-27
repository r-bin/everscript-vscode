---
addr: 80C4A3
size: 291
end: 80C5C5
kind: code
category: ✈️
name: mode7_flight_input_simulation
title: Mode 7 steering in the view from above
confidence: confirmed
tags: [mode7, flight, joypad, cutscene]
evidence: ["disasm: $80:C4A3-$80:C5FF reads $0E70 and then every bit of $0104", "played: all eleven flights, 2026-12-27"]
---
The same for the view from above. Scene 1 presses A and right in turns until the machine is down (`$14BA` below `$1F`), then L and R to change the view, or Y to end the flight when
it goes to Omnitopia (`$7E:22EF` bit 0). Scenes 2 and up ease from departure to arrival and end when `$7E:0E72` reaches `$0200`. In a free flight B at the greatest height (`$14BA` = `$9F`) looks for a landing place (`$80:E002`) and ends the flight there.
