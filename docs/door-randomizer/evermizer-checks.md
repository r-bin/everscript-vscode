# Evermizer checks and room matrices: what we measured (2026-12-21, v0.605.0)

Back to [evermizer-logic.md](evermizer-logic.md) (the concept, milestones E2/E3). How to use it: [evermizer-guide.md](evermizer-guide.md). Tool:
[tools/evermizer-logic](../../tools/evermizer-logic/README.md). Measured on the owner's v051 seed
(settings `n`); the full report of a seed stays in `out/` (the guide quotes a few rows as an
example).

## 1. Why

The door solver needs, per room, which check each entrance reaches and what the Boy needs on the
way (§4.1 of the concept). The log names places, not rooms; these rules turn every row into a room
and a spot, and the flood fill turns the room into a matrix.

## 2. A log row → a room (all 339 rows of the v051 log placed)

| Section | Rule | Evidence | Confidence |
|---|---|---|---|
| Gourds (286) | The log lists the pickups in each room's trigger-table order, as one unbroken run per room. Find each room's run in the log: exact items and amounts, then the same items reordered, then a room that covers the start or end of a still-open gap (longest first, exact count, then nearest by door hops) | all 286 rows land; place names repeat (e.g. several "Village" rows), so the order is what tells them apart | measured; 2 rows are picks (below) |
| Alchemists (34) | Learning a formula sets bit *id* of `$2258`–`$225C` (id = the log's formula id; 20, Laser, is never given). The vanilla script that sets that bit is the alchemist: reached by a trigger, an enter script, or an NPC whose talk script an opcode `0x3d`/`0x3f` (spawn) or `0x51`/`0x52` (attach) names. Prefer the spawn, then trigger, enter, attach | every id 0..34 except 20 has exactly one constant bit-set script | measured |
| Bosses (19) | A table: the log's boss row → the enemy our spawn decoder names → its room (`BOSSES_V051` in `checks.mts`). The check counts for the whole room (the fight starts on entering) | 15 rows by a unique spawn | 4 picks |

Picks to check in-game: gourd rows 9 (a Village Call bead, → `0x25`) and 178 (a Halls bridge Call
bead, → `0x28`); boss rows 3 (Cave Raptors → `0x35`), 12 (Tiny → `0x57`), 14 (Sons of Sth. → `0x06`),
17 (Mad Monk → `0x2b`, a guess).

## 3. The frames (traps)

- Trigger rectangles count 16 px tiles from the room's trigger origin; subtract `originX`/`originY`
  before comparing with the grid.
- `load_map` arrivals and spawns are 8 px units; halve them.
- The decoded collision grid carries padding: trailing columns or rows whose word is the same
  throughout (`0x1010` and others, not zero). Cut them off, or the walk leaks.

## 4. The walk (room matrix)

From each arrival tile, 4-way moves over `(x, y, plane)` with the engine port
`passability(word, plane, 'boy')` (`maps/collision.ts`): a tile that holds the plane keeps it,
another sets it. Tokens open blocked tiles:

- `cut`: cuttable grass is **solid** in the collision grid. Cutting swaps the metatile; the opened
  tile's word is the swapped metatile's collision
  ([cuttable_grass_mechanics.md](../map-format/cuttable_grass_mechanics.md) §3.3).
- `levitate`: `STONE` / `STONE_ROUND` spawns block their tile and its 8 neighbours (inferred).

A target is hit when the walk touches its rectangle grown by one tile, or comes within 2 tiles of
its spot. Needs are the minimal token sets over {none, cut, levitate, both}.

Checked: `0x5b` (east jungle) west → north and back need `cut` (the owner's example);
`0x41` from `0x3c` to `0x27` needs Levitate (ROM-tier test).

Not modelled: Revealer bridges (`REVEALER_TARGET_ENTITY` in `0x05`, `0x06`, `0x24`, `0x29`, `0x2d`),
story gates inside a room, one-way ledges, quicksand. That every weapon cuts grass is assumed.

## 5. Next

- Check the six picks in-game; prove the Levitate stones with the door walk.
- Model Revealer and in-room story gates (scripts) as tokens; then the solver (E5).
