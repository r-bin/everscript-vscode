---
addr: 8FD0A8
size: 8
end: 8FD0AF
kind: code
category: 🧠
name: ai_companion_dog
title: Behaviour $06 COMPANION_DOG — the Dog when the Boy is controlled
confidence: confirmed
tags: [entities, ai]
evidence: ["disasm: decompiled in full (v0.342.0): controlled → $8F:CECC; 0 HP → $8F:D28C; L/R held ($0EC6 & $30) → $8F:D018; tether; target by $0B0D; charge goal $8F:DDB3[$0B0F]; without a target the sniff spot $1453-$1459 or idling (states $B sit, $D walk, $C)", "cdl: executed"]
see: [docs/entities/ai-behaviours.md, reconstructed-c/8F/8FD018_companion_follow.c]
---
Like `COMPANION_BOY`, plus sniffing and the idle sitting.

State `$0D` walks straight along the facing until a wall (then `$0C`, then `$0B`) or the tether (about 115 px, then `2`). The player's control
leaves the state alone, so after a direction and Select the Dog walks on that way if the AI was in `$0D` before: the players' trick
to send him over doors, which he does not set off. Measured 2026-12-11 from the Act 1 and Act 2 starts; the two-player mode sets
the state itself (`docs/2p/two-player-mode.md`).
