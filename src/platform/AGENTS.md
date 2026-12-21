# src/platform — agent rules

Kind: **platform** — knows SNES hardware and our machinery, no game (docs/architecture/multi-game.md §2).

## Owns
- `games.ts`: the game registry (`registerGame`, `listGames`, `baseVariant`) and the descriptor type.
- `roms/header.ts`: finding and reading the cartridge header (LoROM / HiROM / ExHiROM, PAL regions, native
  vectors); the one header reader (the CDL ROM map uses it too).
- `roms/identify.ts`: game + variant from header and SHA-1; derived ROMs through the game's marker.
- `snes/opcodes-65816.ts`: the 65816 opcode matrix (mnemonic, mode, length, flow); `tools/gen-cdl-optable.js`
  generates the core's C table from it. `snes/asm65816.ts`: the assembler for the Asar syntax `cdl/disasm.ts` prints
  (Open Evermore's code kind).
- `cdl/`: the CDL engine (library, xrefs, disassembly, Asar / Mesen / recomp exports) — JS until cleanup
  5.5; a game's seeds come in as `gameRegions`, the VS Code side is `src/core/emulator/cdl/host.ts`.
- `tas/`: movie format and verification (`movie.ts`, `verify.ts`); `zip.ts`.
- `crc32.ts`, `png.ts`, `ips.ts`, `bps.ts`: CRC-32, the RGBA PNG encoder, the IPS patch format and the BPS reader, one copy each.
- `snes/hirom.ts`: HiROM bus → file offset and little-endian reads, the one copy (cleanup 5.1).
- `snes/cpu65816.ts` + `snes/snes-bus.ts`: a 65816 interpreter (native mode, no interrupts, traps) and a
  minimal HiROM bus (WRAM, VRAM/CGRAM ports, DMA, multiply/divide, PPU register shadows) that games run
  their own routines on (Mana animation, Terranigma room loading). `cpu65816.ts` is one table-like switch
  over the 256 opcodes: splitting it would scatter one instruction set over files.
- `patches/`: combining patches made for one ROM (collisions, Autocorrect moves, merge + checksum); not in `index.ts`.
- `roms/library.ts`: the ROM library file (paths only), selected ROM, base ROM per game, `romFor`.

## Dependencies
- Node built-ins only; nothing outside `platform/` (rule `platform-stands-alone`), never `vscode`:
  the same code runs in the extension, the MCP server, tests and node tools.

## Invariants
- New code is strict TypeScript (`cdl/asar-kit/` is copied into exports as it is), built to `dist/platform` by `npm run build:ts`; JS callers require `dist/`.
- No game name, title, hash or address in this folder. A game's facts live in its descriptor.
- The library stores paths, never ROM bytes or copies.

## Tests
- Identification and the library run in every test that finds a ROM through `dist/games` `romPath()`.
