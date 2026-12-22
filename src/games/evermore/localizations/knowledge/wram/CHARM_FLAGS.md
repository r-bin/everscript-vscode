---
addr: 7E2261
end: 7E2264
kind: struct
name: CHARM_FLAGS
title: Passive charm, relic, and persistent status bitfields ($7E:2261..$7E:2264)
lifetime: save
confidence: confirmed
tags: [inventory, combat, stats]
evidence: ["disasm: func_CF9210 checks equipment requests and sets bits in $7E:2261..$7E:2263 via bitmask tables", "disasm: $8F:8464 checks Silver Sheath ($2261), $8F:B7D7 checks Insect Incense ($2261 bit 7), $8C:9447 checks Wizard's Coin ($2263 bit 2), $91:9DC0 checks Moxa Stick ($2262 bit 3)", "disasm: $8F:857D checks Chocobo Egg ($2261 bit 6) and Armor Polish ($2262 bit 7) to swap growth curves"]
see: [routines/equipment_weapon_equip_and_buff_sync.md, routines/sub_8F8458.md, routines/attack_proc_status_strike.md, knowledge/wram/WEAPONS_OWNED_FLAGS_0.md]
---
Persistent SRAM save bitfields (`$7E:2261`..`$7E:2264`) tracking owned charms, relics, and persistent status buff state:

- `$7E:2261`:
  - Bit 0: the Dog is out (a scene left it out)
  - Bit 1: the Boy is out
  - Bit 2: Sun Stone (heat / magma immunity)
  - Bit 5: Atlas buff active / Silver Sheath (+25% sword attack damage, checked by `$8F:8464`)
  - Bit 6: Defender armor boost / Chocobo Egg (+HP table swap, checked by `$8F:857D`)
  - Bit 7: Insect Incense (blocks insect strikes, checked by `$8F:B7D7` and `$8F:B7F3`)
- `$7E:2262`:
  - Bit 3: Moxa Stick (+25% healing spell output, checked by `$91:9DC0`)
  - Bit 7: Armor Polish (+defense calculation boost, checked by `$8F:8398`)
- `$7E:2263`:
  - Bit 2: Wizard's Coin (+5% magic defense, checked by `$8C:9447`)

## Bits 0 and 1: party split

Settled 2026-12-22: played on vanilla through the game's own scripts (`tests/debugger/party/stability-one-character.test.mts`): bit 1
is set through the Dog's part of act 2, bit 0 from the shore to the end of the colosseum fight. Every writer: `docs/2p/one-character-scenes.md`.
Previously believed: Barrier flags.

The script names call `$2261` bit 0 *Dog unavailable* and bit 1 *Boy unavailable*, and the door walk
agrees with them: the Dog-maze exits (room `0x73` back to the kitchens `0x71`/`0x72`) leave `$2261 = 0x02`,
the Boy staying behind, and the kitchen holes into the maze test *Boy unavailable*
(`docs/door-randomizer/door-walk.md`, class `split=2`). The barrier reading above is not confirmed against
that; check which code reads bits 0–1 before relying on either. The door randomizer's chaos fix clears bit 1
before `player_control(boy)` for entrances that fail only after Dog departures (`docs/door-randomizer/door-fixes.md`).

## Disputed: `$2261` bit 1

The list above calls it "Barrier active on Boy". The door scripts read it as **the Boy away (the Dog
alone)**: the `0x72` hole gate `$98:8C46` allows the Dog in only when it is set and then does not
unfreeze the inactive character (`routines/ivor_dog_maze_hole_gate_72.md`); door fixes clear it to bring
the Boy back (`script-model/door-fixes.ts` `BOY_UNAVAILABLE`, measured on the Dog-maze exits). The door
walk set it to fire the `0x72` holes #523–#531 (2026-12-07). Which reading the Barrier code agrees with
is unchecked.

Two more readers back the party-split reading: the compiler's RAM enum (`everscript` `02_ram.evs`:
`DOG_UNAVAILABLE = <0x2261, 0x01>`, `BOY_UNAVAILABLE = <0x2261, 0x02>`), and the field HUD, which drops the Dog's
box on bit 0 and the Boy's on bit 1 (`docs/disassembly/ui/field-hud.md`). The two-player mode keeps the camera off a
character with its bit set (`PARTY_UNAVAILABLE` in `play-start/asar/evermore-ram.asm`, v0.582.0).
