---
addr: $7E:05A7
name: RING_MENU_CALLER_ACTOR
type: entity
tags: []
confidence: verified
evidence: ["cdl", "disasm"]
---
Pointer to actor entity that opened active ring menu (Boy $7E:4E89 or Dog $7E:4F37).

Also the caster of every formula cast from the ring (`ALCHEMY_RING_ACTIONS`: read at `$8E:867F`-`$8E:8CF1`, `$8E:AD77`); set only
when a ring opens (`$8E:E51D`, `$8E:E53C`) and kept after it closes. Written also at `$8C:E35B`, `$8C:EFA4`, `$8C:EFE8`,
`$8E:A34C`, `$8E:A361`, `$8F:CDE8`, `$8F:CE04`, `$8F:CF1B`, `$8F:CF37` (byte search, 2026-12-19; those purposes not read).
