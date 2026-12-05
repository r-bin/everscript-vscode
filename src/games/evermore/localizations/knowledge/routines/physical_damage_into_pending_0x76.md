---
addr: 8FC067
size: 6
end: 8FC06C
kind: code
category: 🧠
name: physical_damage_into_pending_0x76
title: Calculate net physical weapon damage
confidence: confirmed
tags: [combat, damage, accumulator, rng, rng.combat]
evidence: ["recomp 2026-12-05: on replay 02 (NMI 23000) +$60,Y = $0A70, so LDA $8E001B,X read WRAM $0A8B; C that read ROM bytes there wrote damage 1 instead of 8 (SecretOfEvermoreRecomp, physical_damage_into_pending_0x76 binding)", "disasm: evaluates attacker base power via $8F:C02B, subtracts target defense/4 (from $8E:001B,X with X = +$60,Y) clamped to at least 1; rolls random offset 0..base_damage via $80:AD62; returns net damage ((random + base) * 3) / 4 in A", "c: G1 passed (tools/c-to-rom/g1.mts): the bound C equals the ROM on 3 entry states sampled from the 2:20 no-input reference and 48 fuzzed ones; snes9x agrees with the interpreter on 3; a mutation is caught"]
see: [docs/disassembly/combat/to-hit-accuracy.md, reconstructed-c/8F/8FC067_physical_damage_into_pending_0x76.c, routines/attack_proc_melee_boy_kill_xp.md]
---
Calculates net physical weapon damage for an attack from attacker entity in DP `$4C` against target entity `Y`.
Fetches attacker base attack power via `$8F:C02B` and the target's defense with `LDA $8E001B,X`, X = the pointer at
`+$60,Y`. That pointer is a stats record in low WRAM (`$0A70` on replay 02), and bank `$8E` below `$2000` is the WRAM
mirror, so the read is the record's `+$1B` word in WRAM, not a ROM table.
Base damage is `max(1, attack - target_defense / 4)`. A random variance offset in range `[0 .. base_damage]` is rolled via `$80:AD62`, returning final net damage `((random_offset + base_damage) * 3) / 4` in register `A`.
Host C model: `reconstructed-c/8F/8FC067_physical_damage_into_pending_0x76.c`.
