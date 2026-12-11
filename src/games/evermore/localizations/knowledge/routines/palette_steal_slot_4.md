---
addr: 90CE92
size: 31
end: 90CEB0
kind: code
category: 🧠
name: palette_steal_slot_4
title: Evict and steal sprite palette slot 4 when dynamic pool is exhausted
confidence: confirmed
tags: [sprites, palettes, eviction, cgram]
evidence: ["disasm: compares A with $7E:127C; if it differs, $90:CEB6 gives users of the slot their own palette back, stores A, loads the colours with X = 4 ($90:CF3A) (re-read v0.556.1)", "cdl: callers $8C:E61F, $91:C5E5, $91:C61E"]
see: [docs/disassembly/entities/palette-allocator.md, routines/sprite_palette_allocator.md]
---
Puts the palette in A into byte offset 4 of `$7E:1278`, which is **sprite palette 2**, whoever uses it. The enemy allocator does this for
the fifth distinct palette, spells do it for their own colours. If it already holds that palette nothing is loaded.

Previously believed: slot 4 of `$7E:0DE0`, CGRAM palette 12.
