# src/ — Extension Source Root

All production code lives here. Each subdirectory is an ownership domain.

| Domain | Description |
|---|---|
| `platform/` | Game-neutral: ROM header and identification, the ROM library, the game registry (`docs/architecture/multi-game.md`) |
| `core/` | Game-neutral features: `webview/shared.css` + `shared-map-editor.css` + `shared-tabs.css` (the page base of the radar and the Mana Maps page); Switch ROM, the ROM panel, the status bar item; `patcher/` (the Patcher panel: combining patches over a ROM map); `map-editor/` (view, core, shell of both games' editors); `mcp/` (read-only MCP server, 127.0.0.1:47917, for AI clients); `emulator/` (the embedded SNES emulator: panel, page, cores, profiles Everscript / recorder; a game hands in its part) |
| `platform/patches/` | Combining patches for one ROM: collisions, Autocorrect moves, merge and checksum (the Patcher panel and `npm run patch:collisions`) |
| `games/` | One folder per game; `games/index.ts` is the list of games (→ `dist/games`) |
| `games/evermore/` (files) | `rom-readers.ts` (ROM reads for rooms, characters, stats), `radar-utils.ts` (Everscript parsing for the radar), the descriptor and derived-ROM marker |
| `games/evermore/memory/` | Memory Radar tab: WRAM grid, detail table, rendering pipeline |
| `games/evermore/rooms/` | Rooms map browser: tree building, content parsing, rendering, data watchers |
| `games/evermore/language/` | VS Code language features: grammar, theme, hover, completion, definitions, snippets |
| `games/evermore/localizations/` | Centralized subjective names (maps, sounds, tables, functions) & ROM string resolution |
| `games/evermore/maps/` | ROM map models: pipeline, blob evidence, render-script, alchemy |
| `games/evermore/script-model/` | Rooms' scripts as the editor shows them, on script-vm: listings, loot, doors, spawns, arrivals; the kept names (`names.json`, D4) |
| `games/evermore/script-vm/` | The script decoder written from the game's interpreter: opcodes, expressions, packed pointers, the tables that name scripts (TypeScript, pure) |
| `games/evermore/simulation/` | Runs scripts symbolically: loot cases, room scenarios + flag tree, NPC tracking, clusters, byte-identical Everscript; a step played against one WRAM; fights simulated (`combat/`) (TypeScript, pure) |
| `games/evermore/resources/` | Read-only `soe://` file system: ROM, decoded assets and live WRAM as files |
| `games/evermore/rom/` | ROM tab: every bank's content, gaps and CDL coverage, measured from the ROM |
| `games/evermore/sprites/` | Sprites tab and the character pictures: frames, animations, projectiles, palettes (from `maps/` sprites + character record) |
| `games/evermore/scripts-tab/` | Scripts tab: Everscript (room scripts + map, simulation toggle, clusters), Maps (a room blob section by section, each part drawn), animation scripts with their animation, music sequences with a silent player |
| `games/evermore/data-tab/` | Data tab: ROM tables (XP per level, sine, boomerang orbit, every known table), every core enum and the character/map blobs, sprite palettes and map tile families |
| `games/evermore/music/` | Music tab: the sound chip live from the emulator or playing a track in its own engine; voices, instruments, sound effects, ARAM |
| `games/evermore/docs-tab/` | The radar's Docs and RNG tabs (alchemy reference, RNG) |
| `games/evermore/code-tab/` | Code tab: every known routine, searchable; its asm with comments, callers and calls as links, its C and other-source C, all read from `soe://rom/code/` |
| `games/evermore/fluids/` | Fluids plugin: dropdown styles for Water, Lava (default V20), Waterfalls and Swamp/Quicksand/Sludge (`docs/fluids/`), with Radar preview tab and live world-space emulator override |
| `games/evermore/routes/` | Routes tab: route files (`*.route.json`) as runs of steps per room, checked against the room scripts |
| `games/evermore/dark-forest/` | Forest tab: the Dark Forest maze read from room 0x22's scripts, drawn as its templates, generated (easy / medium / hard) and played from an extended ROM |
| `games/evermore/world-tab/` | World tab: interactive graph of all 127 rooms, exits, entrances, 1:1 door pairs, cutscene chains, and door-randomizer pools; generates, draws and plays door randomizer seeds |
| `games/evermore/party-tab/` | Party tab (experiment): sketch a party (players, a body per act, pad buttons, ring menus) on a stage and an act board, with what each choice would take; builds the part that is tables and constants |
| `games/evermore/play-start/` | What every Evermore build menu offers (library): the starts (Brian's room, the east jungle, vanilla) with the Jaguar Ring, Start skipping the intro without a save, the cheat menu, held invincibility / no clip / Atlas glitch |
| `games/evermore/door-randomizer/` | The door randomizer (library): extraction, 4th-MB relocation, chaos wiring, verification, the seed view; used by the World tab and `tools/door-randomizer/` |
| `games/evermore/scaling/` | Scaling/Alchemy tab: damage math, charts, state, webview assets |
| `games/evermore/debugger/` | VS Code debugger for .evs scripts in the emulator: DAP session, compiler source map, step logic |
| `games/evermore/imports/` | The bridges: a Mana map (`mana/`) or a Terranigma room (`terra/`) converted into a real Evermore room (cells, graphics, families, collision, triggers, objects) for the Rooms tab; `common/` their Evermore side, `index.ts` the one entry |
| `games/mana/decoder/` | Secret of Mana maps: header, pieces, metatiles, characters, palettes, Mode 1 picture, areas (TypeScript, pure; nothing Evermore) |
| `games/mana/resources/` | Read-only `som://` file system: Secret of Mana maps and areas as files |
| `games/mana/maps/` | Secret of Mana Maps panel: area list and map pictures, read from `som://` |
| `games/terra/decoder/` | Terranigma rooms: the room table, the game's room loader run on `platform/snes/cpu65816.ts`, layers, metatiles, picture, catalog (TypeScript, pure) |
| `games/terra/resources/` | Read-only `terra://` file system: Terranigma rooms as files |
| `games/terra/maps/` | Terranigma Maps panel on the shared editor shell, read from `terra://` |

Entry point: `extension.ts` (composition root; `main` in package.json is its bundle, `bundle/extension.js`): the game-neutral layers, then
the one list of games, each with its own `games/<game>/extension.ts`. Evermore's wiring (commands, injection) is
`games/evermore/extension.ts`.

## Dependency Rules

Below, `language/`, `maps/`, … without a prefix are under `games/evermore/`.

- `language/` → no debugger, no emulator, no memory UI
- `memory/` → may use `docs-tab/`, `rooms/`, `maps/`, `rom/`, `core/map-editor/`, `core/webview/`
- `rom/` → may use `maps/`; never `emulator/` (the CDL library is injected by `games/evermore/extension.ts`)
- `scripts-tab/` → libraries only (`script-model/`, `maps/`, `localizations/`, `simulation/`); sprites and music capabilities are injected by `games/evermore/extension.ts`
- `data-tab/` → libraries only (`maps/`, `localizations/`, the language data file); the character list is injected by `games/evermore/radar-open.ts`
- `routes/` → libraries only (`script-model/`, `localizations/`)
- `world-tab/` → libraries only (`script-model/`, `script-vm/`)
- `dark-forest/` → libraries only (`script-vm/`, `maps/`); the emulator opener is injected by `radar-open.ts`
- `party-tab/` → libraries only (`maps/`, `localizations/`, `play-start/`); characters, Dog pictures, storage, clipboard and the ROM's delivery are injected by `radar-open.ts`
- `play-start/` → `platform/` only; used by every tab that builds a ROM
- `door-randomizer/` → `script-vm/`, `script-model/`, `variant-resolver`, `derived`, `platform/snes/`
- `code-tab/` → nothing in `src/`: it reads `soe://rom/code/` through the `read` `radar-open.ts` injects
- `fluids/` → libraries only (`maps/`, `core/webview/ui/icons`); live emulator sync is injected by `radar-open.ts` and `games/evermore/extension.ts`
- `music/` → may use `localizations/`; never `emulator/` (the sound-chip stream is injected by `games/evermore/extension.ts`)
- `recorder/` → only `core/emulator/`; nothing imports it
- `core/emulator/` → `platform/` only; no game (`emulator-knows-no-game`); a game hands in its part
- `debugger/` → no memory, no emulator internals (the emulator bridge is injected by `games/evermore/extension.ts`)
- `core/mcp/` → `vscode` only; reads `soe://` through `vscode.workspace.fs`, never another domain
- `simulation/` → `script-vm/` and `script-model/` only, through its `decoder.ts`; `simulation/combat/` → also `maps/`
- `script-model/` → `script-vm/`, `localizations/`; `script-vm/` → `variant-resolver`, `platform/snes/`
- `resources/` → may use `maps/`, `script-vm/`, `script-model/`, `simulation/`, `localizations/`; never `emulator/` (ROM and memory reads are injected by `games/evermore/extension.ts`)
- `platform/` → no `core/`, no game; `core/` → `platform/` only; a game never imports another game except through `games/<game>/imports/<other>/`
- `games/terra/decoder/` → `platform/` and its own descriptor; `games/terra/resources/` → the decoder and `core/resources/`; `games/terra/maps/` → `terra://` only
- `games/mana/decoder/` → nothing in `src/`; `games/mana/resources/` → the decoder only; `games/mana/maps/` → `som://` only; `games/evermore/imports/mana/` (`terra/`) → that game's decoder, `imports/common/`, Evermore `maps/` and `rom-readers.ts`; no Evermore domain uses any of them (only `extension.ts` wires them, through `imports/index.ts`)
- No circular dependencies allowed

See `.depcruise.js` for machine-enforced rules.
