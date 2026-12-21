---
addr: 8DB4FA
end: 8DB7D5
size: 732
kind: code
category: 💾
name: save_slot_load
title: Load save slot from SRAM into WRAM
confidence: likely
tags: [save, sram]
evidence: ["disasm 2026-12-21: sets DB=$30, takes the slot base from $C4:599A indexed by ACTIVE_SAVE_SLOT ($0B3B, slot·2), copies the slot's fields into WRAM ($2210 names via $80:B149, the characters' records at $0A93.., $4FD7..), then $8D:B648-$B7D5 runs the save writer's six DMA blocks the other way (SRAM to WRAM)", "callers: one jsl, at $8D:B4DD in the load path $8D:B492 (entered by jml from $80:8C6C); the Party tab's two-boys save hooks that call (second_load)"]
---
Loads the save slot the player chose (`ACTIVE_SAVE_SLOT`, `$7E:0B3B`, slot·2) from battery RAM (bank `$30`) into WRAM: first
field by field (names, the characters' records), then in six DMA blocks, the same blocks the save writer uses
(`save_menu_sram_slot_checksum_and_validator`, `$8D:B323`-`$B46F`), read the other way. Previously misnamed as an alchemy
menu formatter: `$C4:599A` is the slot base table (`$6002`, `$6333`, `$6664`, `$6995`), not a formula table.

Called once, from `$8D:B4DD` in the load path (`$8D:B492`); the session start (`$80:8C74`, `gameplay_session_subsystems_init`)
runs after it, a new game's (`$80:B3A0`) never does. A 4-byte `jsl`, a clean hook site: the Party tab's `second_load`
(docs/2p/two-player-mode.md).
