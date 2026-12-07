# Pseudo rooms: one map, several places

Some maps stand for more than one place in the game. The World tab shows each place as its own
node, a **pseudo room**, with its own doors and its own colours. Untick **Pseudo rooms** in the
tab's filter bar to see the real maps.

| Real map | Pseudo rooms | What picks the place | Code |
|---|---|---|---|
| `0x22` Dark Forest | `0x2201` part 1, `0x2202` part 2 | the maze cell `temp[1]` (< 140 / ≥ 140) | `script-model/world-graph-forest.ts` |
| `0x74`, `0x7B`, `0x7C`, `0x7D` castle town | `·1` Ebon Keep, `·2` Ivor Tower | `LOAD_EAST_CASTLE` (`$22DD` bit 6): set / clear | `script-model/pseudo-rooms.ts` |
| `0x36` act 1 fire pit | `·1` jungle pit, `·2` swamp pit | `$237D`: 0 / 1 | `script-model/pseudo-rooms.ts` |
| `0x6B` waterfall | `·1` right half (the default), `·2` left half | where you stand: the drop behind the falls moves you right | `script-model/pseudo-rooms.ts` |

A pseudo room's id is `real map << 8 | part` (`0x7C02` = `0x7C`, Ivor Tower side). Its node keeps
the real map in `realMapId`. Edges keep the real map's coordinates and scripts, so door contracts
and the randomizer read them unchanged. The randomizer itself still runs on the real maps
([open-problems.md](open-problems.md) P2, P3).

## Evidence (read from the US ROM's scripts, 2026-12-07)

**Castle.** The four maps are named "Ebon Keep and Ivor Tower". Their enter scripts branch on
`LOAD_EAST_CASTLE` for music, people, object states and the palette set. Their exits test it to pick
a town's door: `0x7C`'s north door leads to the Ebon Keep courtyard `0x5D` or the Ivor Tower hall `0x6E`,
and `0x74`'s stair leads to `0x0D` or `0x75`. The courtyard's door into `0x7C` writes 1. The flag keeps
its value from map to map, so a link inside the castle exists once per side. Each map shows one side in
the colours it loads with and the other with `MAP_PALETTE_INDEX = 7`. The side is not the same on every
map: in `0x7B` the write is the target of `if! (LOAD_EAST_CASTLE)` (`$98:C587`, Ivor Tower). In `0x74`,
`0x7C` and `0x7D` it sits inside that branch (`$98:B0B2`, `$98:CA73`, `$98:E03D`, Ebon Keep). The ROM
test `pseudo-room palettes match the enter scripts` checks this table against the scripts. Drawn, the
Ebon Keep side is dark and Ivor Tower warm on all four maps.

**Fire pit.** `0x36` is one pit map used for both Prehistoria pits. The door from the east jungle `0x5B`
writes `$237D = 0`, the one from the west swamp `0x66` writes 1, and `0x36`'s way out returns to `0x5B`
on 0 and `0x66` on 1. Windwalker landings and the cutscenes that end in the pit do not write 0 or 1.
They are put in the jungle pit, as are the Windwalker departures (tests on 2, 3, 4). Which pit they
really use is not checked.

**Waterfall.** `0x6B` enters with `MAP_PALETTE_INDEX = 7` (`$97:DD76`). Its door from Horace's camp
`0x2F` lands on the left half. The six step-ons behind the falls (`$97:DA0D`…) fade out, write
`MAP_PALETTE_INDEX = 0`, set the camera to x 512..768 px, teleport the party to (664, 0) and drop it
down the right half before `load_map` into the Oglin cave `0x4B`. So the right half is shown with set 0 and the
left with set 7. The right half is the room's default palette set. The pseudo-room exit to `0x4B`
leaves from the right half: an exit in the same script as a pseudo warp leaves from where the warp
lands. The strip at x 480..512 px is the right half's rock and belongs to neither window.

## Not done

- **Object states.** The castle sides also differ in object states (doors, signs, rubble). A
  pseudo room is drawn with the palette set only; the room's simulated variants
  (`simulation/variants.ts`, `objects`) know the states per branch.
- **The reused houses** (the castle's `0x7D` interiors by `HUT_HOUSE_TO_ENTER`, Ivor Tower's `0x6E`–`0x72`)
  stay one node each, as asked.
- **Chessboard `0x19`** also reads `LOAD_EAST_CASTLE` and is not split.
- **Randomizer.** It still shuffles the real maps (P2, P3).
