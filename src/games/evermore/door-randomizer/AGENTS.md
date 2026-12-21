# src/games/evermore/door-randomizer — agent rules

Kind: **library** (see `/AI_ARCHITECTURE_GUIDE.md` §2). What the folder does: [README.md](README.md).

## Owns
- The door randomizer: extraction, 4th-MB relocation, chaos wiring, verification, report, and the
  seed view the World tab draws. The rules each arrival follows (hygiene, fixes, exclusions) belong to
  `../script-model` (door-contract, door-fixes, door-exclusions); this folder only encodes them.

## Dependencies
- `../script-vm`, `../script-model`, `../variant-resolver`, `../derived`, `platform/snes/`. Rule
  `door-randomizer-is-a-library` in `.depcruise.js`. No VS Code, no feature folder.
- `tools/door-randomizer/{bytecode,chaos,extract}.mts` re-export the build; keep their export lists
  in step when adding an export the tools or tests use.

## Invariants
- Pure: takes the user's ROM bytes, returns a new image; never writes the input buffer.
- Byte-identical output for the same ROM, seed and options (the CLI and the World tab share it);
  after a refactor, compare a chaos seed and the vanilla extraction against the previous build.
- A connection is `proven` only by the walk's verdicts (`proveConnection`): a fix counts only for the
  plan the fix test ran, as in `doorCompat`.
- `seed-types.ts` imports nothing but graph types (the webview typecheck follows imports).

## Tests
- `tests/door-randomizer/door-randomizer.test.mts` (unit: encoders, wiring, fixes, proof), `evermizer.test.mts`
  (unit: spoiler log, ROM header, guard; a made-up log: never check in a real one),
  `door-randomizer-rom.test.mts` (ROM), `tests/memory/world-tab.test.mts` (DOM: Generate, Play).
