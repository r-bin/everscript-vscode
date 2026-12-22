---
addr: 8FB564
size: 130
end: 8FB5E5
kind: code
category: 🧠
name: entity_contact_handler_bypass
title: Entity Contact Damage Handler Bypass Check
confidence: confirmed
tags: [combat, entity]
evidence: ["disasm: $8F:B564 inspects entity record flag bit 1 (NO_CONTACT, 0x0002) to bypass contact damage and collision triggers for non-hostile entities", "test: in the bundled core a Mini-Taur or Rimsala Dog with +$10 = $0106 ran into an enemy without effect; with $0104, or with the `bne`s at $8F:B56A and $8F:B5C8 removed, its charge emptied and the enemy lost HP (v0.553.1, tests/debugger/party/one-player.test.mts)"]
see: [routines/test_entity_pair_overlap.md, routines/character_records.md, combat/hitbox-intersections.md]
---
Contact damage gatekeeper:
- Evaluates entity flag bit 1 (`0x0002`, seeded from character record `+0x05`).
- When set, bypasses the contact damage callback at record `+0x30` so touching friendly NPCs or non-combat objects inflicts no damage.
- The bit is read on the one that **touches**, and it is the same bit a script sets for "invincible" (opcode `A9` selector
  `$14`): an invincible Boy or Dog deals no contact damage. In vanilla nobody notices, since neither has contact bits.
- The second pass (`$8F:B587`, the bumped one against the mover) has its own copy of the test at `$8F:B5C2`.
- Contact needs two bodies: the flowers (records 25-28), 54, 55 and 83 have radius 0 and are never touched.
