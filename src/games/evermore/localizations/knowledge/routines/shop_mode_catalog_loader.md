---
addr: 8E9FA8
size: 57
end: 8E9FE0
kind: code
category: 🧠
name: shop_mode_catalog_loader
title: Route vendor shop catalogs by mode bitmask and position carousel icons
confidence: confirmed
tags: [shop, ring-menu, ui, mode]
evidence: ["disasm: inspects mode flags in $0E6C (bit 2 standard $8E:9BC1, bit 3 alchemy $8E:9C28, default rare $8E:9BF4); sets carousel radius 16px (DP $02 = 0x0010) and angular arc 224 degrees (DP $04 = 0x00E0); calls positioning routines $90:CFF0 and $90:CCA4; clears interaction flags in $05A9", "trace: executed when transitioning into vendor shop menus"]
see: [docs/disassembly/ui/shop-mode-selector.md, docs/disassembly/ui/shop-catalogs.md, routines/shop_load_catalog.md, routines/shop_menu_load_armor_catalog_items.md]
---
Routes shop view modes according to configuration bits in `$7E:0E6C` (Standard items, Alchemy
ingredients, or Rare/special goods), establishing circular carousel geometry (16px radius,
$224^\circ$ arc span) and invoking sprite layout routines `$90:CFF0` and `$90:CCA4`.
Full disassembly and clean C reconstruction: `docs/disassembly/ui/shop-mode-selector.md`.

It does not return by itself: after the catalog and the window set-up it jumps (`jmp $A0DE` at `$8E:A08E`) into the ring routine,
past that routine's entry `$8E:A091`, and the ring's own `rtl` returns to opcode `0x8A` when the shop closes (read in the ROM,
2026-12-19; see script_op_8a_open_shop).
