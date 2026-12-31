---
addr: 90D481
end: 90D505
size: 133
kind: code
category: 🧠
name: map_palette_change_and_cgram_reload_enqueue
title: Steps the colour crossfade: blends palettes 1 to 7 and queues their CGRAM upload
confidence: confirmed
tags: [cgram, palette, crossfade]
evidence: ["disasm: whole body $90:D481-$D505 read against reconstructed-c/90/90D481_*.c", "SecretOfEvermoreRecomp bind-check 2026-12-31: C and ROM code agree in registers, WRAM, CGRAM and clock from 12 states with a fade running, also when stopped at the loop head (24 of 24)"]
---
Runs one step of a colour crossfade while `$150C` bit 0 is set (the Revealer in the undergrowth starts one); otherwise it returns at once.

For X = 4, 8 .. 28 (seven palettes) it takes a source pointer from `$90:D441`, a delta pointer from `$7E:65D1` and a target pointer from `$90:D461`, and has `$90:D34C` blend 16 colours at step `$150E`.
Then `$150E` moves towards `$1510` by `$1512`; when they are equal, bit 0 of `$150C` is cleared. The result at `$7E:6611` goes to CGRAM through `$80:85FA`.

X is the loop's only counter. C that stops at the loop head (`SOE_AT_LOOP`) must have it in `r->x`: kept in a local, the ROM code went on with an old X, read its pointers from anywhere and the recomp quit.

## Callers
- `$90:CBB3` (`Reload_families_when_a_script_changes_MAP_PALETTE_90CBB3`)

## Callees
- `$80:85FA` (`FUN_8085fa`)
- `$90:D34C` (`memory_block_copy_indirect_words`)

## Variables and memory
- `$150C` crossfade active (bit 0); `$150E` current step; `$1510` target step; `$1512` step rate
- `$7E:65D1` pointers to the colour deltas, 4 bytes a palette; `$7E:6611` the blended colours
