# Casting and targeting

## Can several boys cast at the same time?

**Yes, with one limit: choosing is one at a time, the effects overlap.**

| Phase | Several at once? | Why |
|---|---|---|
| Ring open, choosing spell and target | No | There is one ring (`$7E:05A7` holds its owner) and the world stands still |
| Effect running | Yes | 8 effect slots (`$7E:3364`) and 8 projectile slots (`$7E:3564`); each remembers its caster |

Two players who ask for a ring together are already handled: each character has its own request bit in `$7E:05A9`, and
the field loop (`$8E:E508`) serves them one after the other. With all slots full the cast fails cleanly (`$8E:86D8`).

A ring that doesn't pause the game would need new input, drawing and targeting code. Not for the first versions; a
shortcut for "cast the last spell again" gives most of the benefit.

## What collides

These exist once, so a second cast can disturb the first: the target being picked (`$7E:05AF`, `$7E:15D4`), the palette a
spell borrows, the screen tint and the weather. Wrong colours are likely, wrong targets only if a ring opens before the
last cast has read its target. Hold back the next ring until that has happened.

## How does targeting work?

1. The game builds a list of up to 8 targets from the characters in the room.
2. It keeps those on screen (8 pixels of margin) that the spell allows: enemies, party, or one of them.
3. The caster moves the cursor through that list (`$8C:88CC`) or picks "all".

What that means with more players:

- **Every player targets with their own pad.** The ring's owner decides which pad counts.
- **Off-screen players can't be healed.** The limited group camera helps; otherwise include party members always.
- **"All" takes the first 8.** With four players and many enemies some are left out. Party members should come first for
  healing spells.
- **A third or fourth player needs a valid stats record.** The filter (`$8C:8658`) reads it, and knows only two party
  marks, boy and dog. Without both, either the player can't be targeted or the game reads nonsense. Casual Run had a
  freeze here and excluded its third player from targeting.

## Whose spell is it?

Damage, experience and ingredients must come from the caster. The effect remembers the character. With
[separate alchemy](two-boys.md#different-alchemy-per-boy-like-mana) the bag and levels in place when the ring closes can be
someone else's when the spell lands. So read the spell level and pay the ingredients at the moment of casting, and credit
the experience to the caster's book.
