---
addr: 7E0AF7
size: 2
kind: var
name: LEVEL_BAZOOKA
title: Bazooka skill level and experience
lifetime: save
confidence: confirmed
tags: [weapon, combat]
evidence: ["disasm: $0ADD + 2*id indexed by weapon ID (equipment/weapons/_enum.json); $8F:8054..$807D set $0ADD-$0AF6 to $0100, not this word"]
---
Bazooka combat proficiency level (high byte) and experience (low byte). A new game leaves it 0 (the other weapons start at `$0100`),
and a kill with the Bazooka does not count (`$8F:9741`): held, its charge stops at 0.
