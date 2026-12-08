---
addr: 7E0AEF
size: 2
kind: var
name: LEVEL_1_SPEAR
title: Horn Spear skill level and experience
lifetime: save
confidence: confirmed
tags: [weapon, combat]
evidence: ["disasm: $0ADD + 2*id indexed by weapon ID (equipment/weapons/_enum.json); $8F:805A..$807E init"]
---
Horn Spear combat proficiency level (high byte) and experience (low byte), `$0100` default.
