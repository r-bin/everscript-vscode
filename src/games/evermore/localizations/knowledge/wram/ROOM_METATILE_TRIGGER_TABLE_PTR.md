---
addr: $7E:1064
name: ROOM_METATILE_TRIGGER_TABLE_PTR
type: u24
tags: [map, map.triggers]
confidence: verified
evidence: ["cdl", "disasm"]
---
24-bit pointer to the room's step-on trigger table in ROM.

## Notes

Measured 2026-11-10 (recomp, room `0x51`): `$1062` = `$0036`, `$1064` = `$A9:AEE6`, whose first record
is the ROM's first step-on record; `$1067` = `$0096`, `$1069` = `$A9:AF1E`, the first B-trigger
record. So this is the **step-on** table, as `docs/map-format/room-reference.md` §10 says.
Previously believed: "24-bit far pointer to active room metatile boundary trigger definitions in ROM ($7E:1064..$7E:1066; $90:8EE2).". The name is kept for now (soe_ram.h, references); a rename is open.

Measured 2026-12-07 (headless snes9x, US): pointing `$1064` at a one-record table elsewhere (bank `$FF`)
with `$1062` = 6 for one frame makes `$8F:ACB1` run that record where the character stands, B-trigger
records included (same 6-byte layout `y1 x1 y2 x2 id`). The door walk's run cheat
(`tools/door-randomizer/walk-emu.mts` `stepRunningTrigger`) does this to fire triggers it cannot reach.
