# Door Randomizer (Zelda 3-Style)

Status (2026-12-08, v0.527.0): **chaos seeds work end to end (`🟨`)**: 437 trigger doors extracted to the 4th MB, shuffled by pre-defined rules (no logic yet), a fix per arrival, proven by the door walk, generated, drawn and played in the World tab ([world-tab-seeds.md](world-tab-seeds.md)); pseudo rooms shuffle as rooms (v0.524.0). How much of the graph comes from the scripts: [world-from-scripts.md](world-from-scripts.md). See [progress.md](progress.md) for what is done and what remains, [../todo/door-randomizer.md](../todo/door-randomizer.md) for the open work.

## Documents

| Page | What it covers |
|---|---|
| [world-graph.md](world-graph.md) | How the World graph is built: the pipeline from room scripts to edges, entrances, pairs and chains; the rule behind each connection kind, shuffle pool and room role; the pseudo-room splits; who uses the graph and how to change it safely |
| [world-from-scripts.md](world-from-scripts.md) | The World graph from the scripts (2026-12-08): which facts the graph reads from the game's scripts, which are still hand lists (hubs and selector cells, boss rooms, pseudo-room specs, acts from names, Dark Forest areas), what the scripts say about each, and the work list to replace them |
| [world-tab-audit.md](world-tab-audit.md) | World tab audit (2026-12-06): door globals fuse departure + arrival, why 193 doors read "review" and 330 triggers "unmatched", Dog-only holes vs Boy-led ducts, intro safety, in-place 5-byte portal opcode |
| [progress.md](progress.md) | Where we are, what else we need (`D1`–`D7` + Phases 1–4), 127-room block-detection quality & 1:1 pairing evaluation |
| [door-walk.md](door-walk.md) | Door walk (2026-12-07): all 786 exit triggers walked headless, exit × entrance matrix (9 departure classes × 395 arrivals), stuck / no-control / music findings, which exits are not exits, which entrances to move; walk-in direction fix |
| [pool-decisions.md](pool-decisions.md) | Pool decisions from the door walk (2026-12-07): which transitions leave the pool, which need a fix (walk-in length, landing, character, source state), which are cutscenes or interactions; what a universal exit-to-entrance tool needs (`walk-classify.mts`) |
| [door-contract.md](door-contract.md) | Door contract (2026-12-07): per connection the exit part, the entrance part and the commands the next room needs (missing / stale), which entrances fail anyway; the World tab's Debug **Doors** lens and the Scripts tab's exit/entrance marks |
| [door-fixes.md](door-fixes.md) | Door fixes (2026-12-07): every broken connection gets a fix — extraction of all 437 trigger doors, the chaos fix per arrival (IN_ANIMATION, carried and reset cells, character, landing cascade, kept vanilla), and `npm run door:test-fixes`, the iterative fix test the World tab reads |
| [world-tab-seeds.md](world-tab-seeds.md) | Seeds in the World tab (2026-12-07): Vanilla / Chaos, Generate, ▶ Play, the seed drawn on the Map Atlas, each connection's workarounds and whether the walk proves it; the randomizer moved to `src/games/evermore/door-randomizer/` |
| [pseudo-rooms.md](pseudo-rooms.md) | Pseudo rooms in the World tab (2026-12-07): which reused maps are split, how each connection is assigned to a part, what is not split yet; the game facts are in [../scripts/reused-maps.md](../scripts/reused-maps.md) |
| [open-problems.md](open-problems.md) | Open problems (2026-12-07): every known door-randomizer problem (currency, reused maps, Dark Forest, music lookahead, the Dog, one-way travel, logic, boss rooms, enemy strength), its status and a fix |
| [evermizer-logic.md](evermizer-logic.md) | Concept (2026-12-21): door shuffle inside each act on top of an Evermizer ROM, keeping its item placement beatable — what an Evermizer ROM is (header, 4th-MB use, changed gates), all seed information from the spoiler log, Evermizer profiles per (version, settings), room matrices (door × door requirements), sphere solver, milestones E0–E6 |
| [evermizer-guide.md](evermizer-guide.md) | Guide: make an Evermizer spoiler log, run `npm run evermizer:access`, read the report (free / cut / levitate / not on foot), a worked example |
| [evermizer-checks.md](evermizer-checks.md) | Measured (v0.605.0): how each spoiler-log row becomes a room (gourd run order, formula bit, boss table), the coordinate frames, the per-entrance walk with `cut` / `levitate`, what is not modelled |
| [entrance-audit.md](entrance-audit.md) | Empirical `snes9x2005-wasm` + static audit of all 395 extracted entrances/exits (stuck landings, missing `prepBytes`, music bugs) |
| [../plans/door-randomizer.md](../plans/door-randomizer.md) | Architectural design: `PREPARE_ROOM_CHANGE_*` / `FADE_IN` decoupling, custom opcode `enter_portal`, `ENTRANCE_TABLE`, `PORTAL_SHUFFLE_TABLE`, `$8C:CE99` enter hook, and softlock hazards |
| [../scripts/block-detection.md](../scripts/block-detection.md) | How `script-model` classifies scripts and segments `room_init`, `enter`, `exit_room`, `cutscene`, etc. |
| [../../tools/script-classify/README.md](../../tools/script-classify/README.md) | CLI audit tool (`npm run script:classify`) |
| [../../tools/door-graph/README.md](../../tools/door-graph/README.md) | World Map & Door Graph dumper / standalone HTML visualizer (`npm run door:graph`) |
| [../../tools/door-randomizer/README.md](../../tools/door-randomizer/README.md) | Door Exit Extractor & Chaos Mode patcher (`npm run door:rando`); the code is [src/games/evermore/door-randomizer/](../../src/games/evermore/door-randomizer/README.md) |
| [../../src/games/evermore/world-tab/README.md](../../src/games/evermore/world-tab/README.md) | Visual **🌐 World** tab inside the VS Code Memory Radar panel |

## Quick Audit

```sh
npm run build:ts
npm run script:classify -- --doors-only
npm run script:classify -- --room 04,18,25,33,7b,0d --blocks
npm run door:graph -- --markdown
npm run door:graph -- --json out/door-graph.json --html out/door-graph.html
npm run door:rando -- --chaos --seed 42 --report out/door-randomizer/report.md --spoiler out/door-randomizer/spoiler.json
```
