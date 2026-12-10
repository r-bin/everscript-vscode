# src/games/evermore/party-tab — agent rules

Kind: **feature** (see `/AI_ARCHITECTURE_GUIDE.md` §2). What the folder does: [README.md](README.md).

## Owns
- The radar panel's **Party** tab: the setup model, its notes, the `party*` messages, the pane and `webview/`.

## Dependencies
- Libraries only: `../maps`, `../localizations`. `.depcruise.js` rule `party-tab-no-features`.
- The character list and the Dog-form pictures (both from `../sprites`), storage, clipboard and the ROM's delivery are injected by `radar-open.ts`.

## State owned
- `host.ts`: `_cache` (pictures for one ROM buffer). The setup: the extension's global storage, key `everscript.partySetup`.
- `webview/party-tab.dom.ts`: `v` (setup, selection, act, page, search) and `undo`.

## Invariants
- `model/rom.ts` writes tables and constants in place and checks what it replaces. Its only new code is `putBoyColors`, in ROM no recording reads;
  never take a `BANK*_PAD_*` knowledge entry as free space without checking the CDL (many are live code). What it leaves out is
  said by a note with `play: false`: change `rom.ts` and `assess.ts` together.
- The vanilla setup without a start builds the vanilla ROM byte for byte.
- `model/` has no ROM, DOM or Node dependency: the page bundles it.
- A stored setup is only ever read through `readSetup`; a new field needs its default there.
- Notes repeat what `docs/2p/` and the knowledge entries found. When those change, change `assess.ts`; never add a claim only here.
- Creatures are named by the ROM at runtime; presets hold record ids.

## Tests
- `tests/memory/party-setup.test.mts` — unit: presets, reading a stored setup, notes, the host without a ROM.
- `tests/memory/party-rom.test.mts` — ROM: what is written where. `tests/debugger/party-play.test.mts` — emulator: the starts, a creature Dog, the Boy's colors, buttons and rings.
- `tests/memory/party-tab.test.mts` — DOM, answered by the real host. `PARTY_TAB_SHOT=<dir outside the repo>` saves screenshots.
