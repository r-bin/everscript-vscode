---
addr: C43C92
end: C43E39
kind: table
size: 424
category: 📋
name: animate_id_records
title: Global animate() id -> animation record (212 words, right before the record table)
confidence: confirmed
tags: [animation, tables]
evidence: ["disasm: `lda.l $C43C92,x` at $8C:E13C resolves animate(entity, mode, id) for ids below $8000 (docs/entities/animation_script.md)", "scan: the only code operand into $C43C92-$C43E39; the other 100 byte patterns are data (v0.226.0)", "test: tools/table-hack moved it to $B1:F000; the attract-loop playback (reader hit 4x) plays identically, and the freed bytes hold a new record group read through a Dog form slot (v0.226.0)"]
see: [docs/adding-animations.md, docs/extension-tables.md]
---
Each word is a record id, a 16-bit offset in bank `$C4`. The table ends where the record table
starts (`$C43E3A`).

Moving it is the cheapest way to free space inside `$C4`, where every animation record must live:
424 bytes, i.e. 26 four-facing groups.
Open Evermore writes it as `animations/animate.json` (key = the parameter name scripts pass to `animate()`, value = animation); implode rebuilds this table and moves it when new records need bank `$C4`.

Scenes pose the Boy and the Dog in pairs (scan of the animate commands within 28 bytes of each other, 2026-12-23): the Dog's ids `$3A`, `$48`, `$5A`
(asleep) stand beside the Boy's `$28` or `$1A`; `$3C`, `$40`, `$52`, `$54`, `$66` (falling) beside `$26` or `$22`; `$44` (landing) beside `$24`; `$38`
beside `$20`; `$58` beside `$2E`. The two-player patch gives a second boy the Boy's of the pair (`second_boy_poses`, docs/2p/two-player-mode.md). `$46`, `$4E` and `$62` move
the Dog by their own steps; with a pose that does not, the leap in the pyramid (`$55`) never crosses its gap.
