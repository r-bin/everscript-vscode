# src/games/evermore/dark-forest — agent rules

Kind: **feature** (see `/AI_ARCHITECTURE_GUIDE.md` §2). What the folder does: [README.md](README.md).

## Owns
- The radar panel's **Forest** tab: reading room 0x22's maze, the generator, the Play ROM, the pane and `webview/`.
- The forest the game generates (algorithms Binary Tree / Growing Tree / Wandering, host modes `game` (twisty off / on) / `wander`; Origin Shift is the `shifting` setting of all three, not an algorithm): `evs/dark-forest.evs` (the generator, Everscript), `model/shifting.ts` (its reference model; `model/grow.ts` fast and twisty growth, `model/wander.ts` Wandering's table and growth), `model/dynamic-rom.ts` (hook sites, the per-ROM header, the ROM from the compiler's IPS), `evs-compile.ts` (runs the sibling everscript compiler). `model/forest.asm` is a native variant of the old binary tree + moves, kept, not built.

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
- In-game forest: the maze block is `$7E:2843`-`$2890` (temp bytes 15-92): room 0x22 uses temp bytes 0-14, Everscript's CUSTOM_MEMORY starts at `$2891`; never widen it past either. `shifting.ts` `BLOCK` is the one layout (the header's enum MAZE is generated from it).
- `dark-forest.evs` and `shifting.ts` / `grow.ts` take the same steps; the game draws from its own generator (`randrange`), the model from xorshift16, so a game's forest is one the model could make, not the same one. Change both together and rerun the --dynamic walks (they check consistency: every template shown matches the block, a cell never changes once shown, the finished maze is playable). Every expression parenthesized; no run-time shift count can be 0 (the VM gives 0, docs/scripts/vm.md); a `var` name resolves only in the function that declares it (later functions use `arg[]` slots); call an `@async` function only after its definition (a forward call loses `@async`).
- A cell is shown only when its sides are final: the cell you came into after the first step; any other once the maze is done or (Twisty, no loops) settled (in the tree, and every neighbour in it or the cell full) and not ROOTING. A room change that waits asks the generator to settle the cell (MAZE.RNG = cell + 1; `serve` at its safe points) and sets HURRY. Extras and shifting only after DONE.
- While PHASE.GROWING (16), LOOPS and HOSTS hold the growing tree's bitmap: anything that reads them before PHASE.DONE must skip them (`sides` skips loops, the lookup skips extras), and `sides` counts only neighbours in the tree (a cell not yet in it holds a placeholder pointer; the model's `decodeBlock` does the same). Cells not yet grown point away from the arrival cell's exit side.
- Fast is the default and must stay cheap (owner: performance before a twistier way): the first cell no later than a baked maze's (~125-140 frames from the room load) and the game at full speed meanwhile; Twisty is opt-in. Check both with `walk.mts --dynamic` (it prints frames and game speed; `WALK_WINDOWS=1`: ticks per 30 frames) before changing either.
- The generator never runs long without a pause: a script thread runs until it yields, so any slice over ~a frame drops game frames. Its work goes through `spend(n)` (pause at FCFG.BUDGET = `VM_BUDGET`, 2; FCFG.HURRY = `VM_HURRY` while a room change waits); a helper shared with the room change takes a `paced` flag (`sides`, `is_loop`) and spends only for the generator, because `pause` ends the thread it is inlined into.
- Compile time grows 2× per nesting level of inlined code: every `fun` is inlined, and the compiler generates a nested if/while twice (once to measure the jump). Keep deep helpers (`free_dirs`, `grow_degree`) out of nested blocks and out of helpers that are inlined many times: v0.512.0's `serve` (two `free_dirs`, two levels deep, inside each of `grow`'s three copies) took Twisty from 9 s to 167 s; flat `serve` and `grow` serving through its own `free_dirs` brought it to 16 s. Time a Twisty compile after changing the generator's structure. The tab compiles one source at a time and caches the IPS (`compileForestOnce`).
- Wandering: the coarse-route search runs in the tab (`wanderPart`), never in the VM; the game only picks a route (`MAZE.RNG` carries its index from `forest_enter` to the generator). A door, the entrance and the cell you came into land only on a block's open side (away from its corner); `routeOf` refuses a route otherwise. A block's tree (`growBlock` / evs `wjoin`) keeps 2 sides inside the block on the cells that take one from outside (`outsideSides` / evs `wblock_outside`: the entrance and the 4 neighbours' doors), 3 elsewhere; change one side and the other. A shift move is refused unless its removed passage ends in the old origin's block (the blocks keep touching as they did). The header's tables are flat `if`s (≤ 15 blocks, ≤ 16 routes a part). Judge it by reach and stretch (`dark-forest-shifting.test.mts`), not turns.
- Growth changes are judged by the model's means (turns and junctions on the way rise with difficulty: `dark-forest-shifting.test.mts`) and by time in the game (`walk.mts --dynamic` prints frames until done; docs/scripts/dark-forest.md §6 Cost).

## Tests
- `tests/memory/dark-forest.test.mts` — unit (generator, ASCII, problems), ROM (vanilla maze, inference, round trip, pictures), DOM (Playwright; skips without it). `DARK_FOREST_SHOT=<dir>` saves screenshots.
- In the game, on demand: `node tools/dark-forest/walk.mts <rom> <maze.json> [--part2] [--shot <dir>]`: the Boy held invincible, route 1 or 2 and out through its exit (emulator tier: `tests/memory/dark-forest-walk.test.mts`, both routes).
- `tests/memory/dark-forest-shifting.test.mts` — unit: the in-game model (playable, frozen cells, re-root, extras, block layout).
- In-game forest in the game: `walk.mts <rom> --dynamic <{cfg, extras}.json> [--part2]` compares the WRAM block with the model at every cell; the emulator test compiles three builds when the everscript compiler is next to this repository.
