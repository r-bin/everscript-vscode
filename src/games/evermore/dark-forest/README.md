# dark-forest/ — Dark Forest tab

The radar panel's **Forest** tab: Gothica's Dark Forest maze (room 0x22) read from the user's
ROM, drawn as aligned 64×64 square tiles, regenerated at four difficulties across multiple algorithms
and variants, and played in the emulator. How the game stores the maze: [docs/scripts/dark-forest.md](../../../../docs/scripts/dark-forest.md).

| Part | What |
|---|---|
| Header | View mode (`Map` / `Test Maze`), `ⓘ` algorithm & room 0x22 storage popover, Export split button (`▶ Play`, `Export IPS`, `Export ROM`: `src/core/webview/ui/export-button.*`) |
| Left rail | Credited algorithms and selectable variants with schematic glyphs: **Vanilla** (Square USA, 1995 — Original ROM), **Growing Tree** (Jamis Buck — Pre-baked custom shape, Pre-baked vanilla shape, In-Game way-first), **Binary Tree** (Classic — In-Game fast), **Wandering** (Block Hunt-and-Kill — In-Game blocks) |
| Middle | Interactive map SVG with connected room squares (**Waterfall 0x21**, **Doubles 0x1F**, **Timberdrake 0x20**) showing exit target numbers (`-6`, `119`, `169`, `146`), every empty row visible before `150+` with highlighted exit trigger slots in `1:1 Exact`, clearly visible OOB void room layouts (`temp[5]` persistence), highlighted NPC (`95`, `155`) & sniff-spot numbers, draggable Boy start marker, click-to-set-goal cells/rooms, distinct-color Fastest By-Foot + OOB + Wings route overlays, owl badges, synced `from → to` step arrow + landing ring; or Blind Test Maze, or shared No-ROM empty state with `Switch ROM…` |
| Right tabs | **Settings** (`Map Projection` (`In-Game` / `1:1 Exact`) at top, `Default paths` (`Off` / `By Foot` / `OOB` / `Both`), `Reverse mode` + `Alternate loop paths` pill switches, `Difficulty`, `Seed`, `Origin Shift`, `Owls`, `Loops`, `Boy & Dog invincible`), **Solver** (draggable Boy start, quick/click goal, ordered `--ui-*` `Things to Do` checkboxes with mandatory stops greyed out & Doubles skippable via OOB, Wings `0…6`, internal walk-distance By-Foot vs OOB comparison, and clean **OOB Solver** step-through excluding room entries, showing the 4/5 off-camera area darkness veil & single yellow walk arrow at Step / Room zoom), **Stats** (grid counts, route comparison, longest/alternate routes, shape metrics), **Templates** (14 templates with Sign/Sniff/NPC badges, click to highlight matching cells and inspect full-aspect room variations) |

Files:
- `model/maze.ts` — templates, a maze (cell → template), paths, `alternateRoutes`, `mazeMetrics`, `OwlMode` filtering, stats, the ASCII picture, the generator. Pure.
- `model/oob.ts` — room 0x22 OOB physics (`$99:BC6D`/`$99:B0BB`/`$99:B36E`), `RUN_PX_PER_SEC` (`180`), `DOUBLES_CROSS_PX` (`736`), `KEY_CELLS`, `SNIFF_CELLS` (`$99:BB9D`), `initialOobStateAtCell`, `stepOob`, `solveFastestOob`, `interForestSummary`. Pure.
- `model/trigger-nav.ts` — obstacle-avoiding 2D visibility-graph pathfinder inside room 0x22 computing shortest internal walk distance in pixels (`navMeshFor`, 45° trigger edge candidates). Pure.
- `model/route-solver.ts` — unified walk-distance shortest-time solver across rooms (`Waterfall`, `Doubles`, `Timberdrake`), maze cells using real internal pixel walks, 5-stop checklist (`Waterfall`, `Alchemist #95`, `Doubles`, `Oglin #155`, `Timberdrake`), Wings `0..6` (room `0x22` `< 140` anchor + `$90:8F30` room-load clear), and normal or OOB jumps. Pure.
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
