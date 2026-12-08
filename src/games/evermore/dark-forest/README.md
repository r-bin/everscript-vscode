# dark-forest/ — Dark Forest tab

The radar panel's **Forest** tab: Gothica's Dark Forest maze (room 0x22) read from the user's
ROM, drawn as aligned 64×64 square tiles, regenerated at four difficulties across multiple algorithms
and variants, and played in the emulator. How the game stores the maze: [docs/scripts/dark-forest.md](../../../../docs/scripts/dark-forest.md).

| Part | What |
|---|---|
| Header | Active algorithm + variant pill, `ⓘ` algorithm & room 0x22 storage popover, Difficulty (`Easy` / `Medium` / `Hard` / `Insane`), Export split button (`▶ Play`, `Export IPS`, `Export ROM`: `src/core/webview/ui/export-button.*`) |
| Left rail | Credited algorithms and selectable variants with schematic glyphs: **Vanilla** (Square USA, 1995 — Original ROM), **Growing Tree** (Jamis Buck — Pre-baked custom shape, Pre-baked vanilla shape, In-Game way-first), **Binary Tree** (Classic — In-Game fast), **Wandering** (Block Hunt-and-Kill — In-Game blocks) |
| Middle | Aligned 64×64 square-tile maze SVG (with optional shortest and alternate longer routes, owl badges, kept-extra dots, and template highlight rings) + hover cell inspector, or shared No-ROM empty state with `Switch ROM…` |
| Right tabs | **Settings** (Seed + Random, Origin Shift timing: Never / On enter / On room transition / After time, Owls complexity: By difficulty / 100% / Junctions / 75% / 50% / 25% / Off, Route overlay: None / Shortest / + Longer, Loops, Boy & Dog invincible with enemies on), **Stats** (grid counts, route comparison, longest/alternate routes, shape metrics), **Templates** (14 templates with Sign/Sniff/NPC badges, click to highlight matching cells and inspect full-aspect room variations) |

Files:
- `model/maze.ts` — templates, a maze (cell → template), paths, `alternateRoutes`, `mazeMetrics`, `OwlMode` filtering, stats, the ASCII picture, the generator. Pure.
- `model/rom.ts` — `readForest` and `buildForestRom` (invincibility attribute injection, owl mode filtering, read back before returning). Pure.
- `model/shifting.ts` — the forest the game generates: the reference model (`ShiftMode`: off / enter / transition / timer, `OwlMode`, `invincible`, lookup, preview). Pure.
- `model/grow.ts` — growing that tree: fast (one pass toward a corner) or twisty (way first). Pure.
- `model/wander.ts` — Wandering: blocks and coarse-route table (`wanderPart`), per-block random trees (`growWander`, `growBlock`). Pure.
- `model/dynamic-rom.ts` — hook sites, per-ROM Everscript header (`SHIFT`, `OWLS`, `INVINCIBLE`), Play ROM from compiler IPS. Pure.
- `evs/dark-forest.evs` — the generator in Everscript (enter, `forest_shifter` timer thread, steps, room change, canopy, owl, invincibility).
- `model/forest.asm` — a native 65816 variant, not built (kept for later).
- `render.ts` — centered 64×64 square-tile pictures (`templatePictures`) + unwarped `roomUri` and `templateVariations` (Sign/Sniff/NPC per template).
- `host.ts` — `forestInit` / `forestGenerate` / `forestPlay` / `forestVariations`; `deliver` is injected by `radar-open.ts`.
- `render-dark-forest-tab.ts`, `webview/` — `--ui-*` themed 3-column pane and DOM controller (`dark-forest-tab.dom.ts`).

`tools/dark-forest/walk.mts` plays a built ROM headless and checks every move against the maze and exit (`--part2`: the second route).
