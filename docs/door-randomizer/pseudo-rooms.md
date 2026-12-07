# Pseudo rooms in the World tab

Some maps stand for more than one place ([../scripts/reused-maps.md](../scripts/reused-maps.md): what
picks the place, the palette sets, the evidence). The World tab shows each place as its own node, a
**pseudo room**, with its own doors and colours. Untick **Pseudo rooms** in the tab's filter bar to see
the real maps.

| Real map | Pseudo rooms | Split by | Code |
|---|---|---|---|
| `0x22` Dark Forest | `0x2201` part 1, `0x2202` part 2 | maze cell `temp[1]` (< 140 / ≥ 140) | `script-model/world-graph-forest.ts` |
| `0x74`, `0x7B`, `0x7C`, `0x7D` castle town | `·1` Ebon Keep, `·2` Ivor Tower | `LOAD_EAST_CASTLE` | `script-model/pseudo-rooms.ts` |
| `0x36` act 1 fire pit | `·1` jungle pit, `·2` swamp pit | `$237D` 0 / 1 | `script-model/pseudo-rooms.ts` |
| `0x6B` waterfall | `·1` right half (the default), `·2` left half | position: windows x 64..96 and 0..60 (8px units) | `script-model/pseudo-rooms.ts` |

## How a connection is assigned (`world-graph-split.ts`)

- A pseudo room's id is `real map << 8 | part` (`0x7C02` = `0x7C`, Ivor Tower side); the node keeps the
  real map in `realMapId`, its palette set in `palette` and, for a window, the window in `view`.
- **Selector splits**, an exit: the part whose value the exit's precondition requires; else the part
  whose home area is the target's (`0x74` → Ebon Keep sewers `0x12` leaves from the Ebon Keep side);
  else every part (`unmatched: 'all'`, the castle: the flag carries over) or the first part (the pit).
- An arrival: the value the way writes; else the value it requires; else the source room's area.
- A link between two maps of the same split, with no write, stays on its side: one copy per part.
- **Window splits**: exits by the trigger rectangle's centre, arrivals by the landing tile. An exit in the
  same script as a pseudo warp leaves from where the warp lands (the drop behind the falls → `0x4B`
  leaves from the right half).
- Door pairs are matched again copy by copy. Edges keep the real map's coordinates and scripts, so door
  contracts read them unchanged; the Map Atlas subtracts `view` to place a window's markers.
- Thumbnails draw the real map in the part's palette set, cut to its window (`world-tab/map-render.ts`).

## Not done

- **Object states.** The castle sides differ in object states too; thumbnails switch the palette set only.
  The room's simulated variants (`simulation/variants.ts`, `objects`) know the states per branch.
- **Hubs and houses** (`0x35`, `0x3E`, `0x48`, `0x51`, `0x63`, the houses in `0x7D` and Ivor Tower) stay one
  node each. They split the same way with a selector spec.
- **Windwalker landings** in the act 1 pit go to the jungle pit; which pit they show is not checked.
- **Chessboard `0x19`** also reads `LOAD_EAST_CASTLE` and is not split.
- **Randomizer.** It still shuffles the real maps ([open-problems.md](open-problems.md) P2, P3).
