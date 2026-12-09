---
addr: 90DE5E
size: 29
end: 90DE7A
kind: code
category: 🧠
name: projectile_pool_update
title: Run every live projectile's per-frame handler (8 records of $2C bytes from $6387)
confidence: confirmed
tags: [combat, entity, graphics]
evidence: ["disasm $90:DE5E-$DE7A: LDA #$6387; TAY; LDX $10,y; BEQ next; STX $4C; LDX $26,y; PHY; JSR ($D967,x); PLA; ADC #$2C; CMP #$64E7; BCC", "reconstructed-c/90/90DE5E_projectile_pool_update.c: G1 34/34 real, 544/544 fuzzed, walk-check on every state (2026-12-08)", "caller: entity_physics_and_gravity_tick ($8F:AFAE) after its entity loop, DB $7E"]
see: [routines/PROJECTILE_MOVEMENT_ROUTINES.md, routines/entity_physics_and_gravity_tick.md, routines/projectile_orbit_tick.md]
---
The field's projectile pass, once a frame from the entity pass (`$8F:AFAE`, DB `$7E`). The pool holds 8 records of
`$2C` bytes from `$6387` up to `$64E7`, read DB-relative. A record is live when its `+$10` (the owner) is not 0. For a
live one: DP `$4C` = the owner, then the handler from the word table `$90:D967` at index `+$26` runs (JSR, A = Y = the
record). Empty records are skipped.

Leaves A = `$64E7` with C set and N Z from the last CMP. X and Y are as the last record's handler (or the empty
record's load) left them. C: `reconstructed-c/90/90DE5E_projectile_pool_update.c`. The loop head `$DE61` lies inside
the 4-byte trampoline G1 writes at the entry: allowed, the C runs the whole loop (tools/c-to-rom/build.mts).
