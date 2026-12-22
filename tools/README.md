# tools/ — node tools and the repo checks

Node 26 runs the `.mts` files directly. Tools find a ROM through the ROM library (`rom.js`,
`npm run roms`), never a path or environment variable.

| Path | What | Run |
|---|---|---|
| `test.mts` | Runs test tiers (`tests/tiers.json`) | `npm test`, `npm run test:{rom,dom,emulator,all}` |
| `check-legal.mts` | No game data, other projects' code or home paths (tree, staged, history) | `npm run check:legal` |
| `check-knowledge.mts` | Every address in code has a knowledge entry; coverage of the CDL | `npm run check:knowledge` |
| `check-ai-context.mts` | AI files within budget; no broken links in any Markdown | `npm run check:ai-context` |
| `check-ui.mts` | UI debt ratchet (raw hex, `!important`, `<10px` fonts, inline `style=`, command lint) | `npm run check:ui` |
| `patch-collisions/` | Bytes two patches (IPS, BPS, Asar, built ROMs) both write, each applied alone to the clean ROM (goal 0); `--autocorrect` moves extension code apart by whole banks, `--out --fixchecksum` merges ([skill](../.agents/skills/patch-collisions/SKILL.md)) | `npm run patch:collisions -- <rom> <patch>...` |
| `asar/export-two-players.mts` | The Party tab's two-player Vanilla export to `out/asar/two-players`, for the `asar-reviewer` | `npm run export:2p` |
| `ui/shoot.mts` | Captures Dark, Light, and No-ROM webview screenshots outside the repo ([README](ui/README.md)) | `node tools/ui/shoot.mts --out <dir>` |
| `*.baseline.json`, `*.allow.json` | Known findings of the checks; they only shrink | `--baseline` on each check |
| `roms.js`, `rom.js` | The ROM library from the command line; how tools find a ROM | `npm run roms` |
| `heat/` | Read the SoC temperature without sudo; run a command held at a die temperature (pause/resume its process group) ([README](heat/README.md)) | `npm run heat`, `npm run govern -- <cmd>` |
| `derived-marker.js` | Marks a built ROM as derived from the base ROM | used by the builders |
| `recomp/` | The static recompilation ([README](recomp/README.md)) | `npm run recomp` |
| `ghidra/` | Generates Ghidra / REA seed TSV and M/X context from CDL export | `npm run ghidra:seeds` |
| `exhirom/` | Evermore as an 8 MB ExHiROM and its proof ([README](exhirom/README.md)) | `npm run exhirom` |
| `open-evermore/` | Explode the ROM into a folder of named parts, implode it back in any layout with validation, prove the layout plays the same ([README](open-evermore/README.md), [docs](../docs/open-evermore/README.md)) | `node tools/open-evermore/open-evermore.mts explode\|implode\|prove` |
| `2p/compare.mts` | Plays one input script on vanilla and the two-player ROM and compares WRAM and pictures at game events (room, text, ring, HP), in our core or MesenCE; options at its top | `npm run govern -- -- node tools/2p/compare.mts --pair a` |
| `skins/` | Export a character's frames (the Boy's by default) as sprite sheets with a boundaries layer; import the painted sheets back into an Open Evermore tree and build the ROM ([docs](../docs/open-evermore/skins.md)) | `node tools/skins/skins.mts export\|import` |
| `renderer/` | Prototype: a room as a 3D model, drawn from any angle to `out/renderer/` ([docs](../docs/renderer/README.md)) | `node tools/renderer/render.mts [--open 0,1,2]` |
| `table-hack/` | Content tables moved into the 4th MB and the proof ([README](table-hack/README.md)) | `npm run table-hack` |
| `cdl/` | Replay a movie headless on our core, with the CDL recorder | `node tools/cdl/replay.js` |
| `playbacks/` | Record the vanilla attract loop as a sample playback | `node tools/playbacks/record-attract.js` |
| `simulation/` | Sweep every room with the simulation; trace the real scheduler; exit cut-offs | `node tools/simulation/*.js` |
| `script-classify/` | Infer script reasons, decompose door transitions, and audit enter invariants ([README](script-classify/README.md)) | `npm run script:classify` |
| `door-graph/` | Dump all 127 rooms, exits, entrances, 1:1 pairs, and cutscene chains as JSON / Markdown / interactive HTML ([README](door-graph/README.md)) | `npm run door:graph` |
| `door-randomizer/` | Extract randomisable door exits to the 4th MB extension (`0x22` → `0x29 u24 0x00`) and shuffle symmetrically in Chaos Mode ([README](door-randomizer/README.md)) | `npm run door:rando` |
| `evermizer-logic/` | For one Evermizer seed (its spoiler log and ROM): where each item is, and from which entrance of its room it is reached free, with a grass-cutting weapon or with Levitate — the room matrices for a door shuffle that keeps the seed beatable ([README](evermizer-logic/README.md)) | `npm run evermizer:access -- <log> <rom>` |
| `routes/` | Play an enemy killing the Boy in the real game many times: the check of the Routes tab's fight model | `node tools/routes/fight-in-game.mts --trials 80` |
| `mana/` | Compare a Mana map's picture / step events with the running game; find a map by picture | `node tools/mana/*.js` |
| `variants/` | Find table addresses in other Evermore releases (the scans: `variant-scans.js`) | `node tools/variants/analyze-variant.js` |
| `auto-decompile.js` | The autonomous decompilation loop: runs "continue the decompilation" (`decomp-curator`) with parallel agents until the quota or `docs/disassembly/PROGRESS.md` is done | `node tools/auto-decompile.js --concurrency 3` |
| `gen-cdl-optable.js` | Writes the core's `cdl-optable.h` from the opcode matrix | after changing the matrix |
| `gen-sound-animations.js` | Writes `localizations/data/sound-animations.json` | after changing the animation catalogue |
| `measure-collision.js` | How well a tile predicts its collision (the editor's suggestion) | `npm run check:collision` |
| `build_snes_core.sh` | Builds the snes9x cores with Emscripten | `npm run build:cores` |
| `unnamed-script-resources.mts` | Extracts calls, memory, flags, animations, sounds, and music without localized names/enums | `npm run report:unnamed-resources` |
