---
name: door-randomizer-tools
description: Use to run, debug, and verify the Evermore door randomizer CLI (tools/door-randomizer), world graph dumper, and script classifier.
---

# Door Randomizer Tools

Workflow for extracting door exits, generating Chaos Mode ROMs, inspecting the world graph, and verifying patched builds.

## 1. Prerequisites

- Run `npm run build:ts` before running tools directly with `node` (the `npm run door:*` and `npm run script:classify` scripts build automatically).
- ROM selection comes from the ROM library (`npm run roms`, `games-and-roms` skill), or an explicit ROM path argument. Output ROMs belong under `out/` (gitignored, never staged).

## 2. Commands

```sh
# Extract all randomisable doors to 0x318000 ($B1:8000) with vanilla wiring
npm run door:rando

# Extract to a custom 4th-MB extension offset (file offset or $Bx:8000 bus address)
npm run door:rando -- --offset 0x338000 --out out/door-randomizer/ext-338000.sfc

# Chaos Mode: symmetric 2-way shuffle + one-way shuffle + cross-act invariant hygiene
npm run door:rando -- --chaos --seed 42 --report out/door-randomizer/report.md --spoiler out/door-randomizer/spoiler.json

# Filter pool (all | coupled | clean) or specific source rooms, or validate without writing a ROM
npm run door:rando -- --chaos --seed random --pool coupled --dry-run
npm run door:rando -- --room 33,34,25,51 --report out/door-randomizer/subset.md

# Test the chaos fixes (minutes; governed): untested plans only, results into door-walk.json for the World tab
npm run door:test-fixes

# Inspect the World Graph & script block segmentation
npm run door:graph -- --markdown
npm run door:graph -- --json out/door-graph.json --html out/door-graph.html
npm run script:classify -- --doors-only
```

## 3. Reading Reports & Verifying Outputs

- **Built-in post-patch check:** `runDoorRandomizer` (`tools/door-randomizer/extract.mts`) automatically re-opens the patched 4 MB ROM with `ScriptRom`, decodes every patched `0x29`/`0x00` call site, walks every extension script to verify it reaches its expected `0x22 load_map`, checks trigger reachability, validates the SNES checksum, and asserts 2-way symmetry in `--chaos` mode.
- **Report (`--report`):** Lists extension range, bank/OOB skips, extracted vs skipped door counts (e.g., `shared_with_excluded`, `shared_load_map_subroutine`, `non_relocatable_instruction`), checksum validity, and the Chaos spoiler table.
- **Spoiler (`--spoiler`):** JSON containing `coupledPairs`, `oneWayLinks`, `spoiler` entries, `allocations`, and `skipped`.
- **In-game testing:** Open the patched `.sfc` in the built-in emulator or MesenCE (`reference-emulators` skill). Derived builds carry an `EVSX` `'door-randomizer'` marker at `0x310000` so the extension keeps address features active.

## 4. Tests

```sh
node tests/door-randomizer/door-randomizer.test.mts      # unit tier (synthetic 3 MB ROM)
node tests/door-randomizer/door-randomizer-rom.test.mts  # rom tier (full US ROM, skips if absent)
```
