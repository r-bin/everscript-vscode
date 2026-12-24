---
addr: $7E:2349
name: AMMO_SELECTED_TYPE
type: u8
tags: [ammo]
confidence: verified
evidence: ["cdl", "disasm"]
---
Currently selected Bazooka ammunition type index: 0 Thunder Ball, 2 Particle Bomb, 4 Cryo-Blast. Added to `$1A` it is the shell's place in `weapon_entries`
(`$C4:3874`). Written only by the ammunition ring (`$8E:9215`); read by it, by `boy_load_weapon`, by the Boy's attack and
where a shot takes a shell (`$90:831E`). Only an attack with the animation `$41CA` takes one, which is Thunder Ball's: the other
two shells are never used up.
