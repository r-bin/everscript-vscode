# dark-forest/ — Dark Forest tab

The radar panel's **🌲 Forest** tab: Gothica's Dark Forest maze (room 0x22) read from the user's
ROM, drawn as a grid of its cell pictures, regenerated at four difficulties (new footprint and exit positions) and played in the
emulator. How the game stores the maze: [docs/scripts/dark-forest.md](../../../../docs/scripts/dark-forest.md).

| Part | What |
|---|---|
| Bar | An algorithm, named as in the maze literature (Vanilla; Growing Tree (ROM): searched here, baked into the ROM; made by the game on every visit: Binary Tree, one fast pass; Growing Tree, the way first, twisty; Wandering, our own: blocks and a coarse route, each block a random tree), a difficulty (Easy / Medium / Hard / Insane; none for Vanilla), settings (Origin Shift for the three the game runs: the forest shifts as you walk, inside the blocks for Wandering; Loops, off: a perfect maze; Owls, on: the owl on every route cell, as in vanilla; Enemies), the seed, Generate, Tiles / ASCII, Route, the Export button (▶ Play in emulator by default; Export IPS patch / Export ROM into `exports/` in the extension's global storage: `src/core/webview/ui/export-button.*`) |
| Middle | The maze: each cell drawn as its template (room 0x22's area with its objects set), part 2 to the right of part 1 with its bridge row level with part 1's exit row, the shortest routes, exits named, a green dot on cells that keep a sniff spot / sign / NPC, an owl on the cells the owl shows in. Hover: cell, template, open sides. ASCII: the same maze in box-drawing characters |
| Right | Counts (routes vs vanilla, loops, dead ends, changed cells, extras kept), the 14 templates, how the game stores it |

Files:
- `model/maze.ts` — templates, a maze (cell → template), paths, stats, the ASCII picture, the generator. Pure.
- `model/rom.ts` — `readForest` (the maze and the script sites, found from the room's triggers) and `buildForestRom` (the Play ROM, read back before it is returned). Pure.
- `model/shifting.ts` — the forest the game generates: the reference model (block layout, way-first growth, Origin Shift shifting, lookup, preview). Pure.
- `model/grow.ts` — growing that tree: fast (one pass toward a corner, the default) or twisty (way first: the way, side passages, the rest; the shape chances by difficulty). Pure.
- `model/wander.ts` — Wandering: the blocks and coarse-route table the tab writes into the header (`wanderPart`), and the per-block random trees the game grows (`growWander`, `growBlock`; the staircase as fallback) (`growWander`). Pure.
- `model/dynamic-rom.ts` — its hook sites, the per-ROM Everscript header, the Play ROM from the compiler's IPS. Pure.
- `evs/dark-forest.evs` — the generator in Everscript (room 0x22's enter script, steps, room change, canopy, owl). `evs-compile.ts` compiles it with the everscript repository's compiler.
- `model/forest.asm` — a native 65816 variant, not built (kept for later; still the old binary tree with moves).
- `render.ts` — the template pictures (`../maps`: object states, composite, cut to the area).
- `host.ts` — `forestInit` / `forestGenerate` / `forestPlay` (with the Export button's `target`); `deliver` (play / IPS / ROM) is injected by `radar-open.ts`.
- `render-dark-forest-tab.ts`, `webview/` — the pane and the page.

`tools/dark-forest/walk.mts` plays a built ROM headless (the Boy held invincible) and checks every move against the maze, and the exit it ends at (`--part2`: the second route).
