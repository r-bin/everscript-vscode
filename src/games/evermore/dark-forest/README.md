# dark-forest/ — Dark Forest tab

The radar panel's **Forest** tab: Gothica's Dark Forest maze (room 0x22) read from the user's
ROM, drawn as aligned 64×64 square tiles, regenerated at four difficulties across multiple algorithms
and variants, and played in the emulator. How the game stores the maze: [docs/scripts/dark-forest.md](../../../../docs/scripts/dark-forest.md).

| Part | What |
|---|---|
| Header | View mode (`Map` / `Test Maze` / `OOB Solver`), `ⓘ` algorithm & room 0x22 storage popover, Export split button (`▶ Play`, `Export IPS`, `Export ROM`: `src/core/webview/ui/export-button.*`) |
| Left rail | Credited algorithms and selectable variants with schematic glyphs: **Vanilla** (Square USA, 1995 — Original ROM), **Growing Tree** (Jamis Buck — Pre-baked custom shape, Pre-baked vanilla shape, In-Game way-first), **Binary Tree** (Classic — In-Game fast), **Wandering** (Block Hunt-and-Kill — In-Game blocks) |
| Middle | Interactive map SVG with connected room squares (**Waterfall 0x21**, **Doubles 0x1F**, **Timberdrake 0x20**), draggable Boy start marker, click-to-set-goal cells/rooms, optional OOB jump overlay (lines & visited dots), owl badges, kept-extra dots, and template highlight rings; or Blind Test Maze; or full-room 0x22 OOB Solver with obstacle-avoiding trigger paths (`Next Step` / `All Steps`), or shared No-ROM empty state with `Switch ROM…` |
| Right tabs | **Settings** (Difficulty `Easy`..`Insane`, Projection `In-Game` / `1:1 Compact` / `1:1 Exact`, Seed + Random, Origin Shift timing, Owls complexity, Route overlay, Loops, Boy & Dog invincible), **Solver** (draggable Boy start, goal presets/click target, Wings `0…6`, Alchemist `#95` & Oglin `#155` waypoints, OOB jump overlay, or OOB focused-step breakdown & 17-trigger table), **Stats** (grid counts, route comparison, longest/alternate routes, shape metrics), **Templates** (14 templates with Sign/Sniff/NPC badges, click to highlight matching cells and inspect full-aspect room variations) |

Files:
- `model/maze.ts` — templates, a maze (cell → template), paths, `alternateRoutes`, `mazeMetrics`, `OwlMode` filtering, stats, the ASCII picture, the generator. Pure.
- `model/oob.ts` — room 0x22 OOB physics (`$99:BC6D`/`$99:B0BB`/`$99:B36E`), `initialOobStateAtCell`, `stepOob`, `solveFastestOob`, `interForestSummary`. Pure.
- `model/trigger-nav.ts` — obstacle-avoiding 2D visibility-graph pathfinder inside room 0x22 (no walking through triggers to reach triggers behind them; standing inside a trigger blocks all others). Pure.
- `model/route-solver.ts` — unified shortest-time solver across rooms (`Waterfall`, `Doubles`, `Timberdrake`), maze cells, mandatory stops (`Alchemist #95`, `Oglin #155`), Wings `0..6` (using room 0x22's `< 140` Wings anchor rule), and normal or OOB jumps. Pure.
- `model/projection.ts` — three map projections (`ingame`, `compact`, `exact`) with room square placements, non-overlapping forest gap band, and pointer hit-testing. Pure.
- `model/rom.ts` — `readForest`, `readStepTriggers`, and `buildForestRom` (invincibility attribute injection, owl mode filtering, read back before returning). Pure.
- `model/shifting.ts` — the forest the game generates: the reference model (`ShiftMode`: off / enter / transition / timer, `OwlMode`, `invincible`, lookup, preview). Pure.
- `model/grow.ts` — growing that tree: fast (one pass toward a corner) or twisty (way first). Pure.
- `model/wander.ts` — Wandering: blocks and coarse-route table (`wanderPart`), per-block random trees (`growWander`, `growBlock`). Pure.
- `model/dynamic-rom.ts` — hook sites, per-ROM Everscript header (`SHIFT`, `OWLS`, `INVINCIBLE`), Play ROM from compiler IPS. Pure.
- `evs/dark-forest.evs` — the generator in Everscript (enter, `forest_shifter` timer thread, steps, room change, canopy, owl, invincibility).
- `model/forest.asm` — a native 65816 variant, not built (kept for later).
- `render.ts` — centered 64×64 square-tile pictures (`templatePictures`), `roomPictures` (0x21/0x1F/0x20), `boySpritePicture`, `oobMapPicture`, unwarped `roomUri`, and `templateVariations`.
- `host.ts` — `forestInit` / `forestGenerate` / `forestPlay` / `forestVariations` / `forestOobMap`; `deliver` is injected by `radar-open.ts`.
- `render-dark-forest-tab.ts`, `webview/` (`dark-forest-tab.dom.ts`, `dark-forest-map.dom.ts`, `dark-forest-oob.dom.ts`, `dark-forest-tab.css`) — `--ui-*` themed 3-column pane and DOM controllers.

`tools/dark-forest/walk.mts` plays a built ROM headless and checks every move against the maze and exit (`--part2`: the second route).
