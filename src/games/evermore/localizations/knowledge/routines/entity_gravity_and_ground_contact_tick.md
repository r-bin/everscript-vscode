---
addr: 8FCC1E
size: 303
end: 8FCD4C
kind: code
category: ⚔️
name: entity_gravity_and_ground_contact_tick
title: Entity tick front: flag latches, the charge meter, then the AI behaviour ($8F:CC1E)
confidence: confirmed
tags: [entity, ai, stamina, tick]
evidence: ["disasm: the whole routine $8F:CC1E-$8F:CD4C traced for the bound C (v0.543.0); called per entity by entity_physics_and_gravity_tick ($8F:B059); no gravity in it (the height/speed step is $8F:AFF5 in the caller)", "g1: reconstructed-c/8F/8FCC1E_entity_gravity_and_ground_contact_tick.c equals the ROM on 31 real and 18 fuzzed states"]
  - "disasm: called by entity_physics_and_gravity_tick ($8F:B059); size 303 bytes ($8F:CC1E..$8F:CD4C); calculates downward vertical velocity integration on entity Y coordinate, checks vertical terrain bounds, applies floor landing damping, and updates ground contact status flags in entity record ($7E:0EB6, $7E:0EB8)"
---
The name is old: this is the front of one entity's tick (Y = the entity), and it has no gravity in it.

1. Latches `+$10` → `$0EB6` (clears bit 11), `+$12` → `$0EB8` (clears bits 0-2); `+$64` = 5, or D (0) with `+$12` bit 12.
2. The charge meter `+$2E` (pieces `$8F:CC40` entity_tick_charge_and_ai and `$8F:CC5D` recharge_entity_stamina): 0 when the
   entity is dead (`+$2A` = 0); else, while its mode `+$16` has neither bit `$10` nor `$08`, it gains the character
   record's `+$2E` up to `$400`; reaching `$400` as the camera's actor `$0F42` sets `$0B47` = `$0F`.
3. The Boy or Dog the player does not control charges past `$400` by its stats' speed (`$0A54` / `$0A9E`) − 3, up to the
   cap `$8F:DDB3[$0B0B / $0B0F]`.
4. Returns when `+$10` bit 6 was set. Else latches `+$14` → `$0EBA` (clears bit 10) and forgets the target `+$80` when
   that entity's mode lost bit 4 (writes D).
5. The AI: `+$6C` bit 15 clear → DP `$4E` = `+$6C`, `$8F:9C15`, then `$90:824B` (walk) or, with `+$14` bit 11, `$90:8279`;
   `+$10 & $21` → `$90:828E`; a party member (Y < `$4E89`) with `+$14 & $F000` → `$8F:D2DA`; else DP `$5D` = the
   animation pointer, A = its first byte, `JMP ($CBE0,x)` with X = the character record's behaviour `+$03`
   (`ai_behaviour_table`). Every branch of 5 is a tail: the callee's `RTL` returns to this routine's caller.

C: `reconstructed-c/8F/8FCC1E_entity_gravity_and_ground_contact_tick.c` (bound in the recomp).
