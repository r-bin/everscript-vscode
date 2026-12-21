# Progress

**Status 2026-12-11: two players are built** into the Party tab's ROM, Boy and Dog or two boys, with a shared bag:
[two-player-mode.md](two-player-mode.md). Open: a playthrough, own data for the second boy, players 3 and 4.

## Proven

| Finding | How |
|---|---|
| FuSoYa's 1.02 overwrites a running script when a 17th starts, then the CPU stops | MesenCE, patched against vanilla, 4–5 script counts each |
| Casual Run 2.5 carries the same code | Read in its patched ROM |
| Vanilla stays at 6 scripts or fewer in the recordings checked | Counted per frame until each recording lost sync |
| Random two-pad input does not stop the game in Brian's room or the swamp boss fight | 180,000 frames, our snes9x core with breakpoints |
| The second camera target does not frame both characters | Measured at six distances |
| Our snes9x core runs past `STP` | Same test on both emulators |
| `$7E:ADFE`–`$7E:FFFD` (20.5 KB) is free in all tested play | [Guard pattern](free-memory-test.md): replay 01 in MesenCE, 40 points of a 7-hour playthrough |

## Read from the code or scripts, not tested in play

Ring requests queue by themselves; effects overlap; looting is decided by scripts; the sizes in
[two-boys.md](two-boys.md) and [ram-and-sa1.md](ram-and-sa1.md).

## Open

- [ ] Cause of the reported freeze at the swamp boss
- [ ] Guard pattern through a whole playthrough in one go ([free-memory-test.md](free-memory-test.md); started, too slow that day)
- [ ] Which scripts check whether a formula is already known?
- [ ] How many rooms use all five enemy palettes in play? (By their enter scripts, 7 of 128 list more than four. Palette 3 belongs to
  effects and the target cursor: [palettes.md](../entities/palettes.md).)
- [ ] Frame time of a full room with 3–4 players
- [ ] Highest number of scripts over a whole playthrough (no long recording stayed in sync)
- [ ] The *Creature Dog* preset in Act 3 (Ivor Tower, room `$62`): from the start spot (672, 536) the creature slides
  south to (672, 581) with no input, under the AI as well (the game's own Dog stays put). Since v0.578.0 player 2 plays
  the Dog from the first frame, so it reaches the exit's box played and the party is taken to `$4E`. The body's idle
  or walk animation is the suspect (found 2026-12-17, our snes9x core).

### Two boys: found in play (owner, 2026-12-21, v0.599.0)

With the second boy in the Dog's place, the menus still treat him as the Dog. Each needs a fix and a check in play:

- [ ] **Stats.** On the second player's stats page (R, *Other player*), the name is empty ("'s Stats"), and the page shows the
  Dog's figures and *Attack Skill* line instead of a boy's page.
- [ ] **Action.** The bottom row of the Action screen (*Search … Fight*, levels 0–3) still draws the Dog. It should show
  the second boy, with a boy's labels.
- [ ] **HUD portrait.** The second player's HP box in the field HUD shows the Dog's face next to his HP. It should show a
  boy's portrait.
- [ ] **Alchemy.** The *Alchemy Formulas* screen is broken with two boys. The exact symptom is not written down yet.
  Pin it first: which list, whose formulas, which ingredient icons, Own toggles on or off.
- [ ] **Armour per boy.** Body armour, helmet and arm guard need the same split as the weapon: each piece worn by one boy,
  each boy with his own ring choice and look. It becomes a row in the two-boys table
  ([two-boys.md](two-boys.md), "Toward two boys").

### Two boys: the second boy's weapon (owner, 2026-12-21, v0.600.0, *Own weapon* on)

His weapon (`Second.weapon`, [two-player-mode.md](two-player-mode.md), *Each boy's own weapon*) so far is only a look:

- [x] **Strength.** v0.601.0: his strikes add his weapon's power to the Dog's attack, as the Boy's attack holds his weapon's
  (`weapon_power`, [two-player-mode.md](two-player-mode.md), *The second boy*). His charge levels stay the Dog's (`DOG_ATTACK_LEVEL`)
  until he has his own weapon levels.
- [ ] **Reach.** His reach stays the Dog form's. The weapon record's range is not copied into the Dog's record.
- [ ] **Bazooka.** He can't use it: `ring_pick` refuses it for him because its shots are the Boy's code.
- [ ] **Saving.** His weapon isn't saved. After a load he holds the bone (`Second` is not in SRAM; see
  [two-boys.md](two-boys.md), *Saving*).
- [ ] **Picking the other boy's weapon.** Right now it does nothing: the ring stays open. It should do what picking your own
  weapon does: close the ring with nothing changed (owner, 2026-12-21).

## Next steps

1. [ ] **Script allocator with a limit.** With 20 running, refuse or queue. Test: the overflow table in
   [why-soe102-crashes.md](why-soe102-crashes.md) with N = 16, 19, 20 in MesenCE. Useful for every hack, not only this one.
2. [ ] **Nobody joined = vanilla.** It plays the same; a vanilla recording on the two-player ROM has not been tried.
3. [x] **Boy + dog**: join, leave, Select, dialog owner, one trigger at a time (v0.554.0); doors and step-on areas for both, the partner's menu handed over, the Dog handed to the AI while walking (v0.557.0). Entering a room is the game's own placement.
4. [ ] **Trouble spots** as short tests: the inns and pyramid entrance, colosseum, pyramid switches, desert spin, skeleton
   boat, space-station question, swamp boss.
5. [ ] **Second boy in the dog's place**, steps B–D of [two-boys.md](two-boys.md). The look is built, with the Dog's attack; since v0.584.0 he holds the Boy's weapon and casts what his player chooses. The split per boy (weapon, alchemy ring, ingredients, consumables, each a toggle) is designed there; v0.585.0 built the own alchemy ring, v0.586.0 the own ingredients and consumables; left: weapon, weapon levels, formulas, saving (two-boys.md, "Toward two boys").
6. [ ] **Players 3 and 4.**

## Decisions for the owner

| Question | Recommendation |
|---|---|
| Tap Start swaps boy/dog, hold Start leaves? | Decided 2026-12-17 (v0.578.0): no. Player 1 plays the Boy and player 2 the Dog from the start; Select toggles the own character and the AI, nobody switches, Start does nothing |
| Who loots by default? | Every boy, not the dog (built so; a rule in the tab) |
| Alchemy with two boys? | Each learns on their own |
| What stays shared? | Money, key items, trade goods, charms |
| Enemy HP with two players? | ×1 by default, ×1.5 and ×2 as options |

## How to test without the intro

Patch a local ROM so the first intro script loads Brian's room (`$15`) and give that room an enter script that unfreezes
both characters and fades in. Both are controllable at about frame 420, with vanilla and the patched ROM alike.
Steps: [debugging-a-rom.md](../reverse-engineering/debugging-a-rom.md) §2. For the swamp boss, load room `$01` and hold Up.

- One fresh emulator process per case; reloading states in one process broke the Select detection.
- Crashes: MesenCE, or our core with breakpoints on the stop instructions.
