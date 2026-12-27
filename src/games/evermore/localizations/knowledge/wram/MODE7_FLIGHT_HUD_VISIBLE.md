---
addr: $7E:0B1D
name: MODE7_FLIGHT_HUD_VISIBLE
type: u16
tags: [mode7]
confidence: verified
evidence: ["cdl", "disasm", "played: Start pressed every 60 frames in a free flight, the flag and the picture change together, 2026-12-27"]
---
The little map of a Mode 7 flight: 1 shown, 0 hidden, as after power on. Start switches it ($1000 in $7E:0104: $80:CD6A behind the wings, $80:C5E1 from above); $80:D786 then slides it in and out by $7E:0E7A (0-$1C), and $80:D7B0 places its two marks. Its sheet is sprites of palette 4, added to what is behind them. Stays from one flight to the next.
