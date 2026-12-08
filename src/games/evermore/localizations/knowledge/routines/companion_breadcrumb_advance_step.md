---
addr: 8F9967
size: 351
end: 8F9AC5
kind: code
category: 🧠
name: companion_breadcrumb_advance_step
title: Advances companion along recorded breadcrumbs, interpolating 16-direction headings
confidence: confirmed
tags: [companion, dog, navigation, breadcrumbs, angle]
evidence: ["disasm: the whole routine $8F:9967-$8F:9AC5 (its pieces sub_8F9A09 .. sub_8F9ABB included) traced for the bound C (v0.543.0): three headings rec[$3C0E], rec[$3C0C], rec[$3C10] from node pairs via $8F:AA51 turned round (EOR #$08), node deletes via $8F:9E49, steering bits 7/6 of rec[$3C12]", "g1: reconstructed-c/8F/8F9967_companion_breadcrumb_advance_step.c equals the ROM on 47 real and 738 fuzzed states", "trace: executed on follower companion physics update pass"]
see: [docs/disassembly/entities/companion-navigation.md, docs/disassembly/entities/companion-leash.md, routines/companion_waypoint_anchor_init.md, routines/companion_waypoint_history_poll.md]
---
A follower (record X = DP `$4E`) walks the leader's trail of 3-byte breadcrumbs (x, y, layer) at `$3BC9 + X` up to the
list end `rec[$3BFF]`; the anchor `rec[$3C01]` is the node it heads for. Each pass:

1. Keeps the anchor at least two nodes in (`X + 6`); at the end sets `rec[$3C10]` = `$FFFF` and returns.
2. Aims three headings, each the 16-way direction (`$8F:AA51` on the byte deltas, turned round with `EOR #$08`) from one
   node toward the next older, with the distance in the high byte, and copies the node's position beside it:
   `rec[$3C0E]` node Y−6 → Y−3 (target `$3C06..$3C08`), `rec[$3C0C]` node Y−9 → Y−6 (target `$3C03..$3C05`; 0 while the
   anchor is at `X + 6`), `rec[$3C10]` node Y → Y−3 (target `$3C09..$3C0B`). A distance of 0 deletes a node (`$8F:9E49`)
   and starts over.
3. A turn that bends back (none of bits 1-2 in `(dir ^ 9) − rec[$3C0E]`) drops the node behind and starts over (the
   anchor's low byte only is written there: an 8-bit store); when the turns agree and both distances are 0 the anchor
   moves one node on and the pass starts over.
4. Else sets bit 7, bit 6 or neither of `rec[$3C12]` from the parity of the three directions and returns.

C: `reconstructed-c/8F/8F9967_companion_breadcrumb_advance_step.c` (bound in the recomp).
