---
addr: 7E0AF7
size: 2
kind: var
name: LEVEL_BAZOOKA
title: Bazooka skill level and experience
lifetime: save
confidence: confirmed
tags: [weapon, combat]
evidence: ["disasm: $0ADD + 2*id indexed by weapon ID (equipment/weapons/_enum.json); $8F:805A..$807E init"]
---
Bazooka combat proficiency level (high byte) and experience (low byte), `$0100` default.
