# src/games/evermore/dark-forest — agent rules

Kind: **feature** (see `/AI_ARCHITECTURE_GUIDE.md` §2). What the folder does: [README.md](README.md).

## Owns
- The radar panel's **Forest** tab: reading room 0x22's maze, the generator, the Play ROM, the pane and `webview/`.
- The forest the game generates (algorithms Binary Tree / Growing Tree / Wandering, host modes `game` (twisty off / on) / `wander`; Origin Shift is the `shifting` setting of all three, not an algorithm): `evs/dark-forest.evs` (the generator, Everscript), `model/shifting.ts` (its reference model; `model/grow.ts` fast and twisty growth, `model/wander.ts` Wandering's table and growth), `model/dynamic-rom.ts` (hook sites, the per-ROM header, the ROM from the compiler's IPS), `evs-compile.ts` (runs the sibling everscript compiler). `model/forest.asm` is a native variant of the old binary tree + moves, kept, not built.

## Dependencies
- Libraries only: `../script-vm`, `../maps`, `platform/`. `.depcruise.js` rule `dark-forest-no-features`.
- The emulator panel arrives as `play(rom, name)` from `radar-open.ts`.

## State owned
- `host.ts`: `_cache` (maze, template pictures, room pictures, template 8px collision grids, Boy sprite, step triggers, OOB room 0x22 picture).
- `webview/dark-forest-tab.dom.ts`: `st` (pictures, roomPictures, fullRooms, templateCollisions, areaVariants, boySprite, stepTriggers, oobMap, mazes, `stageMode` `map|test`, bottom-bar `projection` `ingame|exact` + `routeDisplay` `off|foot|oob|both` + `toggles`, floating slim overlay (`Route Stops` with special-room tile #s, `Reverse mode`, `Wings −/+`), `selectedNode` (maze + clickable empty/void/exit/special rooms), `stepTrack` `foot|oob`, resizable splitters, optimal `fitViewport`, `mapRouteCache` keyed on `MazeView` ref). Map & Room renderers live in `webview/dark-forest-map.dom.ts` and `webview/dark-forest-oob.dom.ts`.

## Invariants
- The maze, the script sites and the canopy choices are read from the ROM (`readForest`), found through the room's step triggers; never addresses typed here. What is typed (template sides, areas, object states) is our own description with its evidence in docs/scripts/dark-forest.md.
- A generated maze keeps vanilla's exits by label and side and every cell 1–3 open sides (no template is a cross). Footprint and exit positions are new (`partRows`, `layoutProblems`: part 1 rows 0–13, part 2 from row 15 down to `MAX_ROW`, never a cell on an exit's number) unless asked for `'same'`.
- Exit numbers, arrival cells and the owl's spots are read from the ROM (`exitSites`, `arrivalSites`, `readOwl`), never typed; only exit names come from the room each branch loads.
- Per-cell extras are `temp[1]` compares only; `arg[0]` in sub 6 is the enemy roll.
- `buildForestRom` never touches the user's buffer and reads its result back as the maze before returning it.
- A per-cell extra (sniff, sign, NPC, owl) stays only on a cell whose template did not change.
- In-game forest: the maze block is `$7E:2843`-`$2890` (temp bytes 15-92): room 0x22 uses temp bytes 0-14, Everscript's CUSTOM_MEMORY starts at `$2891`; never widen it past either. `shifting.ts` `BLOCK` is the one layout (the header's enum MAZE is generated from it).
- **The in-game generator** (`evs/dark-forest.evs`, `model/shifting.ts`, `grow.ts`, `wander.ts`): read
  [docs/scripts/dark-forest-generator.md](/docs/scripts/dark-forest-generator.md) before changing any of them. Script and model change
  together, no slice runs longer than about a frame, and a cell shows only once its sides are final.

## Tests
- `tests/memory/dark-forest.test.mts` — unit, ROM (vanilla, inference, `readStepTriggers`, Play ROM, pictures), DOM (Playwright; skips without it). `DARK_FOREST_SHOT=<dir>` saves screenshots.
- `tests/memory/dark-forest-oob.test.mts` — unit: OOB physics (`$99:BC6D`/`$99:B0BB`/`$99:B36E`), void/impossible-side persistence, Dijkstra OOB solver, inter-forest distance summary.
- In the game, on demand: `node tools/dark-forest/walk.mts <rom> <maze.json> [--part2] [--shot <dir>]`: the Boy held invincible, route 1 or 2 and out through its exit (emulator tier: `tests/memory/dark-forest-walk.test.mts`, both routes).
- `tests/memory/dark-forest-shifting.test.mts` — unit: the in-game model (playable, frozen cells, re-root, extras, block layout).
- In-game forest in the game: `walk.mts <rom> --dynamic <{cfg, extras}.json> [--part2]` compares the WRAM block with the model at every cell; the emulator test compiles three builds when the everscript compiler is next to this repository.
