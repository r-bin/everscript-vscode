---
addr: 988675
end: 9886E3
size: 111
kind: script
category: 📜
name: ivor_dog_hole_drop
title: Ivor Tower Dog hole — the Dog falls in
confidence: confirmed
tags: ["script","vm","door","dog"]
evidence: ["read: listing of $98:8675..$98:86E3 (v0.500.0); called by the hole helper $98:86FD after ivor_dog_hole_gate allows the drop"]
see: [docs/door-randomizer/world-tab-audit.md, src/games/evermore/localizations/knowledge/routines/ivor_dog_hole_gate.md]
---
The departure animation of an Ivor Tower hole: `player_control(dog())`, `IN_ANIMATION = 1`, the
Dog walks `$7E:24B7` (±1) tiles sideways into the hole, a fall animation, `SANDPIT_SWALLOW`, the
screen dims, `FADE_OUT_STOP_MUSIC`, then `HUT_HOUSE_TO_ENTER = 0x96` for the Dog maze below
(`0x73`). `ACTIVE_CHAR_X/Y` are scratch for the Dog's position. Control passes to the Dog: the
party splits here.
