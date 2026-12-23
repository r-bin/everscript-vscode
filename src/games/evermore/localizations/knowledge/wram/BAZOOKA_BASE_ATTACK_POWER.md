---
addr: $7E:1468
name: BAZOOKA_BASE_ATTACK_POWER
type: u16
tags: ["combat", "weapon"]
confidence: verified
evidence: ["cdl", "disasm"]
---
Combat Subsystem: Unmitigated base attack power for Bazooka weapon cartridge ammunition ($8F:846C, $8F:C038).

The Boy's attack without a weapon plus `$12`: the power of a blow with the Bazooka (`scale_damage_by_stamina`). His attack itself
(`$0A3F`) is the shell's own (200, 350, 800) meanwhile, and a shell takes its power from there (`$90:DD58`).
