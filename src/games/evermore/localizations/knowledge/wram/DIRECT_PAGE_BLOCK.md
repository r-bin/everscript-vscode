---
addr: 7E0000
size: 256
kind: struct
name: DIRECT_PAGE_BLOCK
type: DirectPageBlock
title: SNES Direct Page continuous register scratchpad
lifetime: boot
confidence: confirmed
tags: [direct-page, math, registers, widescreen, widescreen.camera]
evidence: ["disasm: CPU register D is set to $0000 across core engine routines in banks $80..$9F", "disasm: direct page operations span $7E:0000..$7E:00E1 contiguously"]
see: [knowledge/wram/PPU_FRAME_COUNTER_LOW.md]
---
Continuous 256-byte (`$7E:0000`..`$7E:00FF`, size 0x0100) SNES Direct Page register scratchpad.

Internal functional partitions:
- `$7E:0000`..`$7E:0007`: Screen coordinate translation, camera scroll offsets, and coordinate math operands.
- `$7E:0008`..`$7E:0021`: General-purpose function parameters, return values, and inner loop counters.
- `$7E:0022`..`$7E:0028`: Long 24-bit source/destination memory pointers (dialogue streams, metasprites).
- `$7E:002E`..`$7E:0044`: Active palette indices, DMA channel settings, and metatile address offsets.
- `$7E:0046`..`$7E:0056`: Active actor entity loop index pointers and collision test registers.
- `$7E:007E`..`$7E:0086`: Script VM thread execution registers (active slot pointer, thread status, PC, bank).
- `$7E:008B`..`$7E:00DC`: Audio driver handshake parameters and sprite rendering coordinates.
- `$7E:00DD`..`$7E:00E1`: Hardware multiplication/division operands and sprite tile indices.
- `$7E:00E2`..`$7E:00FF`: Stack / Direct Page margin bytes.

## Camera fields (asm read 2026-11-09)

- `$59`/`$5B` (`camera_x`/`camera_y`): the **rendered** camera, top-left of the 256 × 224 screen in
  room pixels: target + shake, clamped to [0, `$7E:08F6`] / [0, `$7E:08F8`] by `$90:9F21`. Every
  world-to-screen conversion subtracts it (sprite depth `$8F:C773`, sleep/wake `$8F:C40F`, spawner
  `$8F:DDBB`, targeting `$8C:8658`, damage popups `$8C:888F`); camera mode 0 copies it into the BG
  scroll shadows (`$90:9A98`).
- `$BF`/`$C1` (`camera_target_x`/`_y`): where the camera wants to be: the scripted target
  `$7E:242B`/`$242D` when that is non-negative, else the deadzone filter on the camera actor
  `$7E:0F42`; clamped to the camera limits `$7E:23E9..$23EF` (`$90:9E93`).
- `$C5`/`$C7` (`shake_offset_x`/`_y`): screen shake added on top of the target.
- `$E0`/`$E1` are OAM assembler counters; nothing uses `$E2`/`$E4` as a camera (a recomp note
  once claimed so). Behaviour outside the screen: `docs/entities/off-screen-behaviour.md`.

## Script & Audio Fields

| Offset | Size | Name | Meaning |
|---|---|---|---|
| `+$7E` (`$7E:007E`) | 2 | `SCRIPT_VM_CURRENT_SLOT_PTR` | Address of the running thread's slot in `VM_SCRIPT_SLOTS` (`$28FC + n*$4F`); thread locals/args sit at `slot + $0F` |
| `+$82` (`$7E:0082`) | 3 | `SCRIPT_VM_PC` | 24-bit address of the next script bytecode byte (`$82..$84`) |
| `+$9A` (`$7E:009A`) | 1 | `MUSIC_VOLUME` | Current master music volume (`$FF` = full, `0` = silent), stepped by fades and sent to the sound driver with cmd `$28` |
| `+$9B` (`$7E:009B`) | 1 | `MUSIC_FADE_STEP` | Signed per-tick change of `MUSIC_VOLUME` while a music fade runs (`+` fade in, `-` fade out, `0` = no fade) |

Immediately followed at `$7E:0100` by the PPU Shadow Register mirror block.

## Long pointers into the room blob (measured 2026-11-19)

`tools/open-evermore` moved 112–119 of the 127 room blobs (`--random` 42, 7, 123456) and played the attract loop
and the 2m20 intro on the moved and the original ROM in lockstep. WRAM differed only in these 24-bit pointers, each
pointing to the same room and offset in both (`docs/open-evermore/progress.md`, S1):

| Pointer (lo, hi, bank) | Holds |
|---|---|
| `$2A..$2C`, `$36..$38` | a position inside the room blob being read (they change while a room loads) |
| `$8B..$8D` | a position inside the blob; so `$8B` is not (only) the audio handshake the partition list above says *(to verify which routine writes it)* |
| `$A7..$A9`, `$B0..$B2` | a position inside the blob, kept after the load |
| `$AA..$AC` | **one past the end** of the blob (room `$31`: `$AC:DE7C`, where the next blob starts) |
| `$7E:1064`, `$7E:1069` | the trigger table pointers (`STEP_ON_TABLE_PTR`, `B_TRIGGER_TABLE_PTR`) |

Nothing else in WRAM, the screen or the PC changed, so the engine keeps no fixed blob address: rooms can move
anywhere their placement rule allows (upper half, no bank crossing, ≤ 32 KiB). Which routine fills each slot is
not traced yet.

## Pointers into tile graphics (measured 2026-11-19)

Moving every 16×16 tile graphic as well (Open Evermore S3, `--random` 1, 2, 99) added these slots. They hold
pointers into tile graphics, so they differ between layouts while pointing at the same graphic and offset:

| Slot | Holds |
|---|---|
| `$12..$14` | the graphic being decoded (`$8C:C898` stores the low 16 bits at `$12`, the bank at `$14`); after a load `$12..$13` can keep the last graphic's low 16 bits while `$14` is reused |
| `$06..$07` | the dual-stream decoder's stream pointer, low 16 bits (bank in DB) |
| `$26..$28` | the animation streamer's source (`$90:A1B4`) |
| `$7E:0140 + 8·n`, n < 64 | a list of 64 long pointers to graphics, 8 bytes apart (form follows the graphic: `$8x` in an upper half, `$Cx` in a lower) *(which routine fills it: to trace)* |
| `$B2` alone | after a room load `$B0..$B1` are cleared and `$B2` keeps the room blob's bank (seen once rooms change banks) |

Moving the tiles changes how long a room load takes: the original and the moved ROM fall out of step for up to
17 frames and come back with identical WRAM. Keeping each graphic's page offset, or its page offset and bank half,
does not remove that, so it is not page-crossing cycles alone *(cause open; the list at `$0140` suggests the order
of the pointers matters)*. Once in 4 seeds (7) the shift cost a lag frame and the playback never got back in step.
