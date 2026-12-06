# dark-forest/ — Dark Forest tab

The radar panel's **🌲 Forest** tab: Gothica's Dark Forest maze (room 0x22) read from the user's
ROM, drawn as a grid of its cell pictures, regenerated at four difficulties (new footprint and exit positions) and played in the
emulator. How the game stores the maze: [docs/scripts/dark-forest.md](../../../../docs/scripts/dark-forest.md).

| Part | What |
|---|---|
| Bar | Vanilla / Easy / Medium / Hard / Insane, the seed, Generate, Tiles / ASCII, Route, Loops (off: a perfect maze), Owls (on: the owl on every route cell, as in vanilla), Enemies, ▶ Play |
| Middle | The maze: each cell drawn as its template (room 0x22's area with its objects set), part 2 to the right of part 1 with its bridge row level with part 1's exit row, the shortest routes, exits named, a green dot on cells that keep a sniff spot / sign / NPC, an owl on the cells the owl shows in. Hover: cell, template, open sides. ASCII: the same maze in box-drawing characters |
| Right | Counts (routes vs vanilla, loops, dead ends, changed cells, extras kept), the 14 templates, how the game stores it |

Files:
- `model/maze.ts` — templates, a maze (cell → template), paths, stats, the ASCII picture, the generator. Pure.
- `model/rom.ts` — `readForest` (the maze and the script sites, found from the room's triggers) and `buildForestRom` (the Play ROM, read back before it is returned). Pure.
- `render.ts` — the template pictures (`../maps`: object states, composite, cut to the area).
- `host.ts` — `forestInit` / `forestGenerate` / `forestPlay`; the emulator opener is injected by `radar-open.ts`.
- `render-dark-forest-tab.ts`, `webview/` — the pane and the page.

`tools/dark-forest/walk.mts` plays a built ROM headless (the Boy held invincible) and checks every move against the maze, and the exit it ends at (`--part2`: the second route).
