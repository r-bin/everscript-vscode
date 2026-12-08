---
addr: 7E2600
size: 564
kind: region
name: COMPILER_ARENA_PRE_BUFFER_TAIL
title: Unreferenced pre-temp buffer tail ($2600..$2833)
lifetime: session
confidence: verified
tags: [system, unused]
evidence: ["cdl: 0 hits in vanilla attract/gameplay traces"]
---
564-byte unreferenced memory buffer (`$7E:2600..$7E:2833`) following `DOOR_WALK_ARRIVAL` (`$7E:25FE`) and preceding `TEMP_COMPILER_ARENA` (`$7E:2834`).
