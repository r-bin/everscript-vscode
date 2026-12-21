---
addr: 8EB33D
size: 415
end: 8EB4DB
kind: code
category: 🧠
name: ring_draw_items
title: Draw the open ring menu's items, with the face on what is held or worn
confidence: confirmed
tags: [mode7, flight, rendering, widescreen, widescreen.mode7]
evidence: ["disasm: clean vanilla VFS range $8E:B33D-$8E:B505; initializes a counted loop, forms masked indexed samples from $061B and hardware quotient $4214, and writes signed-sample results to DP $02/$04", "disasm: calls $90:80D2 and dispatches indexed sprite/record paths using $05AB, $8E:B506/$8E:B512 data, $80:9033, and $90:81BD; returns at $8E:B505", "caller: $8E:B02C invokes this entry after $8E:B520"]
see: [docs/disassembly/engine-core/mode7-flight.md, routines/trig_sine_table.md, routines/mode7_flight_frame_engine.md, routines/direct_sprite_draw_oam.md]
---
This routine is called by `$8E:B02C` during the flight frame. It initializes a count in DP `$0A`, a loop counter in DP `$32`, and an entry offset in DP `$0E`. Each iteration uses the quotient at `$4214` with `$061B` to form a masked byte offset into the signed-word table at `$80:88A3`; the second sample is `$0080` bytes later. Sign-dependent hardware-multiply paths calculate scratch values in DP `$02` and `$04` using `$0615` and `$0617` as bases. These two WRAM values are read but are not written by this routine.

The routine then calls `$90:80D2`, adjusts its scratch coordinates using DP `$59`/`$5B` and `$0BFB`/`$0BFD`, tests `$05AB`, and uses indexed record data to choose sprite work through `$80:9033` or `$90:81BD` (which tail-jumps to `$80:9033`). It advances DP `$0E` by `$0010`, increments DP `$32`, loops, and returns at `$8E:B505`. Indexed data at `$8E:B506-$8E:B51F` is outside this routine.

Previously believed: this entry directly integrated sine/cosine velocity deltas into `$0615`/`$0617`. The disassembly contradicts that model; it reads those addresses but does not store to them.

The full ROM control flow is documented in `docs/disassembly/engine-core/mode7-flight.md`. The C translation models the observed flow using explicit memory and hardware-operation interfaces; opaque pointer and field meanings remain unresolved.

Correction (v0.599.0): this draws the open ring menu's items, not a Mode 7 flight. `$0615`/`$0617` are the ring's origin
(`RING_ORIGIN_X`/`_Y`), `$32` the slot drawn, `($95)` the ring's buffer. From `$8E:B44D`, rings whose `RING_FLAGS` (`$05AB`) has a bit of
`$007C` mark an item: bit 6 (the weapons ring) puts a small face (`$C4:5A75` entry 0, the Boy's) on the weapon equal to `WEAPON`
(`$8E:B46E`); bit 3 (armour) puts the Boy's face on his four pieces (`$0AC0`, `$0AC2`, `$0AC4`, `$0ABE`... the Boy's three and the Dog's
collar `$0ABE`, which gets the Dog's face by form: `$7E:2363` → `$8E:B512` → entries 3-12). `$C4:5A75` holds five 3-byte sprite
records (the Boy's face, the Dog's per form), their palettes at `$8E:B506`. `$8E:B4CD`: the slot in `RING_PICKED` (`$0BF9`, chosen once)
blinks with bit 3 of the frame counter. The two-player patch hooks `$8E:B476` (`ring_face`) to put a face on each boy's weapon.

Previously named `mode7_flight_sample_and_sprite_dispatch` (v0.599.0 renamed it for what it does).
