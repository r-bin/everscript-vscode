---
addr: 7E0AE3
size: 2
kind: var
name: LEVEL_3_SWORD
title: Crusader Sword skill level and experience
lifetime: save
confidence: confirmed
tags: [weapon, combat]
evidence: ["disasm: $0ADD + 2*id indexed by weapon ID (equipment/weapons/_enum.json); $8F:805A..$807E init"]
---
Crusader Sword combat proficiency level (high byte) and experience (low byte), `$0100` default.
