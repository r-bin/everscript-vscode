---
addr: 7E22EA
size: 1
kind: flags
name: GAMEPLAY_FLAGS_22EA
title: Shared loot, room-load, and render flags
lifetime: unknown
confidence: confirmed
tags: [loot, room, system, flags]
evidence: ["disasm: global 0x3e clears bit 0 and sets it only when the pickup is counted in; the pickup driver also clears it for the dog's fake pickup (routines/loot_count_in.md, routines/loot_gourd.md)", "disasm: room-entry pre-roll waits until bits 3, 4, and 5 are all set; the documented meanings are map/collision ready, characters positioned, and palette ready (routines/room_enter_pre_roll_wait_and_entity_spawn.md; docs/disassembly/maps/room-spawn-align.md)", "disasm: opcodes 0x82 and 0x83 read bit 7 and copy it to $7E:0B29 bit 0 (routines/restore_color_math_snapshot.md, routines/apply_color_math_settings.md)", "evs: rooms 0x31 and 0x61 manipulate bits 3, 4, and 5; global 0x56 checks bit 5 as an outro hold-cancel flag (docs/scripts/unnamed-memory-audit.md; routines/fade_in_hold_fade_out.md)", "disasm: main_loop_entry sets bit 2 at power-on when sram_verify_all_save_slots finds no valid save ($80:8B8x), then goes straight to name entry instead of the load menu ($80:8BF9)", "disasm: per_frame_field_tick $8E:E42A sets bit 5 while bit 3 is set and Start ($0104 & $1000) is held", "evs: room 0x31's enter script arms the Start skip (bit 3 on, bit 5 off) only when bit 2 is clear: `if (<0x22ea, 0x04>) goto $92:E4BD` at $92:E4AB; emulator: with bit 2 cleared by hand, or that jump's distance 0, Start in the 1965 intro leads to the name entry (tests/debugger/play-start.test.mts)"]
see: [docs/disassembly/engine-core/shared-flags-22ea-22eb.md, docs/scripts/unnamed-memory-audit.md, routines/main_loop_entry.md, routines/loot_gourd.md, routines/loot_count_in.md, routines/room_enter_pre_roll_wait_and_entity_spawn.md, routines/restore_color_math_snapshot.md, routines/apply_color_math_settings.md]
---
`$7E:22EA` is a shared one-byte flag field, not a single-purpose loot byte or room-load enum. Its bits are read and written by the pickup driver, room-entry synchronization, intro/outro scripts, and screen-layer opcodes. Lifetime is recorded as unknown because these uses mix persistent gameplay state and transient engine handshakes.

## Bits
| bit | meaning |
|---|---|
| `0x01` | Last pickup counted in successfully. Global `0x3E` clears it before attempting the reward and sets it only when the item was added. The gourd driver also clears it when the Dog performs a fake pickup. |
| `0x02` | No meaning established. |
| `0x04` | No save found at power-on: set by `main_loop_entry` when `sram_verify_all_save_slots` finds no valid slot; the boot then opens name entry instead of the load menu. Room `0x31` (the 1965 intro) reads it to refuse the Start skip: the game lets Start skip the intro only to a player with a save. play-start's `letStartSkipIntro` patches that test out. |
| `0x08` | Room-entry readiness: map metatiles and collision data are ready. Also the Start-skip enable: while it is set, `per_frame_field_tick` ($8E:E42A) turns a held Start into bit `0x20`. The intro scripts set it in rooms `0x61` (always) and `0x31` (only with a save). |
| `0x10` | Room-entry readiness: character records/positions are ready. Also used by the Podunk intro/showcase scripts. |
| `0x20` | Room-entry palette readiness. Also "Start pressed": the intro/showcase scripts test it to skip ahead, and global `0x56` to cut an outro hold short. |
| `0x40` | No Secret of Evermore meaning confirmed for this audit. An older external-core label associated it with a Boy flower-death screen; that label is not treated as verified here. |
| `0x80` | Screen-layer override latch: opcodes `0x82` and `0x83` copy this bit into `$7E:0B29` bit 0 after writing the PPU layer/color-math registers. |

## Notes
Some handlers use 16-bit accumulator operations at `$7E:22EA`; the masks they apply to this field are confined to its low byte and preserve the adjacent `$7E:22EB` byte. See the linked decomp note for the access paths and caveats.
