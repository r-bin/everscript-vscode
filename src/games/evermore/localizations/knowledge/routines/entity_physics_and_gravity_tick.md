---
addr: 8fafae
size: 226
end: 8FB08F
kind: code
category: 🧠
name: entity_physics_and_gravity_tick
title: Master per-frame entity physics scheduler, metatile cache, and gravity integration
confidence: confirmed
tags: [physics, entity, actor, gravity, scheduler]
evidence: ["disasm: the whole routine $8F:AFAE-$8F:B08F traced for the bound C (v0.543.0): DB $7E, the party frame calls, step dither $0F36 via $8F:B090, the active list $3DDF by +$5E, +$3C from the tile record ($7F:0000 + +$3A, word at +4), height/speed, attacker memory, +$10/+$12 bits, $8F:CC1E, $90:80D2, then $90:DE5E and the camera actor's step-on search", "g1: reconstructed-c/8F/8FAFAE_entity_physics_and_gravity_tick.c equals the ROM on 34 real states", "trace: executed every frame tick during exploration mode"]
see: [docs/disassembly/maps/elevation-transfer.md, routines/gravity.md, routines/probe_metatile_collision.md]
---
The field's per-frame entity pass. With DB = `$7E` (the caller's restored by the final `PLB`):

1. The party's frame work: `$8F:9210` (equipment sync), `$8F:946B` (charge gauges), `$8F:DDBB` (the respawner,
   misnamed dog_foraging_...), `$8F:DC34` (the Dog's sniff timer, JSR), `$8F:AC83` (empty, JSR), `$90:A650` (minimap blips).
2. The step dither `$0F36` = `$8F:B090[$0F36]`.
3. Every entity of the active list (head `$3DDF`, next `+$5E`, pushed while the entity runs), DP `$4C` = the entity:
   - `+$3C` = the collision word of the tile under it: `$7F:0004 + $7F:[+$3A]`;
   - height `+$1E` += vertical speed `+$20` − 1; at 0 or below both are cleared, else the speed drops by one
     (`$8F:AFF5`, `gravity`: a label in this loop, not a routine);
   - the attacker memory `+$36` with its timer `+$38` counts down and is cleared below 0;
   - unless `+$10` bit 12: `+$12` bit 3 → `$8F:C1F0` (hit reaction), bit 6 → `$8F:C1BB` (landing); `+$10` bit 0 skips the
     tick, bit 13 becomes bit 0 (skip the next one); else the tick `$8F:CC1E` and the animation step `$90:80D2`.
4. `$90:DE5E` (projectiles); then the camera's actor `$0F42`: unless `+$10 & $21`, with `+$3C` bit 14 the step-on search
   `$8F:ACB1` (DP `$4C` = the actor), else `$2429` = `$FFFF`.

C: `reconstructed-c/8F/8FAFAE_entity_physics_and_gravity_tick.c` (bound in the recomp; `SOE_AT_LOOP` at `$AFDF`).
