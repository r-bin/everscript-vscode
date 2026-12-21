# tools/evermizer-logic — what each entrance reaches, for one Evermizer seed

For a door shuffle that keeps an Evermizer seed beatable we need, per room, which items and exits
each entrance reaches and what the Boy needs on the way: the **room matrices** of
[evermizer-logic.md](../../docs/door-randomizer/evermizer-logic.md). This tool builds them for the
rooms that hold an item, statically, from the map data.

```sh
npm run evermizer:access -- <spoiler log> <evermizer rom> [--vanilla <rom>] [--out <dir>]
```

Writes `out/evermizer-logic/<seed>.md` (the main loop first: rocket parts, the Energy Core, Levitate,
Revealer, weapons; then every room, entrance by entrance) and `<seed>.json` (every check and every
matrix). How to make the log and read the report:
[evermizer-guide.md](../../docs/door-randomizer/evermizer-guide.md). The log and the ROM are the user's; nothing of them enters the repo. The log must belong to
the ROM (seed, version, settings), or the tool stops.

## Where the answers come from

| Question | Source | File |
|---|---|---|
| What a place holds | the spoiler log only | `../../src/games/evermore/door-randomizer/evermizer.ts` |
| Which pickup a gourd row is | the Evermizer ROM's pickups in each room's trigger-table order, found as a run in the log (4 passes, strict to loose) | `gourds.mts` |
| Where a boss is | a table of the v051 boss rows → the enemy our spawn decoder names and its room; 4 rows are picks to check in-game | `checks.mts` |
| Where an alchemist is | the vanilla script that sets the formula's learned bit (`$2258` bit = formula id): a trigger, an enter script, or an NPC's talk script spawned by id | `checks.mts` |
| What reaching it needs | a walk over the room's collision grid per entrance with the engine's passability and planes; grass opens with `cut` (its cut metatile's collision), stones with `levitate` | `flood.mts` |

## Frames (so a rectangle lands on the right tile)

- Collision grid: 16 px tiles, `decodeRoom(...).collisionWords[y][x]`; trailing columns or rows that
  hold one word throughout are padding, not map.
- Trigger rectangles: 16 px tiles counted from the room's trigger origin (`originX`, `originY`):
  subtract it.
- Arrivals (`load_map` x, y) and spawns: 8 px units on the grid; halve them.

## Limits

- Not modelled: Revealer bridges (counted per room), story gates and scripted doors inside a room,
  ledges you can only drop down, quicksand drift. A target the walk cannot reach reads `not on foot`.
- Slopes count as walkable tiles; moves are 4-way.
- Stones as Levitate blockers are inferred from the entity's name (`STONE`, `STONE_ROUND`) and an
  8-neighbour body; prove with the door walk before the solver trusts them.
- Whether every found weapon cuts grass is not checked ("weapon (cuts grass?)" in the report).
- A boss counts for its whole room (the fight starts on entering).

Test: `tests/door-randomizer/evermizer-access-rom.test.mts` (ROM tier; the owner's `0x5b` example).
