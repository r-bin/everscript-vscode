# platform/ — game-neutral machinery

SNES facts and tools that know no game. Rules: [AGENTS.md](AGENTS.md). Design:
`docs/architecture/multi-game.md` §2.

| Path | What |
|---|---|
| `games.ts` | The game registry: `registerGame`, `listGames`, `gameById`, `baseVariant`; the descriptor type |
| `roms/header.ts` | The cartridge header: where it is (LoROM / HiROM / ExHiROM), title, map mode, region, vectors |
| `roms/identify.ts` | Game + variant of a ROM file: SHA-1, then header, then the game's derived-ROM marker |
| `roms/library.ts` | The ROM library (`roms.json` in global storage): add, select, base per game, `romFor` |
| `snes/hirom.ts` | HiROM bus address ↔ file offset, little-endian reads |
| `snes/io-registers.ts` | Hardware register names by address (`INIDISP`, `A1T3L`): PPU, APU ports, WRAM port, CPU, DMA |
| `snes/opcodes-65816.ts` | The 65816 opcode matrix (mnemonic, mode, length, flow) |
| `snes/asar-patch.ts` | The readable Asar export: header, settings, one `if` section per feature, names.asm. 367 lines: one function lays out one file, and its parts share the patch's names, places and settings; the per-piece text is in `asar-pieces.ts` |
| `snes/asar-pieces.ts`, `snes/asar/hirom.asm` | Rows, hook instructions and comments for it; the HiROM include every export that grows the ROM ships |
| `snes/patch-journal.ts` | What a build tells while it runs: `journaled`, `inFeature`, `notePiece`, `assembleTold`, `asarConstants` |
| `crc32.ts`, `png.ts`, `zip.ts` | CRC-32, an RGBA PNG encoder, a small zip reader/writer |
| `ips.ts` | IPS patches: `ipsDiff` (write), `parseIps` / `applyIps` (read) |
| `source-dir.ts` | `sourceDir(__dirname)`: a compiled module's folder in `src/` (TS runs from `dist/`; the files it reads beside it stay in `src/`) |
| `cdl/` | The CDL engine: library, xrefs, disassembly, Asar / Mesen / recomp exports ([README](cdl/README.md)) |
| `tas/` | The `.evsmv` movie format (`movie.ts`) and replay verification (`verify.ts`) |
| `index.ts` | What JS callers get from `dist/platform` |

TypeScript is built to `dist/platform/` (`npm run build:ts`); the CDL and TAS files are still JS.
