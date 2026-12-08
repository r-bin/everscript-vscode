# dark-forest/ — Dark Forest tab

The radar panel's **Forest** tab: Gothica's Dark Forest maze (room 0x22) read from the user's
ROM, drawn as aligned 64×64 square tiles, regenerated at four difficulties across multiple algorithms
and variants, and played in the emulator. How the game stores the maze: [docs/scripts/dark-forest.md](../../../../docs/scripts/dark-forest.md).

| Part | What |
|---|---|
| Header | View mode (`Map` / `Test Maze`), top Projection switcher (`In-Game` / `1:1 Compact` / `1:1 Exact`), `ⓘ` algorithm & room 0x22 storage popover, Export split button (`▶ Play`, `Export IPS`, `Export ROM`: `src/core/webview/ui/export-button.*`) |
| Left rail | Credited algorithms and selectable variants with schematic glyphs: **Vanilla** (Square USA, 1995 — Original ROM), **Growing Tree** (Jamis Buck — Pre-baked custom shape, Pre-baked vanilla shape, In-Game way-first), **Binary Tree** (Classic — In-Game fast), **Wandering** (Block Hunt-and-Kill — In-Game blocks) |
| Middle | Interactive map SVG with connected room squares (**Waterfall 0x21**, **Doubles 0x1F**, **Timberdrake 0x20**), visible empty cell slots before 150+ in `1:1 Exact`, draggable Boy start marker, click-to-set-goal cells/rooms, distinct-color Fastest By-Foot + OOB + Wings route overlays, owl badges, kept-extra dots, and template/step focus rings; or Blind Test Maze, or shared No-ROM empty state with `Switch ROM…` |
| Right tabs | **Settings** (Difficulty `Easy`..`Insane`, Seed + Random, Origin Shift timing, Owls complexity, Movement speed profile, Default paths `Off` / `By Foot` / `OOB` / `Both`, Reverse mode, Alternate loop paths, Loops, Boy & Dog invincible), **Solver** (draggable Boy start, quick/click goal, chronological Things-to-Do checklist with mandatory items greyed out & Doubles skippable via OOB, Wings `0…6`, speed-aware By-Foot vs OOB comparison, and integrated Room `0x22` Step-Through showing where to run at Fit-Step / Full-Room scale), **Stats** (grid counts, route comparison, longest/alternate routes, shape metrics), **Templates** (14 templates with Sign/Sniff/NPC badges, click to highlight matching cells and inspect full-aspect room variations) |

Files:
- `model/maze.ts` — templates, a maze (cell → template), paths, `alternateRoutes`, `mazeMetrics`, `OwlMode` filtering, stats, the ASCII picture, the generator. Pure.
- `model/oob.ts` — room 0x22 OOB physics (`$99:BC6D`/`$99:B0BB`/`$99:B36E`), `DOUBLES_CROSS_PX` (`736`), `initialOobStateAtCell`, `stepOob`, `solveFastestOob`, `interForestSummary`, plus speed re-exports. Pure.
- `model/trigger-nav.ts` — obstacle-avoiding 2D visibility-graph pathfinder inside room 0x22 using SNES directional & diagonal speeds (`MOVEMENT_SPEEDS`, `segmentTravelSec`, 45° trigger edge candidates). Pure.
- `model/route-solver.ts` — unified speed-aware shortest-time solver across rooms (`Waterfall`, `Doubles`, `Timberdrake`), maze cells using real internal pixel walks, 5-stop checklist (`Waterfall`, `Alchemist #95`, `Doubles`, `Oglin #155`, `Timberdrake`), Wings `0..6` (room `0x22` `< 140` anchor + `$90:8F30` room-load clear), and normal or OOB jumps. Pure.
- `model/projection.ts` — three map projections (`ingame`, `compact`, `exact` showing empty slots before 150+) with room square placements and pointer hit-testing. Pure.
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
