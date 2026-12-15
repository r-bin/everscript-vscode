---
addr: 8FD066
size: 66
end: 8FD0A7
kind: code
category: 🧠
name: ai_companion_boy_follow
title: COMPANION_BOY past the controlled check: follow the Dog, then decide
confidence: confirmed
tags: [entities, ai]
evidence: ["disasm: $8F:D05E is `cpy $0F42 : bne +3 : jmp $CD88` (8 bytes, the same shape as the Dog's at $8F:D0A8); the following starts at $8F:D066, as ai_companion_dog_follow starts at $8F:D0B0", "use: the Party tab's two-player mode jumps here for the character the AI keeps (v0.574.0)"]
see: [routines/ai_companion_boy.md, routines/ai_companion_dog_follow.md, docs/entities/ai-behaviours.md]
---
Not a routine of its own: the second instruction block of `COMPANION_BOY`, the Boy's twin of `ai_companion_dog_follow`.
