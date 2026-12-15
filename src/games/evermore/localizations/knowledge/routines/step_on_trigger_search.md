---
addr: 8FACB1
size: 27
end: 8FACCB
kind: code
category: 🧠
name: step_on_trigger_search
title: Search room step-on triggers against actor metatile cell position
confidence: confirmed
tags: [maps, triggers, movement, collision, script-vm]
evidence: ["disasm: loads trigger count from $1067 and 24-bit pointer from $7E:1069; calls scan_room_triggers coordinate conversion ($8F:ACCE); iterates 6-byte entries [y1, x1, y2, x2, scriptId] testing bounds via $8F:ACEF; updates current latched trigger in $7E:2429; launches script thread via $8C:CE5C", "disasm 2026-12-15: no push between the entry and $8F:AD10 (ldy $4C : lda $14 after tax: X = the found box's script, A 16-bit); $14 nonzero skips the latch compare and store ($2429) and starts the box anyway; two players hook $8F:AD10 to find a box without starting it", "trace: executed on entity movement to evaluate floor doorway transitions and cutscene trigger lines"]
see: [docs/disassembly/maps/step-triggers.md, routines/trigger_box_test_origin_added_far_edge_exclusive.md, routines/leader_step_on_cell_test.md, routines/scan_room_triggers.md]
---
Scans active room step-on triggers against the actor's metatile coordinates,
testing bounding box inclusion and updating the latched trigger ID in `$7E:2429`
to launch room transitions and cutscene scripts.
Full disassembly and clean C reconstruction: `docs/disassembly/maps/step-triggers.md`.

`$7E:0014` (SEARCH_ANY_BOX in our includes) is cleared at the start of the search; when another entry sets it, the found box
starts even if it is the latched one. The two-player patch hooks `$8F:AD10` (4 bytes, `ldy $4C : lda $14`) to ask
the search where a character stands without starting its script.
