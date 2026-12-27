---
addr: 7E237D
size: 2
kind: var
name: MODE7_FLIGHT_STATUS_FLAG
title: Mode 7 overworld flight active flag / matched destination landing zone ID
lifetime: room
confidence: confirmed
tags: [mode7, flight, vehicle]
evidence: ["disasm: func_80BC7A ($80:BC7A) writes $FFFF to $7E:237D upon entering Mode 7 flight scene", "disasm: $80:DFFF scans 5-byte landing zone bounding boxes at $80:E061 against ((MODE7_CENTER_X>>3)+1)&$7F and ((MODE7_CENTER_Y>>3)+1)&$7F, writing the matched landing ID (or $FFFF) to $7E:237D", "disasm: checked in $80:BD47 against current vehicle flight target record", "script: room 0x36 (the act 1 fire pit) exits to the jungle 0x5B when it is 0 and to the swamp 0x66 when 1; the doors from 0x5B and 0x66 write 0 and 1 (2026-12-07)"]
see: [routines/mode7_flight_scene_bootstrap_and_audio_init.md, routines/mode7_flight_scene_hardware_init.md, routines/install_raster_irq_handler_at_df51.md, docs/disassembly/engine-core/mode7-overworld-engine.md]
---
Tracks the matched overworld landing zone ID during Mode 7 vehicle flight.
- Initialized to `$FFFF` by `$80:BC7A` when entering a Mode 7 scene.
- Updated by `$80:E002` (from `$80:C672`: B held in the view from above at its highest, `$7E:14BA` = `$9F`) by testing tile coordinates
  `(($14A0 >> 3) + 1) & $7F`, `(($14A2 >> 3) + 1) & $7F` against the 5-byte bounding-box table at `$80:E061`.
- Read by `$80:BD47` when a free flight (scene 1) begins: it starts over the middle of that place's box. The script after
  the flight reads it to load the room (`$92:DB75`). Where the five places lie: `docs/map-format/world-map.md`.

Room scripts (where it is called `WINDWALKER_LOCATION_HELPER`) also use it outside the flight: the one map
`0x36` is both Prehistoria fire pits, the pit off the jungle (`0x5B` writes 0) and the pit off the swamp
(`0x66` writes 1), and `0x36`'s way out tests it to pick the room to return to. Windwalker departures from
the pit test 2, 3 and 4. The World tab shows the two pits as pseudo rooms (`docs/scripts/reused-maps.md`).
