---
addr: 7E2443
size: 2
kind: var
name: DOG_FORM_REQUEST
title: The Dog form a room asks for (applied and cleared by $8F:946B)
lifetime: room
confidence: confirmed
tags: [dog, room]
evidence: ["disasm: $8F:946B `ldx $2443`, and when non-zero runs form loader $8F:9471 and clears $2443 = 0", "scan: 76 room enter scripts write it; each value belongs to one act's rooms (tools/rooms/region-evidence.js)"]
see: [routines/dog_load_form.md, routines/dog_form_entries.md]
---
Byte index into the Dog form table (`2` wolf, `4` wolf+stick, `6` greyhound, `8` poodle, `$0A` Podunk dog, `$0C` toaster) written by room enter scripts and consumed by `$8F:946B`.

Previously believed: `ROOM_METATILE_DESCRIPTOR_PTR`.
