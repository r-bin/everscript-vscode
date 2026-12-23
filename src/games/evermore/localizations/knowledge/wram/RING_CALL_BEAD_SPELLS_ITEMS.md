---
addr: 7E0CB9
size: 32
kind: var
name: RING_CALL_BEAD_SPELLS_ITEMS
title: Ring item ids of the Call Bead spells ring
type: u16[16]
lifetime: room
confidence: confirmed
tags: ["ring-menu"]
evidence: ["disasm v0.455.0: RING_BUFFERS ($8E:9920) holds $0CB5; ring loops read +0 count, +2 cursor, +4 items through DP $95", "played 2026-12-23 in snes9x, first caller, vanilla and two boys: tests/debugger/party/menus-picks.test.mts"]
see: ["docs/open-evermore/resources.md"]
---
Up to 16 ring item ids (`RING_ITEMS`, `menus/ring_items/` in Open Evermore), in ring order.

The first caller ($F0 in the callers ring) offers $F8, $FE, $FC, $FA in the order Right turns to them. $FE heals; the others need an enemy: with none near, B does nothing
and no bead is spent. A pick takes B twice (the spell, then its target). One bead is paid from `$7E:231C`, the eighth consumable. $FA, $FC and $FE take an effect slot
(`$7E:3364`, caster at `+$28`); $F8 hits without one. $FE's target cursor starts on the Dog's place.
