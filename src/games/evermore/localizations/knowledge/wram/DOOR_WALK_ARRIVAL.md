---
addr: 7E25FE
size: 2
kind: var
name: DOOR_WALK_ARRIVAL
title: Door-walk harness arrival index (tool-reserved)
lifetime: session
confidence: confirmed
tags: [system, script]
evidence: ["code: tools/door-randomizer/walk-harness.mts:27,75-77, walk-emu.mts:37,275, audit-entrances.mts:45-46"]
---
Tool-reserved scratch word (`$7E:25FE`) written by the door-walk harness (`$FFFF` wait or arrival index) and read by the probe script. Zero in vanilla gameplay.
