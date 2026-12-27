---
addr: 7E0E72
end: 7E0E73
kind: var
name: MODE7_FLIGHT_PITCH_ANGLE
title: Mode 7 scene clock
lifetime: room
confidence: confirmed
tags: [engine, mode7, flight, vehicle]
evidence: ["disasm: $80:C564 and $80:CCFB count it up each step of scenes 2 and 4; $80:C507 ends the scene at $0200, $80:CCA8 changes the view at $0180", "disasm: $80:CBF5 counts it down to the next entry of a list flight", "disasm: $80:C40A and $80:C450 ease the way from departure to arrival with it"]
see: [docs/disassembly/engine-core/mode7-overworld-engine.md, knowledge/wram/MODE7_FLIGHT_STATE.md]
---
Steps since a scripted fall began (scenes 2 and 4), or steps left of the current entry of a flight that plays a list of buttons (`0x0A` and above). It is no angle: the name is older than this finding.
