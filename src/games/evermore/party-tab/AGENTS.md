# src/games/evermore/party-tab — agent rules

Kind: **feature** (see `/AI_ARCHITECTURE_GUIDE.md` §2). What the folder does: [README.md](README.md).

## Owns
- The radar panel's **Party** tab: the setup model, its notes, the `party*` messages, the pane and `webview/`.

## Dependencies
- Libraries only: `../maps`, `../localizations`, `../play-start` (the build menu's starts and extras). `.depcruise.js` rule `party-tab-no-features`.
- The character list, the Dog-form pictures and the ROM palette list (`listPalettes`, all from `../sprites`), storage and the ROM's delivery are injected by `radar-open.ts`.

## State owned
- `host.ts`: `_cache` (pictures for one ROM buffer). The setup: the extension's global storage, key `everscript.partySetup`.
- `webview/party-tab.dom.ts`: `v` (setup, selection, act, page, search) and `undo`.

## Invariants
- 1P and 2P feel and look the same, two boys share no progress: goal, values and open work in `docs/2p/plan.md`.
- `model/rom.ts` writes tables and constants in place and checks what it replaces. Its only new code is `boy-body.asm` and `two-players.asm`, in ROM no recording reads (`model/patch.ts`);
  never take a `BANK*_PAD_*` knowledge entry as free space without checking the CDL (many are live code). What it leaves out is
  said by a note with `play: false`: change `rom.ts` and `assess.ts` together.
- `two-players.asm`: no reader of the pad changes; code that acts for somebody switches `Two.ctx` and puts it back. A new hook goes into
  `HOOK_GROUPS` (with the bytes it replaces, under the goal it serves, and in words: why here, when, what the game did, what now)
  and into `docs/2p/two-player-mode.md`. Nothing from other two-player patches (rule 1).
  Code not every setup runs is a part (`if !NAME` block, `PARTS`/`partsOf`, its hooks marked); a core feature a reader may turn off is a switch
  (`SWITCHES`): the Vanilla rule set builds the core and the switches, and its Asar export lets each be turned off.
- Rule sets (`withRuleSet`, `settledRuleSet`) are non-locking presets + derived status: Vanilla resets to minimal 2P rules (Select toggles each player's character and the AI; Start does nothing, no hold, no swap), Default is Vanilla's rules plus the camera between both and Start to take it, and keeps who plays (`withRuleSet`; `baseline` measures against that), and any manual edit derives `custom` without locking or hiding controls. Custom picked by hand (`customPicked`) stays and changes nothing.
- The left bar draws `model/settings.ts` and knows no setting by name. A setting says its current effect on the page, in the player's words, never
  in a tooltip only; its texts are stacked (`effectHtml`), so changing it moves nothing. New per-boy data: an `OWN` entry plus `OWN_TEXT`, no page code.
- A stored setup is never changed silently: only a card, a role change or a switch touches `own`.
- `.pty-pane :where(button…)` stays inside `:where()`: a stronger `color: inherit` makes every picked label unreadable in the light theme.
- A Boy's body: one for all acts while `boyOneBody` (default), else per act; set it only through `setMemberForm` / `withBoyOneBody`.
- Character & Palette picking reuse `core/webview/ui/character-picker.*` (`UiCharacterPicker`, sorted strictly by character index, permanent `refresh` reset) and `core/webview/ui/palette-picker.*` (`UiPalettePicker`, Boy's 11 editable + 4 locked swatches, `refresh` reset).
- Stage backdrops (`scenes.ts`) read `soe://rom/assets/maps/<id>/animation.gif` via injected `readVfs` in `radar-open.ts` (never importing `../resources/`). Fixed `76px` board tracks, `Build Summary` `ⓘ`, and floating auto-dismissing export toast prevent layout jumps.
- Each checkbox's writes run inside `inFeature` (`FEATURES` in `model/rom.ts`): one switch of the Asar export. The .asm files take shared names (BOY, DOG, LEADER) from `play-start/asar/evermore.asm` (`PartyAsm.shared`), never their own copy.
- `boy-body.asm` changes pictures and colors and adds the slide of the body's attack, never an animation script or a record: a body without a slide plays exactly as the Boy.
- The vanilla setup with the Vanilla start and no extras builds the vanilla ROM byte for byte.
- A build never changes the ROM it is given: the host passes its cached ROM, a Node `Buffer`, whose `slice()` is a view, so `buildPartyRom` copies it first (a two-boys build once wrote its bodies into the cache, and every later build kept them).
- `model/` has no ROM, DOM or Node dependency: the page bundles it.
- A stored setup is only ever read through `readSetup`; a new field needs its default there.
- Notes repeat what `docs/2p/` and the knowledge entries found. When those change, change `assess.ts`; never add a claim only here.
- Creatures are named by the ROM at runtime; presets hold record ids.

Working on it: the `party-tab` skill.

## Tests
- `tests/memory/party-setup.test.mts` — unit: presets, reading a stored setup, notes, the host without a ROM.
- `tests/memory/party-rom.test.mts` — ROM: what is written where. `tests/memory/party-combinations.test.mts` — every combination of parts and switches assembles. `tests/debugger/party/` — emulator, a file per topic on `harness.mts`: the starts, a creature Dog, the Boy's colors, buttons and rings, two players.
- `tests/memory/party-tab.test.mts` — DOM, answered by the real host. `PARTY_TAB_SHOT=<dir outside the repo>` saves screenshots.
