# Two independent boys

**Yes, this is possible.** Memory is not the problem; the scripts and the save are. Do it in steps that each work alone.
Built so far (v0.554.0): the Boy's look in the dog's slot, with the Dog's attack and a shared bag ([two-player-mode.md](two-player-mode.md)).
v0.584.0 (`SECOND_BOY_WEAPON`, `SECOND_BOY_CASTS`): he holds the Boy's weapon (its animations and colours, mirrored each field frame) and casts the formulas
his player chooses (the caster word `$05A7` around the one formula call); his strikes hit with the Dog's strength. Since v0.601.0 (`weapon_power`) they add the power of the weapon he holds.

## What exists once, and what exists per character

| Data | Where | In vanilla |
|---|---|---|
| HP, level, stats, status effects | `$7E:0A26` boy, `$7E:0A70` dog, 74 bytes each | per character |
| Character on the map | `$7E:4E89` boy, `$7E:4F37` dog, `$AE` bytes each | per character |
| Weapons, armour | `$7E:0ABA`, `$7E:2441`, from `$7E:231D` | once |
| Ingredients, consumables | `$7E:22FF`, `$7E:2315` | once |
| Known formulas | `$7E:2258`–`$7E:225C`, one bit each, 35 used | once |
| Formula experience, levels, cast counts | `$7E:2F52`, `$7E:2F98`, `$7E:2FDE`, 70 bytes each | once |

## Steps

| Step | Player 2 gets | Work |
|---|---|---|
| A | The boy's body and attacks in the dog's slot, own weapon choice, shared bag | Animations, weapon, palette |
| B | Own HP, level, weapon experience and equipment | A second boy record that is swapped for the dog's when player 2 changes character |
| C | Own bag | Bag swap, see below |
| D | Own alchemy | Same swap, bigger block |
| E | Dog **and** second boy at the same time | A third party character, hidden from scripts |

## Split per boy, each a switch (owner's request, 2026-12-19)

The owner asked for each of these on its own toggle: an own weapon in hand (the two boys can and must hold different ones),
the same known formulas but an own alchemy ring (who opened the menu equips it), an own ingredient bag, own consumables.
Each is a part of two-players.asm and a setting of the Party tab (under *Two boys*, below the master switch *Everything separate*), all on with the *Two boys* card since 2026-12-22 (a stored setup keeps its own).
Built in this order: alchemy ring (v0.585.0, `OWN_ALCHEMY_RING`), ingredients and consumables (v0.586.0, `OWN_INGREDIENTS`,
`OWN_CONSUMABLES`: one swap for all three, [two-player-mode.md](two-player-mode.md)), weapon next.

| Toggle | The words that become per boy | Swapped in when | What else it needs |
|---|---|---|---|
| Own weapon | `WEAPON` (`$0ABA`, 2·weapon in hand) | His player's weapon ring opens; while his own attack runs | The look is the weapon's own entry (`weapon_entries`, `$C4:3874`) written into the Dog's stats record instead of the mirror. The damage is the hard part: his strike is the Dog's (stats `$0A70`, `DOG_ATTACK_LEVEL`), so a weapon's power needs the Boy's damage path for the Dog's record; find where the Dog's strike reads its power first. Owned weapons (`WEAPONS_OWNED`) and their levels (`WEAPON_LEVELS`) stay shared unless asked |
| Own alchemy ring | `ALCHEMY_RING` (`$0AD2`, a byte a slot) | A ring his player steers opens (the hook at `$8E:A091` knows who); back when it closes | Known formulas (`ALCHEMY_KNOWN`) and their levels (`FORMULA_LEVELS`, `FORMULA_PROGRESS`) stay shared, as asked. The cast already reads the caster per boy (`SECOND_BOY`) |
| Own ingredients | `INGREDIENTS` (`$22FF`, 22 bytes) | His ring opens (the cost is paid inside the ring, while the game is paused); each turn of a script his player started (`SLOT_CTX`): loot, shops (a shop is a ring run inside its script's turn, entered past `ring_open`) | Built: swapped per script turn, so two boys' scripts running at once each see their own bag, no waiting. The save menu (opcode `$8C`) gets the first boy's |
| Own consumables | `CONSUMABLES` (`$2315`, 8 bytes) | As ingredients | Built. `CALL_BEADS_CAPACITY` stays shared (not asked) |

Each copy is a few dozen bytes (WRAM from [unused-wram.md](../unused-wram.md)); a swap is a block move, far under a frame. Saving: the
second boy's copies go into the extra SRAM block of [Saving](#saving) (built v0.603.0); a save without a block of his gives him an
empty ring and an empty bag, as a new game (nothing is duplicated).

**The owner's rules (2026-12-21).** The only weapon both boys can hold is the bone; every other weapon is in one hand at a time, so the
weapons ring shows two faces most of the time. A formula on one boy's alchemy ring cannot go on the other's; whoever's player steers the
alchemist's selection menu picks for his own boy.

**The owner's answers (2026-12-19).** The second boy must pick another weapon than the first holds (the game has one of each). His
strikes hit with the weapon's power, through the Boy's damage path, and he has his own weapon levels (a second copy of
`WEAPON_LEVELS`). A script that spends or gives ingredients or consumables uses the bag of whoever started it (`SLOT_CTX`); a script
nobody started uses the first boy's.

## Toward two boys as if the game had always had them (owner, 2026-12-19)

The owner asked for options that make the two boys' games completely separate. Each is its own switch under *Two boys*, on with the card.
What is left, in order (each needs the one before it only where said):

| Toggle | What becomes per boy | Status |
|---|---|---|
| Alchemy ring, ingredients, consumables | `$0AD2`, `$22FF`, `$2315` | Built (v0.585.0, v0.586.0); v0.599.0: a formula sits on one boy's ring only, his first ring is empty |
| Weapon in hand | `WEAPON` `$0ABA` → `Second.weapon`; each weapon in one hand, the bone in both | Built (v0.599.0, `OWN_WEAPON`, [two-player-mode.md](two-player-mode.md)): look, ring, faces; v0.601.0 his strikes' power; v0.603.0 saved; the AI's reach follows it; the Bazooka with his own shell |
| Weapon levels | `WEAPON_LEVELS` (a second copy) | Built (`OWN_LEVELS`): by his own kills, his charge by his own level |
| Armour worn: body, helmet, arm guard | Each piece worn by one boy, like the weapon: own ring choice, own defence | Built (`OWN_ARMOUR`). Worn: `WORN_COLLAR`..`WORN_GLOVE` (`$0ABE`-`$0AC4`, evermore-ram.asm) |
| Formula levels | `FORMULA_PROGRESS`, `FORMULA_LEVELS`, ingredients used (`$2F52`, 162 bytes) | Built (`OWN_FORMULA_LEVELS`). The known formulas (`ALCHEMY_KNOWN` `$2258`) stay one shared book ([Different alchemy per boy](#different-alchemy-per-boy-like-mana)) |
| Money | `$0AC6` (12 bytes) | Built (`OWN_MONEY`); a kill's money to the killer or in full to both (`KILLER_PAID`) |
| Saving the second boy | All of the above in a block per slot in the spare SRAM (`$30:7800`) | Built (v0.603.0, any Own toggle; [two-player-mode.md](two-player-mode.md), *Saving the second boy*). Played: `party/own-save` |

HP, level, experience and stats are already his own: he lives in the Dog's records (`$0A70`, `$4F37`).

## Own bag: swap it, don't duplicate the code

The game reads the bag at fixed addresses in many places. Instead of changing them all, keep each boy's bag in spare
memory and copy the right one to the fixed place:

- when that boy's ring opens or closes,
- when that boy starts a script (chest, shop, conversation), and back when it ends.

Copying about 500 bytes takes well under one frame. **The weak spot:** a script of boy 1 and a script of boy 2 running at
the same time both expect their own bag. So only one player's script may hold the bag; another player's trigger waits.
Scripts nobody started use the leader's bag.

**Shared on purpose** (money is per boy since the owner's decision of 2026-12-22, [plan.md](plan.md) §1)**:** key items, trade goods, charms and story flags. Scripts test them as "the party has it";
splitting them could block the story.

## Different alchemy per boy, like Mana

**Decided 2026-12-22: not built.** One shared book of known formulas; own ring, own levels, a formula on one ring at a time ([plan.md](plan.md) §1).

Learning a formula is one line in a script: it sets that formula's bit. The ring shows the formulas whose bits are set.
With swapped alchemy data (5 + 210 bytes per boy) whoever talks to the alchemist learns the formula. Two ways to play it:

| Rule | Effect |
|---|---|
| **Each boy learns on their own** (recommended) | Both can visit the same alchemist. Levels and choices differ, nobody can miss anything |
| Formulas are split between the boys | Closer to Mana's two casters, but formulas the story needs must stay shared |

Check first: some scripts test whether a formula is already known and then stop offering it. With separate books the
second boy must get the offer too, so these tests have to look at the asking boy's book. List those scripts before
building this.

## Saving

A save slot is `$331` bytes, four of them use `$CC6` of the 8 KB. About 4.9 KB behind them are unused by vanilla, enough for
four extra blocks of 0.5–1 KB.

- Give the extra block its own version number and checksum. If it is missing or damaged, player 2 starts with defaults.
- Never change the vanilla slot, so saves stay usable in both directions.
- Casual Run and the second hero patch also use this area; a ROM with both would clash.

## What stays hard

- **Scripts that mean one specific boy.** "The boy falls asleep" must not hit whichever boy is the leader.
- **Screens.** Shops, level-up and equipment need a clear sign of whose screen it is.
- **Revival and game over.** Decided 2026-12-22 (owner): a setting. Default: either boy's death is a game over; or the second gets up without HP, as the Dog.
