# dark-forest/ — Dark Forest tab

The radar panel's **Forest** tab: Gothica's Dark Forest maze (room 0x22) read from the user's
ROM, drawn as aligned 64×64 square tiles, regenerated at four difficulties across multiple algorithms
and variants, and played in the emulator. How the game stores the maze: [docs/scripts/dark-forest.md](../../../../docs/scripts/dark-forest.md).

| Part | What |
|---|---|
| Header | View mode (`Map` / `Test Maze`), `ⓘ` algorithm & room 0x22 storage popover, Export split button (`▶ Play`, `Export IPS`, `Export ROM`: `src/core/webview/ui/export-button.*`) |
| Left rail | Credited algorithms and selectable variants with schematic glyphs: **Vanilla** (Square USA, 1995 — Original ROM), **Growing Tree** (Jamis Buck — Pre-baked custom shape, Pre-baked vanilla shape, In-Game way-first), **Binary Tree** (Classic — In-Game fast), **Wandering** (Block Hunt-and-Kill — In-Game blocks) |
| Middle | Interactive map SVG with connected room squares (**Waterfall**, **Doubles**, **Timberdrake**) showing exit target numbers (`-6`, `119`, `169`, `146`), clickable void/empty/exit tiles across both projections, 4-corner tile overlays (**Room #** top-left neutral/faded on voids, **Owls** top-right, **Loot** bottom-left, **Sign** bottom-right), slim floating left overlay (**Route Stops** with exit tile numbers for all 5 stops, compact **Reverse mode** switch, **Wings −/+** stepper `0..6`), bottom Map-Editor-style bar (**Projection**, **Both / Foot / OOB / Off** path pill, **Alt paths** enabled in Foot/Both, **Room #**, **Sniff spots**, **Owls**, **OOB layouts**, **Grid**), separated parallel & backtracked route lanes; or Blind Test Maze / No-ROM state |
| Right tabs | **Settings** (`Difficulty`, `Seed`, `Origin Shift`, `Owls`, `Loops`, `Boy & Dog invincible`), **Room** (fixed-height in-game render of any maze, void, or special room starting at Waterfall/Timberdrake: Boy starting position, 256×224 SNES camera frame — centered on Alchemist `#95` or Oglin `#155` NPC spawns with two-leg walk-to-NPC → exit arrows — sniff spot, wooden sign, owl perch, entrances, thick equal-width collision-following Foot and OOB arrows, plus `Foot \| OOB` step-through), **Stats** (`Fastest Routes`, key rooms & distance, grid counts, routes & owls, path shape metrics) |

Files:
- `model/maze.ts` — templates, a maze (cell → template), paths, `alternateRoutes`, `mazeMetrics`, `OwlMode` filtering, stats, the ASCII picture, the generator. Pure.
- `model/oob.ts` — room 0x22 OOB physics (`$99:BC6D`/`$99:B0BB`/`$99:B36E`), `RUN_PX_PER_SEC` (`180`), `DOUBLES_CROSS_PX` (`736`), `KEY_CELLS`, `SNIFF_CELLS` (`$99:BB9D`), `initialOobStateAtCell`, `stepOob`, `solveFastestOob`, `interForestSummary`. Pure.
- `model/trigger-nav.ts` — obstacle-avoiding 2D visibility-graph pathfinder inside room 0x22 (`navMeshFor`, 45° trigger edge candidates) plus collision-grid 8-direction A* (`findCollisionWalkPath`) for in-room Foot arrows. Pure.
- `model/route-solver.ts` — unified walk-distance shortest-time solver across rooms (`Waterfall`, `Doubles`, `Timberdrake`), maze cells using real internal pixel walks, `Route Stops` checklist (`Waterfall`, `Alchemist #95`, `Doubles`, `Oglin #155`, `Timberdrake`) with `avoidDoubles` when `Doubles` is unchecked, Wings `0..6` (room `0x22` `< 140` anchor + `$90:8F30` room-load clear), and normal or OOB jumps. Pure.
- `model/projection.ts` — two map projections (`ingame` and `exact` showing every empty row before `150+`) with room square placements (`exitTo`) and pointer hit-testing. Pure.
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
