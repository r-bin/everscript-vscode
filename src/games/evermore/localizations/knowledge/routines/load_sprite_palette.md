---
addr: 90CF3A
size: 126
end: 90CFB7
kind: code
name: load_sprite_palette
title: Load a sprite palette (16-bit address in bank $90) into a palette slot and upload it to CGRAM
confidence: confirmed
tags: [sprites, palettes]
evidence: ["disasm: `phb : phk : plb : phy`, then A = palette address -> Y, copies words +2..+1E with `lda $0002,y` (DB = $90) to $7E6289 + 32*slot, then `jsl $90CFB8`", "disasm: $90:CFB8 builds a DMA source at $26/$28 from the same address with `lda.w #$0090 : sta $28` ($90:CFD2) and calls the CGRAM updater $C0:85FA", "callers: $8F:825E, $8F:952C, $90:CC56, $90:CC63, $8F:9359", "test: tools/table-hack/hooks.js reads addresses below $8000 as bank $FA at both sites; a recoloured Mosquito palette lands in CGRAM next to the vanilla one, but the added cycles change the RNG from frame 374 of the attract loop (v0.223.0)", "c: G1 passed (tools/c-to-rom/g1.mts, v0.399.45): 34/34 states (34/34 oracle) match ROM, mutation caught"]
see: [docs/entities/palettes.md, docs/extension-tables.md, routines/enemy_index.md]
---
Every sprite palette the game loads goes through this pair. Character record `+0x09` and `+0x0B`,
the weapons' `+0x04` and the dog forms' `+6` are all 16-bit addresses in bank `$90`. Every vanilla
palette sits in the upper half (≥ `$8000`). Bank `$90` has no free space, so more palettes need a
hook here or room freed elsewhere in the bank.

The Boy's and Dog's low-HP flash (`$8F:9583`, `$8F:95EB`, `$8F:966E`, `$8F:96D6`) and `$90:8A2F`
also set up a bank-`$90` pointer. They read the party's own palettes. So do the status effects' copies (`$90:C9CD`, `$90:C9E5`, `$90:CA0F`, `$90:CA38`).
The work-RAM copy of the Dog's slot (colors 1-15) is `$7E:6369`, the Boy's `$7E:6349`; the end of the flash uploads it.
