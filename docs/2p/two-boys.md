# Two independent boys

**Yes, this is possible.** Memory is not the problem; the scripts and the save are. Do it in steps that each work alone.
Built so far (v0.554.0): the Boy's look in the dog's slot, with the Dog's attack and a shared bag ([two-player-mode.md](two-player-mode.md)).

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

## Own bag: swap it, don't duplicate the code

The game reads the bag at fixed addresses in many places. Instead of changing them all, keep each boy's bag in spare
memory and copy the right one to the fixed place:

- when that boy's ring opens or closes,
- when that boy starts a script (chest, shop, conversation), and back when it ends.

Copying about 500 bytes takes well under one frame. **The weak spot:** a script of boy 1 and a script of boy 2 running at
the same time both expect their own bag. So only one player's script may hold the bag; another player's trigger waits.
Scripts nobody started use the leader's bag.

**Shared on purpose:** money, key items, trade goods, charms and story flags. Scripts test them as "the party has it";
splitting them could block the story.

## Different alchemy per boy, like Mana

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
- **Revival and game over.** Suggestion: game over only when every human player is down.
