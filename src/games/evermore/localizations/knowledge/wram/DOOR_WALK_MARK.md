---
addr: 7E25FC
size: 2
kind: var
name: DOOR_WALK_MARK
title: Door-walk harness handshake mark (tool-reserved)
lifetime: session
confidence: confirmed
tags: [system, script]
evidence: ["code: tools/door-randomizer/walk-harness.mts:26,31, walk-emu.mts:36,153,275"]
---
Tool-reserved scratch word (`$7E:25FC`) used by the door-walk harness probe script (`$A5A5` / `$5A5A` handshake) to signal exit handoff / dispatch. Zero in vanilla gameplay.
