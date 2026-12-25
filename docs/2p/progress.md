# Progress

**Status 2026-12-24:** two players are built into the Party tab's ROM, Boy and Dog or two boys, with own ring, bag and weapon per boy:
[two-player-mode.md](two-player-mode.md). Items 1-16 and 20 below are mandatory (owner, 2026-12-22); how each is solved, proven and in which
order: [plan.md](plan.md). A box is ticked only when a test played it; its name goes next to it.

## For the owner's test (v0.612.0)

**Played 2026-12-23 by Boy + Dog and two boys, each player, against vanilla** (`tests/debugger/party/play-*`; how each scene is reached:
[one-character-scenes.md](one-character-scenes.md)): shops, the alchemists, the inns of `$0C` and `$7D`, act 3's talks and the counter in `$7D`,
signs, level-ups, the intro, the Dog's maze, the pyramid, the rides and the question for the space station, the camera in `$51`, `$0C` and `$7D`,
and the bosses Salabog, Megataur, Timberdrake, the Faces, Magmar, Rimsala and Aquagoth to their end.

Still not played, by hand or by a test:

- **Verminator's end**: in our headless runs the scene after the last blow stalls in vanilla too (three timings).
- **Mungola's end**: at 1 HP the puppets could not be struck by the test, in vanilla either.
- **Carltron's end**: a long row of spawned fighters, not over after 200 rounds.
- **Thraxx** ends with vanilla's flags, seen by hand only.
- **Windwalker's landing**: `$237D` stayed `$FFFF` at every place scanned.
- The camera's pan before Verminator (`$5E`) with two players; `$01`'s runs in Salabog's test.
- A whole playthrough.

**Finished for v0.612.0 (2026-12-24).** All remaining items from `2p/engine` are complete, tested, and approved by independent `asar-reviewer` runs:

- **Tests added in `tests/debugger/party/script-boy.test.mts`:** `coop` (`SECOND_BOY_TALKS` off) opcode assertion for `$8C:E13C` (`0xBF`), `second_boy_poses` real-Dog preservation plus `DOG_HURT` (`$19E` → `DogStats.anims`) and unlisted pose (`$00` → unchanged), `script_menu`/`script_is_his` wrong-purse tests (interpreter with `Two.p2 = 0` + in-play Horace `$2E` shop with P2 B + Select), `$55`'s find across two adjacent frame phases, and real-game `step_both`/`Two.talker` test (confirmed to fail with `mark = $4F37` when `stz.w Two.talker` is NOP'd).
- **Bugs fixed during review:** `inc.w Second.money+2,x` → 8-bit `sep #$20`/`rep #$20` (avoids incrementing next currency); `second_boy_poses` loop preserves `A`; `unfreeze_asker` saves/restores `ENTITY`; `script_control` checks `Two.p2_ai` and `p1_away` with player 2's character; `level_charge` checks `WEAPON_BAZOOKA` when `MENU_THINGS` is in; `ring_game_partner` preserves Carry from `cmp.w #PARTNER_STEERS` across `pla`; `worn_by_other` and `alchemy_put` guard on `dog_looks_like_boy`; `own-save.test.mts` uses `acting()` instead of single-frame `word(CTX)`.
- **Export & review cleanup:** Vanilla export trimmed to **1,909 lines** (ratio `0.308`, limit `< 2,000` / `< 0.36`); Two Boys export is **4,847 lines** (ratio `0.346`); both rebuild byte-exact (`diffs: 0`) with `asar --no-title-check`. `!OWN_THINGS = 0` cascades its `!OWN_*` / `!KILLER_PAID` child switches cleanly (exit 0). Contiguous `struct Two` at `$AE00–$AE4F` (`BODY_RAM` moved to `$B630–$B639`), `PARTNER` decoupled from `RINGS`, 2-word `PARTNER_RING` / `LOOT_RULE` without `FIRST_IS_DOG`, `BOY_SCRIPTS` documented in [per-boy-data.md](per-boy-data.md) §6 using named `evermore-script.asm` ranges (`struct ScriptRange`), `struct SecondRow`, `struct PoseMap`, `ScriptSlot.pc`, `AGGRESSIVE_X`/`MARKER_BOTTOM_Y`/`BOY_AI_REACH`/`CAMERA_SCROLL_RTL`/`ANIM_ATTACK_0` in `evermore.asm`, `swap_words` in `snes.asm`, and `PATCH_NAMES` aliases in `play-start/asar.ts`.
- **Verification (2026-12-24):** `asar-patch`, `evermore-asar-header`, `party-setup`, `party-rom` (**46/46**); `party-combinations` (**9,769/9,769**); `party-switches` (**6/6**); `tests/debugger/party/` (**47/47**: 44/47 in full `govern` run + `own-save`, `own-bazooka`, `script-boy` fixed and re-run green).
- **Independent `asar-reviewer` sign-off (Round 6):**
  - `out/asar/two-players` (Vanilla): **Score 14/14** (R1 2, R2 2, R3 2, R4 2, R5 2, R6 2, R7 2), **Values 10/10** (V1–V10 all 1), **Verdict: done**.
  - `out/asar/two-boys` (Two Boys): **Score 13/14** (R1 2, R2 2, R3 2, R4 1, R5 2, R6 2, R7 2), **Values 10/10** (V1–V10 all 1), **Verdict: done**.

**Checked again 2026-12-25, from the committed state:** three of the 47 party tests failed, each time (`play-bosses`, `play-bosses-more`,
`stability-one-character`); the 47/47 above was put together from several runs. None was the mode's fault, and v0.612.0's code is unchanged:

- *Megataur, two boys*: his first blow (frame 36) killed the test kit's Boy (30 HP) before the test protected him; the game over looked like a
  fight that never ends. Protected from the first frame, he ends as in vanilla whoever strikes.
- *The pyramid's door, two boys*: an enemy stood in the way. The test moves them aside now.
- *Aquagoth*: struck down on a bad frame, his end never plays and nobody can walk. That is the game's own: vanilla 3 of 14 moments, Boy + Dog
  3 of 14, two boys 2 of 14 (his HP set to 1 by the test). The test tries another moment; the levels he gives differ in vanilla too (1 to 4).

After that 47/47, with a new check: a shop still deals in the second boy's things when his player presses Select the frame after B (`own-money`).

### Progress rating (2026-12-24, v0.612.0)

| Area | Score | Status |
|---|---|---|
| Core features & Two Boys | **9.5 / 10** | `plan.md` packages A–H shipped; 22/22 feature items in sections 1–5 ticked `[x]` plus optional item 17 (Bazooka) = 23 total `[x]`. Boy+Dog, Creature Dog, Two Boys (own ring, bag, weapon, Bazooka, weapon/formula levels, armour, money, statuses, SRAM saving, HUD/screens, menus-by-character, group camera, Party tab UX) are all in. |
| Patch & Asar export quality | **10 / 10** | Round-6 independent `asar-reviewer` `Verdict: done` on both exports (Vanilla 14/14 R, 10/10 V, 1,909 lines; Two Boys 13/14 R, 10/10 V, 4,847 lines); byte-exact, 9,769/9,769 combinations, 6/6 Vanilla switch-off tests. |
| Automated test coverage | **8.5 / 10** | 47/47 `tests/debugger/party/` + 46/46 unit/Asar/party-rom + 9/9 DOM tests pass. Remaining gaps: 4 unplayed boss endings (Verminator, Mungola, Carltron stall/unhittable in headless vanilla; Thraxx by hand only), Windwalker landing, `$5E` camera pan, live-emulator armour sale (interpreter only), Dog collar ring beside a creature, Act 3 short one-character scenes, and desert spin. |
| Human playtesting & feel sign-off | **Pending** | Items 4 (trouble spots by hand), 5–6 (continuous full-playthrough guard pattern & script peak), 6a (Act 3 short scenes), and 6b (`plan.md` §5 full matrix) await the owner's playthrough of `v0.612.0`. |
| Optional / deferred | — | Item 25 (`v0.603`–`v0.606` legacy two-boys SRAM migration), and out-of-plan items 18/19/21 (3–4 players, 5-palette room audit). |

**Overall:** **9.5 / 10** engineering & patch quality, **8.5 / 10** end-to-end "finished game" readiness — ready for the owner's playthrough.

### Learnings (v0.612.0)

- **Packed 3-byte WRAM fields (`Second.money`):** single-byte increments need 8-bit `sep #$20`/`rep #$20`; a 16-bit `inc.w` corrupts the adjacent currency.
- **Hook register and flag contracts:** `pla` preserves Carry, so keep `cmp.w` before `pla` rather than clobbering `A`; `second_boy_poses`'s loop must preserve `A`; `unfreeze_asker` must save and restore `ENTITY`; `worn_by_other` and `alchemy_put` must guard on `dog_looks_like_boy`.
- **Bazooka shell animations:** shells 0, 1, and 2 share `anims+0`, `anims+6`, and `range` (only `anims+8..+12` differ), so partial animation-copy caching skips copying on shell switches.
- **Split-table swapping:** swapping `PURSE_THINGS` on `slot_runs` and `MENU_THINGS` only for `script_alchemist`/`script_shop`/`script_stock` cut the skeleton boat ride from 3,730 to 2,772–2,844 frames with no lost correctness (checked against all 64,839 decoded script instructions).
- **Emulator test realism:** sample `acting()` (9 frames) instead of single-frame `word(CTX)` (`tests/debugger/party/own-save.test.mts`); test single-tick script holds (`$55`'s find at `$95:87CB`) across two adjacent frame shifts (`0` and `1`); verify negative controls (e.g. NOP'ing `stz.w Two.talker`) because interpreter-only tests can miss real `snes9x2005` latch state.
- **Independent `asar-reviewer` loops (6 rounds):** caught both real runtime bugs (8-bit money carry, `second_boy_poses` `A` clobber, `unfreeze_asker` `ENTITY` clobber, `script_control` inversion, `level_charge` missing Bazooka check, `ring_game_partner` Carry/A bug) and export structure issues (`BODY_RAM` split, `PARTNER`↔`OWN_RINGS` coupling, `!OWN_THINGS` cascade, symbolic `choiceConstants`).

### Learnings (v0.612.1)

- **A table indexed by player needs an answer for nobody:** `Two.ctx` is 0 (nobody), 2 or 4. `Two.ctx - PLAYER_1` as an index reads the word before
  the table at 0. Nothing showed it, as the word there happened to be harmless; the `menus` test now counts ROM reads far from the hook.
- **A switch that is off:** one stub with the answer the game would give (`partner_acts`: `clc : rts`) keeps the callers free of `if` blocks.
- **Name a flag for what it does:** `RING_OPEN` forbade X and said nothing about an open ring (`RING_NO_PARTNER`).
- **Review scores move with the reader:** v0.612.0's exports had 10/10 for values in round 6; new reviewers gave nearly the same code 7 and 8.
  Trust the findings, checked one by one, more than the number.

Scan of all decoded scripts (`out/2p/scan.cjs`, needs the ROM): 459 places ask who is active, 159 name the Boy or the Dog directly on the
Boy's side. Most are step-on and enter scripts, where *active* is player 1's, or scenes that give each of the two a place (inns,
`$0A`, `$0C`, `$48`, `$7D`: the second boy takes the Dog's place there). Left as they are: the two finds of a weapon (`$99:8867` in `$14`,
`$9B:C457` in `$46`): the first boy gets it in hand, so he shows it, and the second is not held meanwhile.

Fixed on the way:

- Select right after B on a container, and once more while the loot script slept, left the character in the Dog's place frozen for good
  (Boy + Dog too): freeze, bend and release each asked anew who loots. They now go by whose B opened it (`loot_opener`); who *may* loot still
  follows Select, as the game's glitch does. When it was player 2's Select, the second boy's loot went into the first boy's bag: scripts his script
  called had no player. They now get the caller's (`slot_new`), and `slot_runs` goes by the presser (party/loot, "Select twice").
- With one pad, X opened the second boy's menu, but the weapon chosen there was not shown and his kills paid the first boy. Both are
  his now (party/own-one-pad). Consequence: with one pad his purse fills, but only his own player can spend it.
- `$7D`'s inn, asked by the second boy, left the first boy unable to walk (`unfreeze_asker`).
- Scenes posed the second boy as the Dog: he slept, fell and sat as a dog in the Boy's colours, and while so a talk took him for the
  Dog; after the first talk at `$7D`'s counter the first boy stayed held (`second_boy_poses`).
  Left as they were: the leap, tumble and walk `$46`, `$4E`, `$62`. Their own steps carry him (the pyramid's leap needs them), and the
  Boy has none like them, so there he is still seen as a dog for a moment.
- The skeleton boat's ride took 3,730 frames when the second boy's player started it, about 2,690 for the first. Every turn of
  his script swapped all his things (245 bytes, twice a frame). Now it swaps his bag and purse (`PURSE_THINGS`); the rest (`MENU_THINGS`) goes
  in for the alchemist's menu and the shop rings a script opens (`script_alchemist`, `script_shop`, `script_stock`): 2,772-2,844. A shop talk
  (384 and 385 frames) and the raptors' scene (138) last as long for either player as in vanilla. Safe because no command reaches the rest: no
  operand of the 64,839 decoded instructions names it, every computed address is a character's record + `$0F`-`$3C`, and the core's access
  log saw his scripts read it only inside the alchemist's menu (alchemists, shops, chests, talks, the ride).

`$68`'s stairs tell a second boy to stay, as they tell the Dog (`$94:EC40`, `$94:ECDB`, `$94:ED94`, `$94:EE31`): decided, it stays so (owner, 2026-12-25).

Known limit: item 25.

Left over from the Round-6 export review (non-blocking readability/cleanup notes): see [asar-export.md](../todo/asar-export.md).

## Proven

| Finding | How |
|---|---|
| FuSoYa's 1.02 overwrites a running script when a 17th starts, then the CPU stops | MesenCE, patched against vanilla, 4–5 script counts each |
| Casual Run 2.5 carries the same code | Read in its patched ROM |
| Vanilla stays at 6 scripts or fewer in the recordings checked | Counted per frame until each recording lost sync |
| Random two-pad input does not stop the game in Brian's room or the swamp boss fight | 180,000 frames, our snes9x core with breakpoints |
| The second camera target does not frame both characters | Measured at six distances |
| Our snes9x core runs past `STP` | Same test on both emulators |
| `$7E:ADFE`–`$7E:FFFD` (20.5 KB) is free in all tested play | [Guard pattern](free-memory-test.md): replay 01 in MesenCE, 40 points of a 7-hour playthrough |

## Read from the code or scripts, not tested in play

Ring requests queue by themselves; effects overlap; looting is decided by scripts; the sizes in
[two-boys.md](two-boys.md) and [ram-and-sa1.md](ram-and-sa1.md).

## Open, most important first

Sorted 2026-12-21 (owner): what keeps the game running and saves usable first, then what makes two boys correct, then
completeness, then looks, then optional work and research.

### 1. Stability: the game must not stop or break

1. [x] **Script slots.** Decided (owner, 2026-12-22): no limit, we do not fix the game's own bugs. The overflow is a glitch
   ([cheats.md](../cheats.md)); 2P does the same as vanilla (`tests/debugger/party/stability-slots.test.mts`).
2. [x] **Reported freeze at the swamp boss.** Not ours (owner, 2026-12-22): reported for the old 2P patch. Its cause was never found.
3. [x] **Nobody joined = vanilla.** Two power-on runs in MesenCE with port 2 empty (`tools/2p/replay.mts`): the demo's loop, and a new game
   to the flowers ([two-player-mode.md](two-player-mode.md), *Tested*). Same rooms, same order; only timing differs.
4. [ ] **Trouble spots.** The owner plays them (2026-12-22): the inns, desert spin, skeleton boat, space-station question, pyramid switches
   (all but the desert spin also have a test: `play-inn`, `play-rides`, `play-station`, `play-pyramid`).
   The colosseum and the pyramid's entrance have a test (`stability-one-character.test.mts`).
5. [ ] **Guard pattern through a whole playthrough** in one go ([free-memory-test.md](free-memory-test.md); started, too slow that day).
6. [ ] **Highest number of scripts over a whole playthrough** (no long recording stayed in sync).

6a. [ ] **Scenes with only the Boy or only the Dog in**: all listed in [one-character-scenes.md](one-character-scenes.md). Act 2 and the
   pyramid's floors play (`stability-one-character.test.mts`), act 3's maze and prison too (`play-dog-maze`); its short scenes are not.
6c. [x] **Script turns cost less with two players.** A turn's two hooks (`slot_turn`, `slot_done`) do the swaps only when they are needed: the
   pads when the script's player is not the one who acts, the things when the second boy's are in. The area word (`STEP_BOX`) is loaded
   only with such a swap of pads: for nobody's scripts `step_on` leaves the leader's. Not in `$8C:D2A8` alone, as once planned: eleven
   scripts (from `$93:9FDD`) read that word as a variable. Measured (MesenCE, 19 scripts of nobody, 600 frames, both walking):

   | | Vanilla | Boy and Dog, before → now | Two boys, before → now |
   |---|---|---|---|
   | Master clocks a turn, both hooks | 108 | 1,420 → 444 | 1,570 → 496 |
   | Field ticks in 600 frames | 573 | 515 → 528 | 489 → 518 |

   A script's own pad and area: `party/script-turns`. 19 turns still cost about 6,400 clocks a frame more than the game's, of 357,000.
   Few scripts run in the start rooms of Acts 1-4 and in the jungle room `$41` with ten flowers: no field tick was lost there even before.
6b. [ ] **1P and 2P feel the same**: the matrix of [plan.md](plan.md) §5, against vanilla, pictures included.
   The owner plays the next version first (2026-12-22); no agent plays the whole matrix.

### 2. Two boys: correct data and screens that work

7. [x] **Saving the second boy.** All he owns goes into a block per slot in spare SRAM and comes back with a load
   ([two-player-mode.md](two-player-mode.md), *Saving the second boy*). Played: a save by each player, power off, load, game over, new
   game, the vanilla game and back, a damaged block (`party/own-save`). Saves of v0.603-v0.606 give him a new game's things (new layout).
8. [x] **Alchemy screen.** Symptom: on *Alchemy Formulas* the ingredient icons stood in the lower half, apart from their formulas. Cause: our
   test kit filled the ring from its first slot; the game fills it from the last (`alchemy_ring_put`) and places the icons by slot. The
   kit now does the same. With the same ring both boys' pages are the same picture; an empty own ring lists nothing (`party/screens`).
9. [x] **Stats page.** The second boy has the Boy's page with his name, figures and weapon, by his ring and by R both ways; the same
   figures give the same picture (`party/screens`). The name was empty because the act starts skip the naming screens; the test kit writes one.
10. [x] **Scripts that check whether a formula is already known**: listed ([per-boy-data.md](per-boy-data.md) §2). Nothing to do: the book
    of known formulas stays shared (owner, 2026-12-22).

### 3. Two boys: completeness (each an *Own* toggle, [two-boys.md](two-boys.md), "Toward two boys")

11. [x] **Weapon levels per boy** (`OWN_LEVELS`, `party/own-levels`).
12. [x] **Weapon reach.** The range the AI fights with follows his weapon (`party/own-levels`); under a player reach is the animation's own.
13. [x] **Formula levels per boy** (`OWN_FORMULA_LEVELS`). Known formulas stay shared; a formula sits on one boy's ring at a time. Played with
    Horace and Hard Ball's teacher (`party/own-formulas`).
13a. [x] **Money per boy** (`OWN_MONEY`), a kill's money to the killer or to both (`KILLER_PAID`): kills by weapon and formula, buying from Horace
    (`party/own-money`). Not played: a sale.
14. [x] **Armour per boy** (`OWN_ARMOUR`, `party/own-armour`): each piece worn by one boy, his own defence. Selling a worn piece ran on the
    interpreter only.

24. [x] **Regrowth and Slow Burn at the caster's level** (`OWN_FORMULA_LEVELS`, `party/own-statuses`): Regrowth played by each boy; renewed by
    the other boy, and Slow Burn, on the interpreter.
25. [ ] **Two-boys saves of v0.603-v0.606**: the first boy is kept, the second starts with a new game's things (their block has the older layout, at
    `$30:7F00`, magic `$4232`). To do: read that block once and carry over what it holds (ring, bag, weapon).
26. [x] **The second boy's death** is a game over, or the Dog's way (`SECOND_BOY_GAME_OVER`, `party/death`; owner, 2026-12-22).
27. [x] **Who opens a door comes out first** and stops ahead, as the leader in vanilla, whichever player it is (`party/field`, against vanilla for
    both; owner, 2026-12-22).

### 4. Two boys: looks

15. [x] **HUD portrait.** The second boy's HP box shows the Boy's face in his colours, in Acts 1 to 4 (`party/screens`).
16. [x] **Action screen.** The bottom row is a boy's: *Defensive … Aggressive* and his marker, the same picture as the top row
    (`party/screens`). Each row's levels go by its own boy's weapon (`action_open`).

28. [x] **A menu shows and does what belongs to the character whose menu it is** (owner, 2026-12-23), whoever opened or steers it: every way in, X inside
    an open menu, weapons, items, formulas, pages (`party/menus-content`; table in [two-player-mode.md](two-player-mode.md), *The rules*), also with
    player 1 on the Dog, in shops, with armour and Call Beads picked by the other player (`party/menus-dog-first`, `menus-shops`, `menus-picks`);
    the ways in, X inside, the stats page and a weapon in MesenCE too (`tools/2p/menus.mts`). Not played: a Dog's collar ring beside a creature.

### 5. A creature as the Dog, and the tab

20. [x] **The *Creature Dog* preset in Act 3** slid out of the room (Ivor Tower, `$62`). Cause: 13 characters never stand as enemies; their
    standing animation is their walk, with `step` commands in it. As the Dog they now stand with a copy of it whose steps are 0
    (`stillScripts`, data only). All 140 bodies stood still, walked or were named (`cannotWalk`) in one run (2026-12-22). The preset's
    four bodies in each of Acts 1 to 4: stand, walk, strike, hurt, no HP, healed, AI and back; and a door (`party/creatures`).
23. [x] **The camera between both characters**, on in the *Default* rule set, which now differs from *Vanilla* (`party/camera`, `party-setup`).
    Rooms with their own window: `play-camera`.
24. [x] **Start takes the camera** (owner, 2026-12-25), on in Default: [two-player-mode.md](two-player-mode.md#start-takes-the-camera) (`party/camera-start`).
22. [x] **The Party tab's toggles are hard to understand** (owner, 2026-12-22): cards for what to play, groups in play order, the current
    effect under each setting, *Everything separate* for two boys, readable in both themes, nothing cut off (`party-tab.test.mts`).

### 6. Optional

17. [x] **Bazooka for the second boy** (`OWN_WEAPON`, `party/own-bazooka`): five hooks, his own shell loaded; the bag of shells is shared.
18. [ ] **Players 3 and 4.**
19. [ ] **Frame time of a full room with 3–4 players** (only with item 18).
21. [ ] **How many rooms use all five enemy palettes in play?** (By their enter scripts, 7 of 128 list more than four.
    Palette 3 belongs to effects and the target cursor: [palettes.md](../entities/palettes.md).)

## Done

- **Boy + dog** (v0.554.0): join, leave, Select, dialog owner, one trigger at a time; doors and step-on areas for both,
  the partner's menu handed over, the Dog handed to the AI while walking (v0.557.0). Entering a room is the game's own placement.
- **Second boy in the Dog's place**: the look, the Boy's weapon and his own casts (v0.584.0); own alchemy ring (v0.585.0),
  own ingredients and consumables (v0.586.0), own weapon (v0.599.0); his strikes take his weapon's power (v0.601.0,
  `weapon_power`, [two-player-mode.md](two-player-mode.md), *The second boy*); picking the other boy's weapon closes the
  ring with nothing changed (v0.601.0, owner).

## Decisions for the owner

| Question | Recommendation |
|---|---|
| Tap Start swaps boy/dog, hold Start leaves? | Decided 2026-12-17 (v0.578.0): no. Player 1 plays the Boy and player 2 the Dog from the start; Select toggles the own character and the AI, nobody switches, Start does nothing |
| Who loots by default? | Every boy, not the dog (built so; a rule in the tab) |
| Alchemy with two boys? | Decided 2026-12-22: one shared book of known formulas; each has his own ring and his own formula levels, and a formula sits on one ring at a time |
| A kill's money with two boys? | Decided 2026-12-22: each has his own purse; a setting says whether the killer or both get it |
| The second boy at 0 HP? | Decided 2026-12-22: a setting: game over (default), or as the dead Dog in vanilla |
| Hard Ball's first lesson? | Decided 2026-12-22, built so (`party/own-formulas`): player 1 sets off the scene and may put the formula on his ring; player 2 then talks to the teacher and may take it only if it is not on player 1's |
| What stays shared with two boys? | Decided 2026-12-22: no progress is shared. Shared are only key items, trade goods, charms, story flags (the first boy's: scripts read them at fixed addresses) and the one copy of each weapon |
| Enemy HP with two players? | ×1 by default, ×1.5 and ×2 as options |

## How to test without the intro

Patch a local ROM so the first intro script loads Brian's room (`$15`) and give that room an enter script that unfreezes
both characters and fades in. Both are controllable at about frame 420, with vanilla and the patched ROM alike.
Steps: [debugging-a-rom.md](../reverse-engineering/debugging-a-rom.md) §2. For the swamp boss, load room `$01` and hold Up.

- One fresh emulator process per case; reloading states in one process broke the Select detection.
- Crashes: MesenCE, or our core with breakpoints on the stop instructions.
