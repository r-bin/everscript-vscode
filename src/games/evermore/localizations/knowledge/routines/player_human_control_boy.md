---
addr: 8FCD88
size: 187
end: 8FCE42
kind: code
category: 🧠
name: player_human_control_boy
title: Human Player Control & Movement Dispatcher (Boy)
confidence: confirmed
tags: [boy]
evidence: ["disasm: $8F:CD88 checks B-button $0800 in $0EB8, verifies Boy stamina $4EB7 >= 0x0400, drains 3 stamina per tick via ADC #$FFFD, maps D-pad to 16-way heading table at $8F:CC0E, and arbitrates Ring Menu $05A7/$05A9 and attack $ABED"]
see: [routines/player_human_control_dog.md, routines/entity_unfreeze_mobilize.md, routines/dog_forage_random_timer_reset.md, engine-core/player-movement.md]
---
Core per-frame human movement and controller input handler for the Boy:
- Checks B-button sprint hold (`$0EB8 & $0800`).
- Gated by full stamina gauge: requires `$4EB7 >= 0x0400` (1024 points).
- Drains 3 stamina units per frame while running (`ADC #$FFFD`).
- Decodes D-pad bits `$0105 & $000F` into 16-way directional heading via `$8F:CC0E`.
- Idle animation: saves `BOY_IDLE_TIMER` (`$1464`), reloads it (`$8F:B28D`), and with no direction held writes the saved
  value - 1 back (`$8F:CE91`): at 0 it draws `BOY_IDLE_ROLL` and plays `BOY_IDLE_ANIMATION` (15 in 16) or
  `BOY_IDLE_ANIMATION_RARE` (`$8F:CEB6`); no idle when `$1460` is 0.
- Dispatches Ring Menu triggers on Y button (`$05A7 = $4E89`, `$05A9 |= 0x0002`) and attack swing via `$8C:ABED`.
Full clean C decompilation: `docs/disassembly/engine-core/player-movement.md`.

Its first instructions (`lda BOY_IDLE_TIMER : sta $10`, 5 bytes) are taken by the build menu's Start button
(play-start `start_alchemy.asm`, `boy`). The game calls this routine only for a Boy a player steers, with that
player's pad in `PAD_UNUSED` (with two players the patch's `drive_who` calls it with the steering player's pad), so a
hook at its entry sees that player's presses and never the AI's.
