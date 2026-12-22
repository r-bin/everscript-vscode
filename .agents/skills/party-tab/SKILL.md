---
name: party-tab
description: Use when touching the Party tab (games/evermore/party-tab): the party setup, its notes, the ROM its Play button builds, the two-player mode with its loot and ring rules, or a second controller.
applyTo: "src/games/evermore/party-tab/**"
---

# Party tab

Read first: [README](../../../src/games/evermore/party-tab/README.md) (what the tab and its ROM do) and, for anything with two
players, [two-player-mode.md](../../../docs/2p/two-player-mode.md) (play, rules, hooks, memory, limits).

## The goal and the owner's values (2026-12-22, [plan.md](../../../docs/2p/plan.md))

One player and two players feel and look the same; two boys are two independent boys who share no progress.

- **Unsure what should happen? Play it in vanilla, measure, copy that**, glitches included. Pictures count as much as memory.
- One hook where the game asks; its own routines, never a copy; readable names; every feature a switch, off = the game's code.
- A toggle says what the player gets, in the player's words, on the screen, not in a tooltip.
- Nothing unasked. "Works" names the test that played it; the rest is listed as *not played* (plan §5, the matrix).

## One change, four places

A choice of the setup is one fact told four times. Change them together:

1. `model/setup.ts`: the field, its vanilla default, reading it in `readSetup` (a stored setup may be older or broken), and updating `resetForSet` and `signature` (`Vanilla` resets to minimal 2P, Boy and Dog, camera on player 1; `Default` is Vanilla's rules plus comfort (camera between both) and keeps who plays: its exact difference is a test; a default that changes needs a `version` step in `readSetup`; `Custom` derives whenever any setting differs, or is picked by hand and stays: `customPicked`, `settledRuleSet` — no setting is ever locked).
2. `model/rom.ts`, `model/boy-body.ts` or `model/two-players.ts`: what it writes. Check the bytes you replace; a changed ROM is refused.
   Tell it for the Asar export (`asar-export` skill): a hook in its group with why/when/before/after, data by its fields.
3. `model/assess.ts`: the note, with `play: true` only when step 2 builds it.
4. `model/settings.ts`: its entry (group, name, choices with their effect in the player's words, get/set, `idle`). The left bar draws it, marks it when
   changed and resets it with its group; no page code. Per-boy data: only an `OWN` entry with `OWN_TEXT` in `setup.ts`. Per-player choices live in
   `webview/party-view.dom.ts`. Two choices make a switch, three or more a row. The DOM test clicks every value: nothing may move, be cut off or be unreadable.

The vanilla setup must still build the vanilla ROM byte for byte (`party-rom.test.mts`).

## A new rule (who may do what)

Rules are `role`, `player` or `everyone` per subject (`RULES`, `PartyRules`), vanilla by default.

- `ruleTables` turns a rule into one word per character: player 1's Boy and Dog, player 2's Boy and Dog. The code only looks up;
  never branch on a rule in the `.asm`.
- Find the **one** place where the game asks the question (loot: three script operands; rings: the request word `$05A9`, and `$8E:AE59` inside an open ring).
  If there are many, the rule is not ready to build: say so in a note with `play: false`.
- The 8-cast must work under the default rules: the Dog's X calls up the Boy's menu while he casts (`PARTNER_RING`). Never close that way in.
- Who starts a menu, text or scene steers it. The one exception is X with *Partner steers*, which hands over.
- Scripts that ask the same question for another reason must keep the true answer.

## The two-player code (`two-players.asm`)

- The game's pad words `$0EC6` and `$0104` hold the pad of whoever acts (`Two.ctx`). Do not patch readers; switch `Two.ctx` with
  `set_ctx` around the code that acts, and put the old value back.
- Set `BUSY` while you change the words yourself: the NMI fires in the middle.
- Entry state: A/X/Y 16 bits, direct page 0. Know the data bank at your hook: `DB=7E` routines need `phb : pea $7E7E : plb : plb`.
- A hook must replace whole instructions and return with the registers and flags the next one reads. Count the bytes of a
  skip by hand: one too many hung the boot. To find a bad hook, take hooks out of `HOOKS` one at a time.
- The game's word for "in which step-on box" (`$2429`) is kept per character (`LATCH`); a script's turn sees its own player's.
- One script at a time per interaction: two loot or sign scripts share the words they pass on (`partner_acts`).
- The game's script allocator writes past its 20 slots when all are in use, over the formula levels: a vanilla glitch (docs/cheats.md), kept.
  **We never fix a bug the game has without two players** (owner, 2026-12-22): write it down as a glitch, and test that 2P does the same.
- Code only some setups run goes into a part: an Asar `if !NAME` block (`else`, `if !A || !B`, nesting), `PARTS` and `partsOf`,
  and the sites' fifth field. A core feature a reader may want off is a switch (`SWITCHES`, in every build). `selectBlocks` drops
  what a setup lacks and the `;;` notes (ROM and export alike); the export keeps each kept block as `if !NAME`, declared at the top
  (`noteSwitches`), so a dropped name must never be read outside its own block (an `assert` on it goes inside `if !NAME`). The
  `org` of a switched table stays outside its `if`. Settings the code reads are defines (`!JOIN_BUTTON`, `PieceSource.defines`). `party-combinations.test.mts` assembles every combination (20 s, 2 threads; `SHARDS=n`); party-rom checks the Vanilla export names no other part. A hook group is one switch or the core (`HOOK_GROUPS`): the export puts one `if` around a group whose hooks share a switch, so don't mix switches in a group. Vanilla adds nothing the owner did not ask for: player 1 the Boy, player 2 the Dog from the first field frame, Select toggles the own character and the AI (both pads), nobody ever switches characters (the game's matcher runs only for a room's Select script), no Start, no hold frames, no chime, no slot reserve (docs/2p/two-player-mode.md, Script slots).
- Never define a macro inside an `if !NAME` block: the export with that switch at 0 stops at the first use (`Emacro_param_outside_macro`). Shared macros go into evermore.asm (`%call_keeping_regs`). Our build never turns a kept part off, so check by hand: set each `!NAME = 1` of the export to 0 and run Asar.
- A struct field's `skip` takes a number: Asar refuses a name there (`.ring: skip ALCHEMY_RING_SLOTS`), our assembler does not, so only the export review finds it. Write the number and `assert` it against the name.
- An axis of `$BF`/`$C1` (the camera's goal) is what the game's filter `$90:9FC9` moves; call it as `camera_keep` does (it ends with `rts` in bank $90), never copy it. The game caps the camera's speed itself (`$242F`).
- Two boys' own things (`Second`, `second_put`): a row in `second_rows` for each thing, swapped only when the owner changes, decided per script turn (`slot_turn`) and per ring
  (`ring_open`). A menu a script opens (shop $8A, alchemist $63) runs inside its turn and needs no hook; a shop's ring even enters
  past `ring_open` ($8E:A0DE). The save ($8C:E3CB, `save_first`) must always see the first boy's. Find whether a menu runs inside the
  turn before adding a hook for it.
- The empty ROM ends at `EMPTY_ROM.end` (`model/patch.ts`): two players first, the Boy's bodies after them; new memory goes into `TWO_PLAYERS_RAM`, the `.asm` header and
  [unused-wram.md](../../../docs/unused-wram.md). Two boys with every *Own* toggle no longer fit: `buildPartyRom` then puts the two-player code into the 4th MB (`withFourthMb`, `$F0:0000`).
  It runs from any bank only while it reads its own tables with `lda.l` and never sets DB to its own bank: keep it so.
- One weapon in hand (`WEAPON`) per boy: `Second.weapon` is the second's, read by the weapons ring in its three places and chosen in `ring_pick`
  (two-player-mode.md, *Each boy's own weapon*). A ring with `RING_FLAGS` bit 1 confirms in two steps: the first B marks `RING_PICKED`, Y clears it.
- Derive everything from the game. Never read or copy the older two-player patches (`AGENTS.md` §0.1).

## Second controller in the built-in emulator

`core/emulator/gamepad.ts` knows no game: Party Play passes `pads: 2` (`deliver` → `openEmulatorPanel` → `loadRom`), which switches it on; EMULATION > *Second
controller* does it by hand. The ROM carries no marker (an export must hold only what the patch asked for). Two gamepads: the first is player 1's. One: it is player 2's, player 1 has the keyboard. None:
player 2 has I J K L, N M B H, U O, Y, P. Recordings keep it as `P|` lines (`platform/tas/movie.ts`).

## Testing

| What | Command |
|---|---|
| Setup, notes, ROM bytes | `node --test tests/memory/party-setup.test.mts tests/memory/party-rom.test.mts` |
| Play, by topic: `tests/debugger/party/<topic>.test.mts` on one shared bench, `harness.mts` (boot a setup, both pads, WRAM, pictures, a routine on the interpreter) | One: `node tests/debugger/party/loot.test.mts` (2–8 s). All: `npm run govern -- -- node tools/test.mts --jobs 2 tests/debugger/party/` (21 s) |
| Does it feel like vanilla: one input script on both ROMs, compared at game events (WRAM and pictures) | `npm run govern -- -- node tools/2p/compare.mts --pair a --scripts walk,heal` (5 s a script; verdicts with `--emulator mesen`). New behaviour: add a script in `tools/2p/scripts.mts` |
| Nobody joined, a whole run from power-on: a MesenCE movie on both ROMs, with a one-frame-late vanilla as the control | `npm run govern -- -- node tools/2p/replay.mts [<movie.mmo>]` |
| The patch, judged (after any change that moves its asm) | `npm run export:2p`, then a fresh `asar-reviewer` on `out/asar/two-players`; under 10/10 is not done (`asar-export` skill). Code only a part has: `npm run export:2p -- out/asar/two-boys --preset boys` (any preset id) |
| The Vanilla export's switches, each off, applied by Asar and played | `npm run govern -- -- node tests/debugger/party-switches.test.mts` (20 s) |
| The build menu's starts and extras (`play-start`: intro skip, Jaguar Ring, holds) | `npm run govern -- -- node tests/debugger/play-start.test.mts` (10 s) |
| The tab, with pictures | `PARTY_TAB_SHOT=<dir outside the repo> node tests/memory/party-tab.test.mts` |
| The emulator's second controller | `node tests/debugger/second-pad.test.mts` |

- Run `npm run build:ts` first; tests read `dist/`.
- Player 2 is in from the first field frame: a test's boot must let pad 2 go (a button left held walks the Dog). Player 1 on the Dog is a setup (`members` reversed: `FIRST_IS_DOG`), not a Select.
- In a script test, place characters by writing `+$1A`/`+$1C` of `$7E:4E89` (Boy) and `$7E:4F37` (Dog), the camera's character first, and
  wait for the camera: with `leash` a player off screen is walked back by the AI and ignores its pad.
- The build menu is shared (`../play-start`): a new start or extra goes there, never into this tab. Without a pick `buildPartyRom` starts in the act's own room (what the party tests use).
- Any change of cycles in the patch moves the engine's spare-time work, so a walk can end on a wall a few pixels off. The AI
  follows only once its leader is about 100 px away: walk paths that clear that with room to spare (party/field, Select hands over).
- A Play start's "no damage" bit hides the party from Heal and Cure: clear `$0002` in `+$10` of both to test them.
- In a test, a ring is open while `Two.ctx` is a player (`ring_open`); bit 15 of `RING_REQUESTS` stays set after it closes. Find the weapons ring by its buffer in
  dp `$95` (`$07A4`), its cursor at buffer `+2`, the item ids from `+4`.
- Our snes9x core does not stop at a crash. Break on `$8C:E8BC`, `$80:885E`, `$80:885F`, or repeat it in MesenCE, which needs its
  second pad switched on (`reference-emulators` skill).
