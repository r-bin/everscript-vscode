---
name: party-tab
description: "Use when touching the Party tab (games/evermore/party-tab): the party setup, its notes, the ROM its Play button builds, the two-player mode with its loot and ring rules, or a second controller."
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

1. `model/setup.ts`: the field, its vanilla default, reading it in `readSetup` (a stored setup may be older or broken), and updating `resetForSet` and `signature` (`Vanilla` resets to minimal 2P, Boy and Dog, camera on player 1; `Default` is Vanilla's rules plus comfort (camera between both, Start takes it) and keeps who plays: its exact difference is a test; a default that changes needs a `version` step in `readSetup`; `Custom` derives whenever any setting differs, or is picked by hand and stays: `customPicked`, `settledRuleSet` — no setting is ever locked).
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
- A menu's content and picks belong to the character whose menu it is (`Two.ring_of`), never to the pad that steers it (`party/menus-content`).
- Who starts a menu, text or scene steers it. The one exception is X with *Partner steers*, which hands over.
- Scripts that ask the same question for another reason must keep the true answer.

## The two-player code (`two-players.asm`)

Pad ownership (`Two.ctx`), hooks, switches and parts, per-boy data, memory limits: [references/two-player-code.md](references/two-player-code.md). Read it before touching the `.asm`, its hooks or `TWO_PLAYERS_RAM`.

## Second controller in the built-in emulator

`core/emulator/gamepad.ts` knows no game: Party Play passes `pads: 2` (`deliver` → `openEmulatorPanel` → `loadRom`), which switches it on; EMULATION > *Second
controller* does it by hand. The ROM carries no marker (an export must hold only what the patch asked for). Two gamepads: the first is player 1's. One: it is player 2's, player 1 has the keyboard. None:
player 2 has I J K L, N M B H, U O, Y, P. Recordings keep it as `P|` lines (`platform/tas/movie.ts`).

## Testing

| What | Command |
|---|---|
| Setup, notes, ROM bytes | `node --test tests/memory/party-setup.test.mts tests/memory/party-rom.test.mts` |
| Play, by topic: `tests/debugger/party/<topic>.test.mts` on one shared bench, `harness.mts` (boot a setup, both pads, WRAM, pictures, a routine on the interpreter) | One: `node tests/debugger/party/loot.test.mts` (2–8 s). All: `npm run govern -- -- node tools/test.mts --jobs 4 tests/debugger/party/` (about 4 min; only the topics you touched while iterating) |
| Does it feel like vanilla: one input script on both ROMs, compared at game events (WRAM and pictures) | `npm run govern -- -- node tools/2p/compare.mts --pair a --scripts walk,heal` (5 s a script; verdicts with `--emulator mesen`). New behaviour: add a script in `tools/2p/scripts.mts` |
| Whose things a menu shows, in MesenCE with both pads | `npm run govern -- -- node tools/2p/menus.mts --jobs 1` (some minutes) |
| Nobody joined, a whole run from power-on: a MesenCE movie on both ROMs, with a one-frame-late vanilla as the control | `npm run govern -- -- node tools/2p/replay.mts [<movie.mmo>]` |
| The patch, judged (after any change that moves its asm) | `npm run export:2p`, then a fresh `asar-reviewer` on `out/asar/two-players`; under 10/10 is not done (`asar-export` skill). Code only a part has: `npm run export:2p -- out/asar/two-boys --preset boys` (any preset id) |
| The Vanilla export's switches, each off, applied by Asar and played | `npm run govern -- -- node tests/debugger/party-switches.test.mts` (20 s) |
| The build menu's starts and extras (`play-start`: intro skip, Jaguar Ring, holds) | `npm run govern -- -- node tests/debugger/play-start.test.mts` (10 s) |
| The tab, with pictures | `PARTY_TAB_SHOT=<dir outside the repo> node tests/memory/party-tab.test.mts` |
| The emulator's second controller | `node tests/debugger/second-pad.test.mts` |

- Run `npm run build:ts` first; tests read `dist/`. The two `.asm` files are the exception, read from `src/` when a ROM is built: do not
  edit them while tests run, and test an older version in its own checkout (`git worktree add <dir> <tag or commit>`), not with an older `dist/`.
- A fight or walk test protects the party from its first frame and moves enemies out of the path: a dead Boy looks like a stuck fight.
  A boss whose end never plays: strike him down at a dozen other frames, in vanilla too, before calling it ours (Aquagoth drops his in vanilla).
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
