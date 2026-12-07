# Reused maps: one map id, several places

Evermore has 127 maps but more places than that. Many maps are entered at several points and stand
for something different each time: two towns, a row of houses, both fire pits of an act. The map
data (tiles, collision, objects) is shared. What makes the place is the **enter script**: it reads a
few cells, then picks the people, music, object states and palette set, and its exits pick the doors.

Read from the US ROM's scripts, 2026-12-07 (`script-model` world graph, the enter scripts' listings
at `soe://rom/assets/scripts/rooms/<room>/`). Nothing here was checked in the running game except
where it says so.

## 1. Four ways one map becomes more than one thing

| Kind | What the map is | What tells them apart | Several places? |
|---|---|---|---|
| **Place selector** | different places that share a map | a cell the door writes before `load_map`, or a flag that keeps its value from room to room | yes (§2) |
| **Position** | different places inside one big map | where the party stands; scripts move the camera bounds and the palette set when you cross | yes (§3) |
| **Arrival** | one place, entered in different ways | a cell the door writes (`DOORWAY_ARRIVAL`, `CASTLE_DOORWAY_ARRIVAL`, `OMNITOPIA_DUCT_EXIT_ARRIVAL`): which door animation plays, where the party stands | no (§4) |
| **Story state** | one place at different times | saved story flags: other people, enemies, objects or palette set later in the game | no (§5) |

A palette set is `MAP_PALETTE_INDEX` (`$7E2437`): a map lists up to 14 palettes, the set picks the 7
that are loaded (0 = the first seven, 7 = the second). Writing it in an enter script is the usual way
to make one map look like another place (knowledge `ram/7e2437`).

## 2. Place selectors

| Map | Places | Selector (written by the door, or carried) | Palette set |
|---|---|---|---|
| `0x74`, `0x7B`, `0x7C`, `0x7D` castle town | Ebon Keep, Ivor Tower | `LOAD_EAST_CASTLE` (`$22DD` bit 6), carried: set → Ebon Keep, clear → Ivor Tower | 7 on one side, per map (below) |
| `0x36` act 1 fire pit | the pit off the east jungle `0x5B`, the pit off the west swamp `0x66` | `$237D` (`WINDWALKER_LOCATION_HELPER`): 0 / 1 | same |
| `0x35` caves | six cave sections, entered from the Quicksand Field `0x59`, Crustacia's west shore `0x07`, Bugmuck `0x67` and the volcano path `0x69` (three) | `CAVE_ENTRANCE_ID` 1–6 with `CAVE_EXIT_SECTOR_ID` | same |
| `0x3E` volcano pipe side rooms | the rooms at the end of each pipe of `0x3D` | `PIPE_DESTINATION_ID` 0–10 (`$24C3`, knowledge `TRANSITION_STAGING_C3`) | same |
| `0x51` Fire Eyes' village huts | eight huts and Blimp's hut | `HUT_HOUSE_TO_ENTER` 1–8, `BLIMP_S_HUT` | same |
| `0x7D` castle houses | the houses of `0x7B` (1–4) and `0x7C` (5–8, Blimp's hut) | `HUT_HOUSE_TO_ENTER`, plus the castle flag above | 7 on the Ebon Keep side |
| `0x63` Ivor Tower trailers | the trailers of `0x62` | `HUT_HOUSE_TO_ENTER` 0 / 2 | same |
| `0x48` Metroplex tunnels | tunnel sections | `$24FD` | same |
| `0x22` Dark Forest | a 10-wide maze of 4×4-tile cells, two parts | the cell `temp[1]`, set by the room's own step-ons ([dark-forest.md](dark-forest.md)) | same |

Ivor Tower's interiors (`0x6E`–`0x72`, `0x77`, `0x78`) also read `HUT_HOUSE_TO_ENTER`, with larger values
(48, 96, 100, 141, 142, 160, 176). Those pick a landing and a scene inside one place more than a place.
Which of them are separate places is not worked out.

**The castle town** needs a closer look, because two flags meet in it:

- `LOAD_EAST_CASTLE` picks the town. The Ebon Keep courtyard `0x5D` writes 1 on its door into `0x7C`.
  The flag keeps its value from map to map, so a walk through the four maps stays in one town. The exits
  test it to pick that town's door: `0x7C`'s north door leads to `0x5D` or the Ivor Tower hall `0x6E`,
  `0x74`'s stair to `0x0D` or `0x75`, and `0x74`'s sewer outlets to `0x12` or `0x79`.
- The palette set follows the town, but which town gets set 7 differs per map: `0x7B` writes 7 when the
  flag is clear (Ivor Tower, `$98:C587`). `0x74`, `0x7C` and `0x7D` write it when set (Ebon Keep,
  `$98:B0B2`, `$98:CA73`, `$98:E03D`). Drawn, Ebon Keep comes out dark and Ivor Tower warm on all four maps.
- People and music follow `LOAD_EAST_CASTLE == WINDWALKER_UNLOCKED` (`0x7B`: `$98:C435`, `$98:C44F`):
  the townspeople stand in Ivor Tower before the Windwalker and in Ebon Keep after it, and the room is
  peaceful (`PACIFIED`) in the same cases. The palette set does not change with the Windwalker.

**The fire pit.** `0x36`'s way out returns to `0x5B` on 0 and `0x66` on 1. Windwalker landings write
2, 3 or 4 (the pit flown from) and the scenes that end in the pit write nothing. Which pit they show
is not worked out.

## 3. Position

**Waterfall `0x6B`** (48×34 tiles). The enter script writes palette set 7. The door from Horace's camp
`0x2F` lands on the left half. The six step-ons behind the falls (`$97:DA0D`…) fade out, write set 0,
set the camera bounds to x 512..768 px, teleport the party to (664, 0) and drop it down the right half,
then `load_map` into the Oglin cave `0x4B`. The left half is shown in set 7, the right half in set 0. The
strip at x 480..512 px is the right half's rock: the camera never shows it from the left.

**Dark Forest `0x22`** is both: five template areas the camera jumps between, and a maze selector (§2).

## 4. Arrival selectors

These pick the entrance, not the place: `DOORWAY_ARRIVAL` (door opening and closing behind the party:
Nobilia `0x08`/`0x0A`, Fire Eyes' village `0x25`, Collosia `0x29`, Ivor Tower `0x62`, the castle town),
`CASTLE_DOORWAY_ARRIVAL` (`0x11`, `0x69`, `0x7D`), `OMNITOPIA_DUCT_EXIT_ARRIVAL` (Omnitopia `0x00`, `0x42`–`0x45`,
`0x54`, `0x7E`), the Windwalker landing flag in the four fire pits (`0x04`, `0x36`, `0x39`, `0x3A`), and the
Pyramid's `$2357`/`$2358` (`0x06`, `0x55`, `0x56`). A randomized door has to write them or reset them
([../door-randomizer/door-fixes.md](../door-randomizer/door-fixes.md)).

## 5. Story state, including palette sets

A map's enter script branches on saved flags to show the same place later in the story: other
enemies ([enemy_spawns.md](enemy_spawns.md), [room-simulation.md](room-simulation.md)), other object
states, and other colours:

| Maps | Palette set | When |
|---|---|---|
| Ebon Keep `0x0D`, `0x0E`, `0x0F`, `0x11`, `0x14` | 7 | `WINDWALKER_UNLOCKED` (`$22DC` bit 3) |
| Ebon Keep `0x5E`, `0x60` | 4 | `WINDWALKER_UNLOCKED` |
| Thraxx's chamber `0x18` | 7 | `WINDWALKER_UNLOCKED` and not `$22E8` bit 6 |
| Ivor Tower `0x6E` | 7 | `$22EE` bit 7, or `$22E5` bit 6 |
| Ivor Tower `0x6F`, `0x71`, `0x72` | 7 | written by the enter script (condition not worked out) |

Two maps switch sets while you are in them: the greenhouse `0x44` (0 ↔ 6) and the storage room `0x47`
(7 ↔ 0) flip `$22E6` bit 6 and change the set 15 frames later: lights on and off.

## 6. Where this is used

- **World tab:** the place selectors and positions above are drawn as pseudo rooms, one node per place:
  the Dark Forest, the castle town, the act 1 fire pit and the waterfall
  ([../door-randomizer/pseudo-rooms.md](../door-randomizer/pseudo-rooms.md); the table:
  `src/games/evermore/script-model/pseudo-rooms.ts`). The sub-room hubs (`0x35`, `0x3E`, `0x48`, `0x51`,
  `0x63`) and the houses are not split yet.
- **Door randomizer:** a door into a reused map must leave the selector as the vanilla door would, or
  the player arrives in the wrong place ([../door-randomizer/open-problems.md](../door-randomizer/open-problems.md) P2).
- **Simulation:** which branch an enter script takes is the room's variant (`simulation/variants.ts`:
  people, object states and palette set per branch).
