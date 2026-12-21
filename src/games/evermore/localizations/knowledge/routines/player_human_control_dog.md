---
addr: 8FCECC
size: 332
end: 8FD017
kind: code
category: 🧠
name: player_human_control_dog
title: Human Player Control & Movement Dispatcher (Dog)
confidence: confirmed
tags: [dog]
evidence: ["disasm: $8F:CECC checks B-button $0800 in $0EB8, verifies Dog stamina $4F65 >= 0x0400, drains 3 stamina per tick via ADC #$FFFD, maps D-pad to directional heading, and arbitrates attack bite and ring menus"]
see: [routines/player_human_control_boy.md, routines/ai_companion_dog_follow.md, engine-core/player-movement.md]
---
Core per-frame human movement and controller input handler for the companion Dog when manually controlled (via SELECT toggle or in Dog-first chapters):
- Checks B-button sprint hold (`$0EB8 & $0800`).
- Gated by full stamina gauge: requires Dog stamina `$4F65 >= 0x0400` (1024 points).
- Drains 3 stamina units per frame while running (`ADC #$FFFD`).
- Decodes D-pad bits `$0105 & $000F` into 16-way directional heading.
- Dispatches Dog attack bite animation and Ring Menu triggers.
Full clean C decompilation: `docs/disassembly/engine-core/player-movement.md`.

The partner button (X, `$0040`) opens the Boy's menu whenever `$4E99 & $1021` is 0 (not dead, not held), also while he casts. His own
button does not open it then. So the Dog's player can stack his spells up to the 8 effect slots, the players' "8-cast" (measured
v0.556.1 with Heal: 8 alive, the 9th refused, against 1 as the Boy; `docs/2p/two-player-mode.md`).

Its first instructions (`lda $0EB8 : bit #$0800`, 6 bytes; the branch after them reads the bit test's flags) are taken by
the build menu's Start button (play-start `start_alchemy.asm`, `dog`). Like the Boy's, it runs only for a Dog a
player steers, with that player's pad in `PAD_UNUSED`.
