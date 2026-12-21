---
addr: 7E0BF9
size: 2
kind: var
name: RING_MENU_CURSOR_SECTOR
title: Ring menu: the slot chosen once (blinks), $FFFF none
lifetime: frame
confidence: confirmed
tags: [mode7, flight]
evidence: ["c: reconstructed-c/8E/8EB02C_mode7_flight.c compares sample index A with $0BF9 to toggle vehicle cursor highlight via frame counter $0100 bit 3"]
see: [knowledge/wram/RING_MENU_CATEGORY_INDEX.md, knowledge/wram/MODE7_CAMERA_TARGET_OFFSET_X.md]
---
Active sample index for Mode 7 flight entity tracking and destination cursor focus.

When `ring_draw_items` processes the flight projection loop, it compares the current node index with `$7E:0BF9`. When matched, the engine flashes the target cursor indicator by testing bit 3 of the frame counter (`$7E:0100`).

Correction (v0.599.0): this is the open ring's slot chosen once (`RING_PICKED` in evermore-ram.asm), `$FFFF` for none. In rings
with `RING_FLAGS` bit 1 (weapons, armour) the first B stores the cursor's slot here (`$8E:AE1B`) and the item blinks (`$8E:B4CD`); a
second B on the same slot confirms it (A = `$0040`); Y clears it (`$8E:AE47`), and a second Y closes the ring. The routine that tests it
draws the ring's items, not a Mode 7 flight (`routines/ring_draw_items.md`).
