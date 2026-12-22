---
addr: 7E2357
size: 1
kind: var
name: PYRAMID_CURRENT_LEVEL
title: The Boy's floor in the Antiqua pyramid (0 outside, 1 bottom, 2 top)
lifetime: room
confidence: confirmed
tags: [scripts, pyramid, antiqua]
evidence: ["script: initialized in Room 85 (bottom level) enter script at $95:9384 as 1", "script: initialized in Room 86 (top level) enter script at $95:9A27 as 2", "script: updated by staircase triggers in R6, R85, R86 to track which pyramid floor the player transitions to"]
see: [knowledge/wram/PRISON_TOWN_EXIT.md, knowledge/wram/PYRAMID_ENTRANCE_SECTOR.md]
---
The Boy's floor in the pyramid; the Dog's is the next byte, `$7E:2358` (`PYRAMID_ENTRANCE_SECTOR`). A room's enter script puts
out whoever's floor is another (`$7E:2261`); the doors change the floor of the one who walked in (`camera_on_dog`).
Previously believed: one floor for both.
- `1`: Bottom level (Room 85)
- `2`: Top level (Room 86)
- `0`: Outside / cleared (Room 6)

Used by inter-level staircases and teleporters to route the separated party members to the proper floor elevation.
