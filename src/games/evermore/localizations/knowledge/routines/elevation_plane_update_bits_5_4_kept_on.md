---
addr: 8fa906
size: 14
end: 8FA913
kind: code
category: 🧠
name: elevation_plane_update_bits_5_4_kept_on
title: Metatile collision elevation plane extractor and bridge transparency updater
confidence: confirmed
tags: [collision, map, elevation, plane, physics]
evidence: ["disasm: tests bits 13 and 6 ($2040) of collision word; extracts plane bits 5..4 ($0030) into DP $44; toggles bridge transparency bit 6 via TRB/ORA", "trace: called during actor movement, stair traversal, and elevation transitions"]
see: [docs/disassembly/maps/elevation-transfer.md, routines/elevation_plane_transition_gate.md, routines/probe_metatile_collision.md]
---
Extracts the 2-bit elevation plane (bits 5..4) from a metatile collision word into Direct
Page `$44`, in three ways: an ordinary tile gives its plane; a plane-transparent one (bit 6: a bridge
and the way below it) leaves the plane as it was and only clears bit 6 of `$44` (`TRB`); an always-walkable
one (bit 13 without bit 6: a rope, a ladder, a current) gives its plane and sets bit 6 (`ORA #$0040`),
which lets the entity step to the next lower plane (`$90:9E5D`). What follows from it:
`docs/map-format/map_collision_mechanics.md` §3.1.
Full disassembly and clean C reconstruction: `docs/disassembly/maps/elevation-transfer.md`.
