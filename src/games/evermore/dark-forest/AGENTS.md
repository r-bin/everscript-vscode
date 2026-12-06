# src/games/evermore/dark-forest — agent rules

Kind: **feature** (see `/AI_ARCHITECTURE_GUIDE.md` §2). What the folder does: [README.md](README.md).

## Owns
- The radar panel's **Forest** tab: reading room 0x22's maze, the generator, the Play ROM, the pane and `webview/`.

## Dependencies
- Libraries only: `../script-vm`, `../maps`, `platform/`. `.depcruise.js` rule `dark-forest-no-features`.
- The emulator panel arrives as `play(rom, name)` from `radar-open.ts`.

## State owned
- `host.ts`: `_cache` (the forest read from one ROM buffer, the template pictures).
- `webview/dark-forest-tab.dom.ts`: `st` (pictures, mazes by difficulty, pick, view, hover, play status).

## Invariants
- The maze, the script sites and the canopy choices are read from the ROM (`readForest`), found through the room's step triggers; never addresses typed here. What is typed (template sides, areas, object states) is our own description with its evidence in docs/scripts/dark-forest.md.
- A generated maze keeps vanilla's exits by label and side and every cell 1–3 open sides (no template is a cross). Footprint and exit positions are new (`partRows`, `layoutProblems`: part 1 rows 0–13, part 2 from row 15 down to `MAX_ROW`, never a cell on an exit's number) unless asked for `'same'`.
- Exit numbers, arrival cells and the owl's spots are read from the ROM (`exitSites`, `arrivalSites`, `readOwl`), never typed; only exit names come from the room each branch loads.
- Per-cell extras are `temp[1]` compares only; `arg[0]` in sub 6 is the enemy roll.
- `buildForestRom` never touches the user's buffer and reads its result back as the maze before returning it.
- A per-cell extra (sniff, sign, NPC, owl) stays only on a cell whose template did not change.

## Tests
- `tests/memory/dark-forest.test.mts` — unit (generator, ASCII, problems), ROM (vanilla maze, inference, round trip, pictures), DOM (Playwright; skips without it). `DARK_FOREST_SHOT=<dir>` saves screenshots.
- In the game, on demand: `node tools/dark-forest/walk.mts <rom> <maze.json> [--part2] [--shot <dir>]`: the Boy held invincible, route 1 or 2 and out through its exit (emulator tier: `tests/memory/dark-forest-walk.test.mts`, both routes).
