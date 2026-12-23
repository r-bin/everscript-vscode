# Two players: the plan to finish it

Written 2026-12-22 from the owner's brief of that day. What is built: [two-player-mode.md](two-player-mode.md). What is
open, in order: [progress.md](progress.md). This page says what "finished" means, how each open problem gets solved, how
it is proven, and in which order. Addresses are US.

## 1. The goal

One player (vanilla) and two players (our hack) **feel and look the same**. A player who knows the game must not be able to
tell, from how it moves, talks, casts, saves or glitches, that two players were not in it from the start.

| Party | Must work |
|---|---|
| **Boy and Dog** | Everything, also where only the Boy or only the Dog is in (act 2 and others) |
| **Boy and a creature as the Dog** | The same as Boy and Dog. A scene may force the creature into the Dog's animations: accepted |
| **Two boys** | Two independent boys, not a boy and a reskinned dog. A scene may force the second into the Dog's animations (the intro does): accepted |

**Two boys share no progress.** Each one loots, buys and spends his own ingredients and consumables, casts only what is on
his own ring, levels his own formulas and his own weapons.

| Per boy | Shared, and why |
|---|---|
| Ingredients, consumables, alchemy ring, formula levels, weapon in hand, weapon levels, armour worn, money; HP, level, stats (already his: the Dog's record) | Known formulas (one book, see below). Key items, charms, trade goods and story flags: scripts ask "does the party have it", and splitting them can block the story |
| | Weapons found: the game has one of each. Each is in one hand at a time, the bone in both (owner, 2026-12-21) |

**The owner's answers (2026-12-22):**

- **Known formulas are one shared book; a formula is a singleton on the rings.** Player 2 starts the Hard Ball teacher: the script sets
  *Hard Ball known* as in the game, and the alchemy window opens for player 2, who can put it on his ring. Player 1 tries the same
  afterwards and is refused, because it is on player 2's ring. He can as soon as player 2 takes it off.
- **Money** is per boy, with an option for a kill's money: the killer gets it, or both get the full amount. Nobody knows yet which plays better.
- **Key items, charms, trade goods, story flags** would ideally be split too, but scripts read them at fixed addresses. They
  stay the first boy's inventory, which both use. Not planned: it means reworking the scripts.

## 2. Values

The owner's, for every step here. The `party-tab` skill repeats them for whoever works on it.

1. **Same feel.** When unsure what should happen, do in vanilla what the player would do, measure it, copy that. Glitches count.
2. **Same look.** Portraits, screens, palettes and texts show who they are about. Compare pictures, not only memory.
3. **Least change.** One hook at the one place the game asks. Use the game's own routine; never copy one.
4. **Readable asm.** Names, structs, one goal per section, no number walls, no bloat. `asar-reviewer` 10/10, or the gap is reported.
5. **Everything optional.** Each feature is a switch in the patch and a toggle in the tab; switched off, the game's own code runs.
6. **Toggles people understand.** A toggle says what the player gets, in the player's words, on the screen.
7. **Nothing unasked.** No extra sound, button, timing or text, and **no fix of a bug the game has by itself**: it goes to the glitches
   ([cheats.md](../cheats.md)) and 2P keeps it.
8. **Proven, not assumed.** "Works" names the test that played it. What was not played is listed as not played.

## 3. Work packages

Numbers in brackets are the items of [progress.md](progress.md).

### A. Test bench (first: everything else is proven with it)

- **Split `party-play`** into files by topic with one shared harness (`tests/debugger/party/`), so topics run side by side (done 2026-12-22: 21 s). The
  same for the 75 s "every combination assembles" test: shards (done: `party-combinations.test.mts`, 20 s).
- **Parity harness** (done 2026-12-22: `tools/2p/compare.mts`, nine scripts in `scripts.mts`; its options and what it calls a
  difference are at its top). Plays one input script on two ROMs and compares at game events, not frame numbers: (a) vanilla and the
  two-player ROM with nothing plugged into port 2, (b) vanilla played as the Dog and the two-player ROM with player 2 as the Dog.
  It compares the WRAM that matters (HP, bag, flags, room, positions) and a screenshot at each event. snes9x for speed; the verdicts in this plan's
  matrix (§5) in MesenCE with its second pad on.
- **The three tests that failed** (done 2026-12-22): two outdated expectations in `party-tab.test.mts`; the Vanilla export lost its
  text about two boys (1,875 lines, was 1,915). The rest grew with the code (1,106 to 1,307 lines since the old limit), so the
  limit is now 1,900 lines and comments under 0.36 of the code.

### B. Stability [1–6]

1. **Script slots [1].** Decided 2026-12-22: no limit. The overflow is the game's glitch ([cheats.md](../cheats.md)) and stays; the test proves 2P does the same.
2. **Swamp boss freeze [2].** Two attackers, both pads busy, stop instructions watched, from the boss room's own entry. Reproduce or
   state how long and how hard it was tried.
3. **Nobody joined = vanilla [3].** Harness (a) over replay 01 and one movement recording.
4. **Trouble spots [4]**, a short test each: the inns, pyramid entrance and switches, colosseum, desert spin, skeleton boat,
   space-station question, swamp boss.
5. **One-character scenes** (Boy only, Dog only): list every script that writes `PARTY_UNAVAILABLE` (`$2261`), enter each scene the
   way the game does, and play it: control, camera, rings, talk, doors, the way back to two.
6. **Free memory and script peak [5, 6]** measured in the same runs.

### C. Two boys: own data [7, 10–14]

The game keeps one of each at fixed places. `Second` already swaps his ring and bag in while his player's ring is open and during
his scripts' turns. This package makes that swap a **table** (game place, size, switch) and adds rows:

| Row | Game place | Size | Used outside rings and scripts? |
|---|---|---|---|
| Formula progress, levels, uses | `$2F52`, `$2F98`, `$2FDE` | 3 × 70 | No: a spell's power, level and cost are settled at the cast, inside the ring ([per-boy-data.md](per-boy-data.md) §1) |
| Weapon levels | `$0ADD` | a word per weapon | Yes: charge limit and a kill's progress, on the field |
| Armour worn | `$0AC0`–`$0AC4` | 6 | Yes: defence is rebuilt into the stats record |
| Money | `$0AC6` | 12 | Yes: a kill's money (setting: the killer / both) |

- **Field uses** cannot rely on the swap. Each gets one hook where the game asks "whose level", answered for the second boy.
- **Cost.** About 280 bytes swapped twice per script turn of his. Swap only when the owner changes, by block move, and measure the
  frame time; the limit is no extra lag frame against today.
- **Reach [12]** and charge level [11] come from his weapon and his own levels.
- **Saving [7].** `SecondSave` grows to about 330 bytes a slot; it moves to a larger part of the unused SRAM (`$30:6CC6`–`$7FFF`)
  with a new magic. The vanilla slot is never touched. **Played for real**: save at a save point, power off, load, game over.
- Memory: `$7E:AF00` on, inside the range the [free-memory test](free-memory-test.md) covers; `unused-wram.md` updated.

### D. Two boys: screens and looks [8, 9, 15, 16]

Pin each symptom with a picture first, next to vanilla's picture of the same screen for the Boy.

| Screen | Wrong today | Should |
|---|---|---|
| Stats page, second player | Name empty, the Dog's figures and *Attack Skill* | A boy's page with his name, stats, weapon and levels |
| *Alchemy Formulas* | Broken, symptom unwritten | His formulas, levels and ingredient counts |
| Field HUD box | The Dog's face | A boy's portrait |
| Action screen, bottom row | The Dog, *Search … Fight* | The second boy, a boy's labels |
| Texts that name the Dog | The Dog's name | Listed; changed only where the text is about the played character |

### E. A creature as the Dog [20]

The Act 3 slide (creature drifts south into an exit), then every preset body in every act: stand, walk, attack, get hit,
die, be revived, ride a scene. A body that cannot do one of them says so in the tab before building.

### F. The Party tab

The toggles are hard to understand: labels are single nouns (*Loot + Select: Other / Opener*), the meaning hides in a tooltip that
covers the next control, every setting has the same weight, and in the light theme the picked choice cannot be read. The *Own* row is cut
off, so *Weapon* cannot be reached.

- **Start from the question "what do you want to play?"**: Boy and Dog, Creature Dog, Two boys, as picture cards.
- **Groups with a sentence each**, in play order: Controls, Menus, Loot, Camera and screen, Two boys (own things), Body.
- **Switches for yes/no**, choices only where there are three or more. The label says what the player gets; one short line under it says the
  current effect. No tooltip is needed to understand a setting.
- **Two boys**: one master switch *Everything separate* (on with the *Two boys* preset), with the single things below it.
- **Changed settings are marked** against the rule set, with a reset per group.
- Dark, light, narrow and no-ROM states looked at as pictures; `ui-kit` tokens only.

**The two rule sets (owner, 2026-12-22):**

- **Vanilla** is as close to the game as two players allow. Picking it always gives Boy and Dog, whoever was played before.
- **Default** is the way we recommend to play: Vanilla plus comfort. First of all the camera tries to stay between the two characters
  (package H). It keeps who you play (our reading: the owner only fixed that for Vanilla). Every comfort is a setting of its own.

### G. Patch quality

After every package: export (Vanilla and Two boys with everything), a fresh `asar-reviewer`, fix, repeat. Names and generic
macros move into the includes. The source is over 2,500 lines: every package removes what it makes unnecessary.

### H. Default: comfort, the camera between the two first

*Camera: Between both* aims at the middle of the two characters while both are played, as a third choice beside *Boy* and *Auto*. A
character the AI plays, or a scene left out, does not pull it. Too far apart for one screen: player 1's stays in view. No jump when a
player joins, hands over or comes back; scenes and a room's edges keep the game's camera. The engine's second camera character is no
group camera (measured, [features.md](features.md), "Camera"). Vanilla's export must not grow by a byte. 

**Built 2026-12-22** ([two-player-mode.md](two-player-mode.md#the-camera)); the only comfort switched on. **What else could go into Default** (the owner chooses):

| Setting | What the player gets | Risk | We say |
|---|---|---|---|
| Walk back when off screen | The AI walks player 2 back into view | Takes the pad away for a moment; the aggressive leash is a glitch of its own | **No** (owner, 2026-12-22): no AI walks a played Dog that is out of range |
| Who can loot: Both | The Dog's player opens chests too | None known; for Boy and Dog no longer the game's rule | **No for now** (owner, 2026-12-22) |
| X opens your partner's menu: You pick | No handing over, the 8-cast alone | Takes a choice from the partner | No |
| Y opens: By player / The Boy's | Other menus than the own character's | The Dog's menu gets hard to reach | No |
| Select passes the loot on: off | No loot lost by a Select at the wrong moment | Removes a glitch of the game | No: glitches stay |
| Select: Take camera / Nothing | Nobody goes to the AI by accident | No AI while one is away; turns this camera off | No |
| Speed in another body: The Boy's | A slow creature keeps up | The walk looks too fast for its steps | Only for *Creature Dog* players: leave it |
| *Not built:* pull player 2 to player 1 after some seconds off screen | Nobody gets lost behind walls | Could skip a wall or a trigger | Not now: the owner wants no walking back |
| *Not built:* an arrow at the screen's edge towards a player off it | You see where the other one is | Sprites and frame time | Good idea |

## 4. Order

| Wave | Runs side by side | Needs |
|---|---|---|
| 1 | A test bench · B stability · F the tab · formula and level research for C | |
| 2 | C own data · D screens · E creatures | A, the research |
| 3 | The full matrix (§5) by somebody who built none of it · G final review | All |

Each package is done in its own git worktree, by a subagent, and merged into `develop` one at a time with its tests run again after the merge.
Opus takes what changes the ROM or needs judgement about the engine; Sonnet takes lists, test scaffolding and well-described edits.

## 5. The matrix: what must be played

Every cell ends as **pass** (with the test's name), **differs** (with what), or **not played**. Columns: Boy and Dog, Boy and creature, two boys.

| Area | Cases |
|---|---|
| Move | Walk, run, attack, charge to each level, get hit, die, be revived, off screen, room change by either |
| AI | Select on both pads, the leash, taking back, both on AI |
| Talk | By either, a question answered, the partner walking meanwhile, talk glitch (B, then Select) |
| Loot | Chest, gourd, sniff spot by either; loot glitch; the bag's limit |
| Rings | Every ring, X in the field and in a menu, use an item, equip, 8-cast |
| Cast | Heal, an attack formula, all targets, not enough ingredients, a formula's level-up |
| Shops | Buy, sell, armour, not enough money, alchemist |
| Save | Save, load, power off, game over, a vanilla save in this ROM and back |
| Scenes | Boy only, Dog only, a scene that gives control to the Dog, a boss, an inn |
| Look | HUD, stats page, alchemy, action screen, shops, palettes, next to vanilla |

## 6. Not in this plan

Players 3 and 4, enemy HP scaling, the Bazooka for the second boy (progress items 17–19, 21; the group camera is package H since 2026-12-22). They stay optional.

## 7. Paused 2026-12-24: nearly finished, not released

The owner's order of 2026-12-23: finish the mode ("2 boys can play the game as if the game would have always be designed that way", "menus show
content that matches to the type the selected player has"). We read the second as: a menu belongs to the character it was opened for,
not to the pad that steers it.

| Local branch | Holds | State |
|---|---|---|
| `2p/int2` (`6a62a52e`) | Everything: menus, Bazooka, spell levels, script turns, boat, scenes, `develop` up to 2026-12-23 | All 46 party test files pass, `party-rom`, `-setup`, `-tab`, `-combinations`, `-switches`, type check, legal, deps, knowledge, maps. **Not for release:** the final review found the errors below. Its `progress.md` says what was played; its §7 of this page says "finished": wrong, this one counts |
| `2p/engine` | On top of it: the fixes of the final review | `b9279277` (WIP). 1 and 2 fixed and tested. The search found 459 places that ask who is active, 159 of them then name Boy or Dog; ten script ranges that name only the Boy now mean the second boy when he asked (played: `$55`, `$46`, `$07`); the two weapon finds (`$14`, `$46`) stay the first boy's. 3 built, untested (wrong purse and pose), the B mark has a test not yet shown to fail without the fix. **Broken:** the Vanilla export has 2,004 lines (limit 2,000); `asar-patch.test.mts` expects four spaces where the header now wraps to one; `!OWN_THINGS = 0` alone still ends in "label not found". **Not run on it:** `party-rom`, `-setup`, `-combinations`, `-switches`, `script-turns`, `menus-*`, `play-*`, `own-*` but `own-bag`, Asar |

**Release blockers of `2p/int2` (final review; 1 and 2 seen in play):**

1. Boy + Dog too: player 2's Select in a talk's pause without a text box (`$94:AE1A`) gives his character to the AI while the script holds it; it stays
   frozen. `ai_two_to_ai` must refuse at `CHAR_NOT_FREE`, as player 1's does.
2. Two boys: player 2 takes an enemy's drop, and the first boy bends and is held: a fourth loot script (`$92:A54C`-`$92:A583`) that
   `LOOT_SCRIPTS_END` leaves out. 
3. By reading: `second_boy_poses` also changes a real Dog when only the switch for the Dog's look is off; `script_menu` can put in the wrong purse (B at a merchant, Select on the next frame);
   `Field.talker` is not cleared at `step_both`, so a B that starts nothing can mark the other's door script.

To go on:

1. Finish `2p/engine` (cut five lines of the Vanilla export, the test, `OWN_THINGS`, tests for the purse and the pose, enemy drops with `SECOND_BOY_TALKS` off, `npm run export:2p` for both), merge it into `2p/int2`, run all of `tests/debugger/party/` in four parts (`--jobs 1` each), `party-*` in `tests/memory/`, `party-switches`.
2. `npm test` there failed in four files: `asar-patch` (a header text, being fixed), and `activation`, `package-files`, `cdl`, probably only because the worktree
   lacks the bundle and the core's source; `knip` also complained there. Check all in the main checkout after the merge.
3. A fresh `asar-reviewer` (last scores: Vanilla 9/10, two boys 7/10), merge into `develop`, the `release-ritual` skill, v0.612.0.
4. A new worktree needs `node_modules` (a link), `npm run build:ts`, and `snes9x_2005.js`/`.wasm` in `src/core/emulator/core/snes9x2005-wasm/`. A new test
   file must stand in `tests/tiers.json`, or `tools/test.mts` starts nothing. Helper scripts are outside git in `out/2p/` (`fuzz.mts`: random pads, then can both walk?); fix their import paths first.

For the owner: should `$68`'s stairs tell a second boy to stay, as they tell the Dog? Until then they do. Left out on purpose: item 25.
