# src/games/evermore/play-start — agent rules

Kind: **library** (see `/AI_ARCHITECTURE_GUIDE.md` §2). What the folder does: [README.md](README.md).

## Owns
- What a built Evermore ROM starts with: the starts, the intro skip, the cheat menu, the held extras, God mode, the Start button; the menu they are offered in (`PLAY_MENU`).
- The Asar export's Evermore side (`asar.ts`) and its headers (`headers.ts`, `asar/*.asm`): the names every Evermore patch includes and every tab assembles against.

## Dependencies
- `platform/` only (`snes/asm65816`, the HiROM helpers). `menu.ts` imports nothing: pages bundle it.
- Used by the Party, World and Dark Forest hosts and the map editor host (`rooms/editor-host-rom.ts`), each through `withPlayMenu` or `applyPlay`.

## Invariants
- Every Evermore build button offers `PLAY_MENU` and calls `withPlayMenu` (or `applyPlay` with its prelude): a new extra goes in `menu.ts`, `applyPlay` and the README, never into one tab.
- Vanilla start with every extra off leaves the ROM byte for byte (the cheat menu and the holds only add a 4th MB).
- Each patch checks the bytes it replaces (`patch`); added code lives in the 4th MB's last bank: the cheat menu from $FF:0000, `holds.asm` from $FF:F000, `god.asm` from $FF:F800, `start_alchemy.asm` from $FF:FC00 (its script must stay in the bank's upper half).
- `holds.asm` and `god.asm` end in `play_holds_next` / `play_god_next`, the routine the field loop called before: keep them chainable.
- Each extra is built inside `inFeature` (one switch of the Asar export); `asar/*.asm` change only with the TS constants they mirror, and a name moved there must leave every build byte-identical (`tests/tools/evermore-asar-header.test.mts`). Skill: `asar-export`.

## Tests
- `tests/debugger/play-start.test.mts` — emulator: the intro skip, the Jaguar Ring, the held extras (no clip through a jungle wall) with the cheat menu behind them, God mode without the cheat menu, the Start button's alchemy selection. `tests/debugger/party/own-ring.test.mts`: the same for player 2 with two boys.
- `tests/memory/party-rom.test.mts` — the intro-skip bytes; `tests/memory/party-tab.test.mts` — the popup.
