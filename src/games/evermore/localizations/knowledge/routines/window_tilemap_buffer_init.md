---
addr: 8CAF2B
size: 165
end: 8CAFCF
kind: code
category: 🧠
name: window_tilemap_buffer_init
title: Window Tilemap Line Buffer & DMA Staging Initializer
confidence: confirmed
tags: [window, ui, dialogue, tilemap, dma, reconstructed-c]
evidence: ["disasm: takes window record index in Y ($034D, $03DD, $0435); reads window row offset +$1C,Y and height +$1E,Y; calculates shadow tilemap buffer offset via hardware multiplier $4202/$4216; sets WRAM destination registers $2181-$2183 to Bank $7F ($7F:C800 shadow buffer); configures DMA channel 1 transfer parameters ($4311=$80 WMDATA, source $4312 from +$26,Y, font bank $4314=$C4, length $4315=16 bytes); clears and aligns active text line staging buffer; returns via RTL at $8C:AFCF", "ROM bytes $8C:AF7F-$AFCF (2026-12-08): the glyph loop runs on to DEC $32; BNE $AF45 at $AF8A, then the VRAM upload loop $AF96-$AFBB and the tail to the RTL; the CDL had split $AF96 off as a subroutine and $AF81-$AF95 as padding", "callers: dialogue_stream_target_actor_name ($8C:89FD), oracle_render_target_stats_card ($8E:8A1D), dialogue_format_and_append_line ($8C:9E03), window_tilemap_dma_commit ($8C:ACD0), expand_current_amount_in_text ($8C:D5AA), shop_mode_catalog_loader ($8E:9EF0), script_op_a0 ($8C:E628) and 4 more"]
see: [routines/format_32bit_integer_to_decimal_ascii.md, knowledge/wram/SHADOW_TILEMAP_BUF.md, docs/disassembly/ui/dialogue-window.md, reconstructed-c/8C/8CAF2B_window_tilemap_buffer_init.c]
---
Initializes the tilemap staging line buffer and DMA transfer channel for a window record passed in register `Y`:
- Reads window line spacing, column offset (`+$1C,Y`), and vertical dimension (`+$1E,Y`) from the active window descriptor.
- Computes destination VRAM/WRAM buffer coordinates via the SNES hardware multiplication coprocessor (`$4202`/`$4216`).
- Prepares WRAM destination registers `$2181`–`$2183` targeting the Bank `$7F` shadow tilemap memory buffer (`$7F:C800`).
- Configures DMA channel 1 registers targeting the Bank `$C4` proportional font glyph dictionary (`$4314 = $C4`, `$4311 = $80` WMDATA, transfer count 16 bytes per character tile).
- Clears active text line memory and prepares window border geometry for stream formatting routines.

What the bytes do, exactly (checked by rewriting the C from them, 2026-12-08, everscript-vscode 0.532.0):
- The multiplier input is `XBA` of the whole word `+$1C,Y` ORed with the whole word `+$1E,Y`, written as one 16-bit
  store to `$4202`/`$4203`; the product `$4216` is the glyph row count, kept in `$32`, and `count << 4` (16 bytes a
  row) in `$06`.
- The glyph loop (`$AF45`-`$AF8A`) runs one 16-byte DMA a row from `$C4:(+$26,Y)` to `$7F:(+$18,Y + $02)`, steps `$02`
  by `$10` and `$04` by 8 **with the carry out of `$02`** (no `CLC` before the second `ADC`), and ends on `DEC $32;
  BNE`: a count of 0 runs 65,536 rows.
- The upload loop (`$AF96`-`$AFBB`) takes `$800` bytes off `$06` while that stays non-negative: queues the chunk
  (`$80:8650`, X = `$800`), waits for the NMI (`$80:858C`), and steps `$26` by `$800` and `$2E` by `$400`. The rest
  (X = `$06`) goes through `$80:8650` once more; then `+$0A,Y`/`+$0C,Y` are copied to `+$00,Y`/`+$02,Y`.
- Because of the NMI wait, the routine can take many frames; the recomp runs its C pass by pass (`SOE_AT_LOOP` at `$AF45`).
