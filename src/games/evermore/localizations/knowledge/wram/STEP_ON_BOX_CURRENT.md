---
addr: 7E2429
size: 2
kind: var
name: STEP_ON_BOX_CURRENT
title: Currently latched step-on trigger box ID ($FFFF if none)
lifetime: room
confidence: confirmed
tags: [ram.triggers, ram.collision, script-vm]
evidence: ["disasm: $8F:ACB1 stores trigger ID via STX $2429 when entering step-on box; $8F:AD15 CPX $2429 suppresses re-triggering; $8F:B083 resets to $FFFF when leaving bit-14 cells", "trace: measured 2026-12-07 in walk-emu.mts"]
see: [docs/map-format/map_collision_mechanics.md, docs/cheats.md]
---
ID of the step-on trigger box the character is currently standing in (`$FFFF` when not on any step-on trigger). A box fires only when its ID differs from this latch. Scripts wait on it in two ways: a wait state of the scheduler (set at `$8C:D2A8`, compared at `$8C:D05C`), and as an ordinary
script variable: eleven loops from `$93:9FDD` to `$93:A4B3` compare its low byte with the box they remembered when they began.

Previously believed: `TRIGGER_SCRIPT_LOCK` (not a lock held while a script runs).
