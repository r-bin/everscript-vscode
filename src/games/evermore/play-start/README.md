# play-start — what every Evermore build menu offers

Every Evermore button that builds a ROM (Party, World, Dark Forest, the map editor with its Mana and Terranigma
conversions) opens the same popup (`core/webview/ui/export-button.ts`): what to make, where the game starts, and the
extras. This folder is the Evermore side of that popup.

| File | What |
|---|---|
| `menu.ts` | The starts and the extras (`PLAY_MENU`) and how a page's message is read back (`playPick`). No imports: page bundles use it (`tools/bundle-pages.mts` `play-menu` for the map editor's plain-JS page). |
| `index.ts` | The ROM side, pure: `writeStart`, `letStartSkipIntro`, `addCheatMenu`, `addHolds`, `addGod`, and `applyPlay`, which does what a pick asks. |
| `asar.ts` | Node: the Asar export's Evermore side, names for addresses from `knowledge/routines` (`evermoreAsar`, `extrasText`). Builders tell their pieces (`notePiece`): `asar-export` skill. |
| `headers.ts`, `asar/` | The Asar headers every Evermore patch includes and every builder assembles against (`evermoreHeader`): `evermore-ram.asm` (WRAM words, direct-page arguments, record structs), `evermore.asm` (ROM layout, tables, values, bits), `evermore-script.asm` (script command macros), after the platform's `snes.asm`. |
| `script.ts` | Event-script commands as bytes and as the macro line the export shows (`writeWord`, `loadMap`, `end`, ...). |
| `host.ts` | Node: reads the cheat menu, `holds.asm`, `god.asm` and `start_alchemy.asm` and resolves their names; `withPlayMenu(rom, msg)` is what a host calls. |
| `holds.asm` | The held extras, set again every field frame. |
| `god.asm` | God mode: the cheat menu's fill once a game. |
| `start_alchemy.asm` | The Start button: the alchemists' selection for the character that pressed Start. |
| `cheat-menu/code/cheat_menu.asm` | The cheat menu (docs/open-evermore/cheat-menu.md), also an Open Evermore demo. |

## Starts
A start replaces the intro's first script ($92:E0CA, room `0x61`'s enter script, 739 bytes to its return at $92:E3AC:
`writeStart` throws and the export `warnpc`s past `SCRIPT_INTRO_END`) with `load_map`. Before it: what the tab hands
out (Party: its test kit, the export's `!TEST_KIT`, then the act's Dog form). Brian's room (`0x15`) has no enter script
in the game, so it gets one behind the start (unfreeze, fade in; the export's `!BRIAN_ENTER`). Counts and ring slots are
written a byte each (`write_byte`, opcode $14), not packed into words. *Vanilla* (first and the default start) writes nothing: a new game, or the room the tab's own build
starts in (Dark Forest: the save-point room).
*Blimp's cave, outside* (act 2) is Crustacia's east shore (`0x4F`) at its west entrance (1, 75), in the room's
Dog-unavailable version: the start sets `$2261` bit 0 (`set_flag`), then does what the game's own door from Crustacia's
outside does (`0x68` step-on 11, `$94:EBFD`): `call_id($1D)` (east exit into a west entrance), `load_map($4F, 1, 75)`.
Facts behind it (2026-12-21, our emulator):
- The enter script (`$95:BABF`) with *Dog unavailable* parks the Dog at tile (1, 1), the top-left corner, freezes him
  and unfreezes the Boy (`$95:BBFC`): the variant the Rooms tab shows as "Dog unavailable".
- Without `call_id($1D)` (IN_ANIMATION clear) the room teleports the party to (27, 75) instead (`$95:BAC9`), and the
  Dog-unavailable path's `call_id(FADE_IN)` walks the Boy one step by a stale `TRANSITION_ENTER_DIRECTION` (`$238F`)
  and holds him. With it he walks in east from x 8 to 56 and is free.
- That door clears *Dog unavailable* when the Dog sleeps at its spot (`DOG_SLEEP_SPOT`): the game never walks in here
  without the Dog. A level-1 Boy alone dies to the shore's first enemy in about 4 s: pick God mode or Invincible.

*West of Crustacia* (act 2) is room `0x07` at its east entrance (68, 68), as the door from Crustacia's outside does it
(`$94:EC13`): `call_id($19)`, `load_map($07, 68, 68)`. The Dog is with the Boy; the broken bridge is just west.

## Extras
Every extra is off until picked (no cheat by default); the button keeps the last choices per tab.
`applyPlay` builds a copy: the World tab keeps its seed's ROM and builds from it again for each Play.

- **Cheat menu**: hold L and R in the field. In the last bank of a 4th MB, $FF:0000, called from the field loop
  ($8E:E543 `jsl per_frame_field_tick` becomes `jsl cheat_menu_hook`).
- **Start skips the intro**: the game lets Start skip the 1965 intro only when a save exists. At power-on
  `main_loop_entry` sets `$22EA` bit `0x04` when no slot is valid; room `0x31`'s enter script arms the skip (bit `0x08`
  on, bit `0x20` off) only when that bit is clear (`if (<0x22ea, 0x04>) goto $92:E4BD` at $92:E4AB), and
  `per_frame_field_tick` turns a held Start into bit `0x20` while bit `0x08` is set ($8E:E42A). The patch sets that
  jump's distance to 0. Checked in the emulator: Start then leads to the name entry, as with a save
  (`tests/debugger/play-start.test.mts`). Facts: knowledge `wram/GAMEPLAY_FLAGS_22EA.md`.
- **Jaguar Ring**: `$2262` bit `$02`, which the run step tests at $90:82AB (without it the Boy walks), held by
  `holds.asm` like the extras below, so it works from every start, Vanilla included.
- **Invincible**, **No clip**, **Atlas glitch** (off): `holds.asm`, at $FF:F000, chained before whatever the field
  loop calls (the cheat menu's hook or the tick). It sets, for the Boy ($7E:4E89) and the Dog ($7E:4F37): `+$10`
  bit `$02` (invincible), `+$11` bit `$04` (no clip), and for the Atlas glitch the stat words `$0A3F/$0A41`,
  `$0A89/$0A8B`, `+$A0/+$A2` = `$EFFF` with `+$14` bit `$08` — the same holds as the emulator's CHEATS
  (`emulator/webview/bottom-bar/01b-cheats.js`). Every frame, because the game rebuilds them.
- **Hold L: no clip** (asked for 2026-12-27): also `holds.asm`. L on either pad sets `+$10` bit `$0400` on the Boy and the Dog;
  letting go clears it for each one L had given it to (`NO_CLIP_BY_L`, `$7E:AFF0`, a bit each), so a script's own no clip (opcode `$A9`,
  selector `$20`) stays (one set after L gave it goes with L). Nothing is set or cleared on a character a script holds; the other one is free of that. Let go inside a wall and the character
  is stuck there until L is held again. With the cheat menu picked too, L and R still open it.
- **God mode** (asked for 2026-12-17): every weapon owned at level 3, all 35 formulas known at level 9, every
  ingredient, item, armour piece and trade good at its top, the 14 charms (not the 6 key items: story flags), 666,666
  of each money, the Boy and the Dog at level 99 with full HP, and the Dog's attack level 3 (`$0B07` = `$0300`, charge
  maximum `$0A9C` = `$0C00`, as its level-up at $8F:97C0 writes them). `god.asm` at $FF:F800, chained like the holds,
  calls `cheat_god_mode` in `cheat_menu.asm`, which sets each category through the menu's own load and store (the same
  as X on every page). It runs while the Boy is below level 99, so once a game: a new game or an older save; spent
  money stays spent. Without the cheat menu picked, the menu's code is written without its L+R hook. Checked:
  `tests/debugger/play-start.test.mts` (Brian's room; the Vanilla start fills during the intro, which then adds its
  own 300 talons).

## Start button
A group of its own in the popup (an extra with a `group`, `core/webview/ui/export-button.ts`). In the game Start does
nothing in the field.
- **Alchemy selection** (asked for 2026-12-21): (it wins over the Party tab's *Start takes the camera*) Start in the field opens the alchemists' formula selection (script
  opcode $63, `select_alchemy()`, the screen an alchemist's talk opens) for the character whose player pressed it.
  `start_alchemy.asm` at $FF:FC00 hooks the entry of both characters' control code (`player_human_control_boy` $8F:CD88,
  `_dog` $8F:CECC), which the game runs only for a character a player steers, with that player's pad in `PAD_UNUSED`
  (the two-player patch's `drive_who` sets it): never for the AI, never while a script holds the character. A new Start
  press is used up and starts a two-command script (`select_alchemy`, `end`) in the same bank, bound to the presser
  (`ScriptSlot.entity`, as a room's enter script is bound to the leader): `script_allocate_slot` with a packed pointer
  (bank `$92 + p >> 15`, address `$8000 | p & $7FFF`), then `script_queue_thread`. With two players the allocator's
  `slot_new` gives the script to the player whose pad acts, so the menu answers that player only and, with two boys, holds
  his ring (`OWN_ALCHEMY_RING`). Checked (our snes9x core): one player in `tests/debugger/play-start.test.mts`; two boys
  in `tests/debugger/party/own-ring.test.mts`: player 2's Start opens on his empty ring, a formula on the first boy's ring is
  refused, others go on his, player 1's B does nothing meanwhile, player 1's Start opens on the first boy's ring.
  Limits (the export's): each press takes a script slot until the screen closes; both players pressing in the same
  frame get two screens, player 2's then player 1's (checked); Start during a door fade, a scene, a boss fight or on
  the Windwalker is not checked. asar-reviewer 2026-12-21: 11/14, values 3/10 before its fixes (names, test Start
  first, Limits); still open: the hooks' `was:` lines by name (the export prints `bit #imm` as bytes), a
  `%start_script(label)` macro in evermore-script.asm for code that starts a script.
