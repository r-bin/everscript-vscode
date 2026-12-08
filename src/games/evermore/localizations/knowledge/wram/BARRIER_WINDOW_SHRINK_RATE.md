---
addr: 7E1580
size: 2
kind: var
name: BARRIER_WINDOW_SHRINK_RATE
title: Barrier window contraction rate (negated FADE_STEP)
lifetime: room
confidence: confirmed
tags: [alchemy, graphics]
evidence: ["disasm: spell_barrier_shield_state_machine_dispatcher ($91:C7xx) stores negated FADE_STEP to $1580 when negative (positive goes to BARRIER_WINDOW_EXPANSION_RATE); read by collision_tilemap_spatial_raycast_and_barrier_test"]
see: [knowledge/wram/BARRIER_WINDOW_EXPANSION_RATE.md]
---
Barrier / shield window contraction rate (`$7E:1580`), set from negated `FADE_STEP` by `spell_barrier_shield_state_machine_dispatcher`.

Previously believed: `BARRIER_WINDOW_ALIGN_PAD` (alignment pad).
