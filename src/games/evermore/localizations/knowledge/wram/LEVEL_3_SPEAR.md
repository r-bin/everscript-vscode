---
addr: 7E0AF3
size: 2
kind: var
name: LEVEL_3_SPEAR
title: Lance skill level and experience
lifetime: save
confidence: confirmed
tags: [weapon, combat]
evidence: ["disasm: $0ADD + 2*id indexed by weapon ID (equipment/weapons/_enum.json); $8F:805A..$807E init"]
---
Lance combat proficiency level (high byte) and experience (low byte), `$0100` default.
