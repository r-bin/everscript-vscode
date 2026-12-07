# Door fixes: what chaos mode adds so every connection works (2026-12-07)

Back to [README.md](README.md) · [door-contract.md](door-contract.md) · [door-walk.md](door-walk.md) ·
[pool-decisions.md](pool-decisions.md)

The [door contract](door-contract.md) says, per connection, what the next room needs. This page is the
answer for every connection that was broken: **a fix the tool adds by itself, and a test that proves it**.

- **Vanilla extraction** (`npm run door:rando`) moves only the arrival's own script into the 4th MB:
  prep and `load_map`. Nothing is added.
- **Chaos mode** (`npm run door:rando -- --chaos`) moves the same script and adds, per arrival, the
  commands that make it work whichever exit leads there. It keeps scenes, fights and story branches
  vanilla.
- **The World tab** (Exit Debug → Doors) shows each connection's fix as `FIX` lines in the entrance part,
  and whether the fix test passed.

Code: `planDoorFix` (`src/games/evermore/script-model/door-fixes.ts`), used by the randomizer
(`planArrivalFixes` and `arrivalScript` in `tools/door-randomizer/extract.mts`), the walk harness and the
World tab. One plan, the same bytes everywhere.

---

## 1. Extraction: every trigger door is extracted (both modes)

The 36 exits the extractor skipped (pool-decisions §3.6) were two cases. Neither needed a per-trigger table.

| Case | What it was | Fix |
|---|---|---|
| `shared_load_map_subroutine` | One trigger counted twice (one edge paired, its state-branch twin not), or several triggers with one landing (the kitchen holes, `0x74` → `0x12`) | Triggers that reach one `load_map` with one landing are **one door**. The first mutually paired edge owns every site; the others follow it (`duplicate_branch_load_map`, a `keep` in the walk) |
| `shared_with_excluded` | The room's enter script reaches the trigger's `load_map` by calling the room's own trigger script (`0xA4`): it sends the party out through that door under a story condition (`0x51`, `0x71`, `0x7c`, the Dark Forest) | The trigger owns the site. The automatic exit follows the shuffled door, the same door the trigger leads through |

US ROM: **437 doors extracted** (was 395); every skip left is a follower.

---

## 2. The chaos fix of one arrival

Order in the arrival script: hygiene (door-contract §1), the moved prep, **the fix**, `load_map`, end. The
fix comes after the prep so a door global's own walk-in direction or selector cannot undo it.

| Fix | When | Command | Source of the rule |
|---|---|---|---|
| `IN_ANIMATION = 1` | The room checks it and the prep does not write it | `<0x22eb, 0x20> = 1` | Static: the enter script reads `$22EB` bit 5 |
| **Carry** | The vanilla exit writes a constant to a cell the room's enter script reads, on every path to this `load_map`, outside the moved prep | The same write | Static: `vanillaCarry`, per path |
| **Signal reset** | Another exit into the room writes a cell the room reads (a "came from" signal), and the room's enter script always writes one constant to it | That constant | Static: `signalResets`. The departure keeps writing its signal wherever it now leads; the next arrival must not read it as its own |
| Dog in control | Every Boy departure fails, a Dog one passes | `player_control(dog)` (`98 D1`) | Measured (Dog-only entrances, the pipe chutes into `0x3e`) |
| Boy back in control | Only Dog departures fail | `Boy unavailable = False; player_control(boy)` | Measured (the Dog-maze exits leave the Boy behind, `$2261` bit 1) |
| **Landing** | The landing traps the player (after every or after some departures) or sits on a trigger | `load_map` at another spot, its walk-in written after the prep | Measured, then a cascade (§3) |
| **Kept vanilla** | The exit is a redirect, a story branch or not a door; the entrance is a scene or a fight; or no fix is left (§3) | None: the exit keeps its own arrival, and so does its coupled partner | Measured |

Kept-vanilla transitions leave the shuffle (`buildChaosWiring`'s `locked`). They still work, because
nothing about them changes.

---

## 3. Fixing is iterative: plan, test, next plan

`npm run door:test-fixes` (minutes, under the heat governor):
1. Builds the walk harness with a **fixed** arrival per extracted exit: exactly the bytes chaos mode writes.
2. Walks only up to three exits per departure class of the last full walk (`--classes-from`).
3. Sends each class into every arrival whose plan has not been tested yet.
4. `walk-classify.mts` writes the outcome and **the plan that ran** into `door-walk.json`.

A test counts only for the plan it ran. When a plan fails, `planDoorFix` makes the next one:

| Landing strategy, in order | Example |
|---|---|
| The long form of a short walk-in (`0x0A`–`0x0D` → 1–4) | `#155 0x25→0x41`, `#402`, `#436` |
| One tile toward the free way the walk measured | `#91`, `#181`, `#404`, `#458` |
| The nearest landing in the room that works after any exit | `#289 0x3e→0x3d` |

- When no strategy is left, or the same plan failed again, the connection is **kept vanilla**. Its reason
  names the test failure, so the World tab shows what was tried.
- Run `door:test-fixes` again after a failure until it reports nothing to test.

---

## 4. Results (US ROM)

Measured 2026-12-07 with the walk harness (headless snes9x, fresh save), 906 transitions. The colours are
the World tab's (`doorCompat`).

| Compat | Before (v0.517.0) | After (v0.518.0) | What it means now |
|---|---:|---:|---|
| ok | 206 | **343** | Works after every departure class, with or without a fix (a fix counts only once its plan passed) |
| fixable | 62 | **27** | A fix exists but its test is missing or partial (below) |
| broken | 215 | **0** | — |
| vanilla | — | **146** | Kept out of the shuffle: still works, because nothing about it changes |
| unmeasured | 91 | **58** | The walk never reached the exit on a fresh save (38), the source room gives no control (9), gated by story flags (8), not in the matrix (2), the trigger runs without leaving (2) |
| not a door | 332 | 332 | Unchanged (pool-decisions §2) |

### 4.1 The test rounds

| Round | Arrivals tested | Runs | Time (governed) | Result |
|---|---:|---:|---:|---|
| 1 | 169 (159 with a new fix) | 1,521 | 23 min | OK 1,374 · TRAPPED 71 · NO_CONTROL 44 · NO_LANDING 18 · BOUNCED 7 · DIED 7. ok 173 → 302 |
| 2 | 14 (the next strategy for round 1's failures) | 126 | 49 min (mostly walking the 23 exits again) | OK 95 · NO_CONTROL 27 · TRAPPED 4 |

After both rounds, 147 of the 169 tested arrivals pass after every departure class. Fixes seen to work in the game:
- the signal reset `$22F3:7` (#142);
- Dog control at the pipe chutes into `0x3e` (#277);
- IN_ANIMATION plus carry on most of the Nobilia and Ebon Keep doors;
- the one-tile landing moves (#91, #181).

### 4.2 Kept vanilla because every fix failed (16)

| Connections | Failure | Probable cause |
|---|---|---|
| #427, #428, #429, #533, #534 | NO_CONTROL only after the Dog-maze departure (split = 2) | The Boy is left behind. Rejoining him (`$2261` bit 1) is not enough: something else in the split state still holds |
| #601, #621, #634 | TRAPPED after Boy departures, at every landing tried | No landing the cascade tried works after the Boy departures |
| #144, #162 | NO_LANDING | Not looked at yet |
| #39, #636 | NO_CONTROL (and DIED for #636) after full-music departures | Not looked at yet (only after full-music departures) |
| #286, #451 | TRAPPED after one departure class | Not looked at yet |
| #352 | BOUNCED: the arrival walks straight back out | Probably a landing on the room's own exit (not checked) |

### 4.3 Kept vanilla by rule (130)

- 80 exits are enter-script redirects and 4 are branches of a multi-target trigger (pool-decisions §3).
- 31 entrances give no control after any departure, and 8 lose control after some ordinary departures:
  19, 25, 132, 136, 140, 218, 253, 340.
- 3 entrances start a fight: #284, #325, and the boss #331.
- 5 landings trap the player with no other landing in the room that works: #61, #71, #79, #412, #561.

### 4.4 The non-green connections checked (2026-12-07, v0.525.0)

`node tools/door-randomizer/compat.mts [--split]` prints the Doors lens's colours without VS Code
(`--split`: the World tab's graph with pseudo rooms, ids as the tab shows them). Before and after:

| World tab (split graph) | Before | After | |
|---|---:|---:|---|
| ok (green) | 418 | **426** | |
| fixable (yellow) | 20 | **5** | the `0x74` castle-town followers, below |
| unmeasured | 15 | **15** | other edges than before: see below |
| vanilla | 138 | **145** | scene chains and followers of a kept door, counted honestly |
| not a door | 324 | 324 | |

None of the 20 yellow connections was broken. They were yellow because the lens judged them wrongly:

| What was yellow | Why | Fix |
|---|---|---|
| **Music, 9** (#21, #122, #173, #180, #408, #409, #413, #579, #617/#618) | The song was compared with the one vanilla exit's song; those exits keep the last area's song across the border | A wrong song is one that **depends on the departure** ([door-walk.md](door-walk.md) §6.2). After the restart every arrival plays one song after every departure class (358 of 358) |
| **Followers, 4** (#32, #379, #521, #522 raw) | Another state branch of the same trigger runs the primary's `load_map`, so chaos runs the primary's arrival. Only followers of *another trigger* inherited the primary's verdict | Both kinds inherit it (`walk-classify.mts`). #32, #379 are green with #31, #378; #521, #522 stay vanilla with #513 (a scene) |
| **Dark Forest, 4** (#120, #121, #123, #124 split) | The split draws each arrival on its maze cell, and the landing tile is part of the walk's key, so the walk's verdict was lost. The raw edges were green: the `$24F7` carry passed 9 of 9 | Split edges carry the raw edge's key (`WorldEdge.walkKey`) |
| **Scene chains, 4** (#107, #575, #647, #648 split) | The `cutscene_excluded` pool is never extracted, but the lens planned a fix for it | `doorCompat`: the pool is kept vanilla, as the randomizer keeps it |

The fix test (`door:test-fixes`) found nothing untested on the walk's graph: 143 fixed, 57 kept vanilla.

**Followers must have been fired by someone.** A follower of a shared `load_map` counted as walked even
when neither it nor its primary fired: the Dark Forest's maze triggers and the castle-town prison exits
looked green. They are now unmeasured.

**The Dark Forest's exits** (`0x22`) are one room-change script for every trigger. A trigger moves
`temp[1]` (`$7E:2835`) one cell toward its side, and the script loads the map whose cell that is. The walk
now sets the exit's cell before it fires (`walk-doors.mts`, the gate "maze cell"). With it:
- the west exit to `0x1f` (#139, cell 118, site `$99:BCA1`) is walked and green;
- the east exit to `0x1f` (site `$99:BCB6`) lands in a scene: kept vanilla;
- the north exits to `0x21` and `0x20` (cells 4, 156) are not proven. Teleported onto the north
  trigger, the walk ended in `0x25` through another script.

Of the three trigger groups the graph gives each exit, only the one of the exit's side can reach it.
The other two are phantoms of the static analysis (every group calls the same script).

### 4.5 What still keeps a door from being swapped (split graph, 165)

| Count | Kept because | What it takes |
|---:|---|---|
| 76 | The exit is an enter-script redirect: the room sends the party on as it loads (intro, story scene) | Not a door the player takes. Leave out, or shuffle the door that leads into the redirecting room |
| 42 | The entrance is a scene: no control after arriving (25), after some ordinary exits (6), or a fight or boss (5); plus followers of such an arrival | Story logic: a seed may lead there only once the scene's flag is set, or the arrival sets the flag (skips the scene) |
| 18 | The fix failed the test | One by one: #39, #636 NO_CONTROL; #144, #162 NO_LANDING in `0x29`; #352 BOUNCED; #601, #621, #634 and the castle-side copies TRAPPED in `0x7c` at every landing; #427–#429, #533, #534 only after the Dog-maze departure; #286, #451 TRAPPED after one class |
| 5 | The landing traps the player and the room has no landing that works after any exit (#61, #71, #79, #412, #561) | Land at a tile no vanilla door uses (a new landing), checked by the walk |
| 4 | A scene chain (`cutscene_excluded`): #107, #575, #647, #648 | As the scene entrances |
| 15 | Unmeasured: the walk could not fire the exit (below) | Walk from a later save, or a cheat that reaches it |
| 5 | Yellow: the `0x74` castle-town prison exits #551–#561 (followers whose primary was never fired) | The same walk as their primary |

The unmeasured exits: `0x0d` → `0x74`/`0x0e` (#67, #68) and `0x52` → `0x69` (#354) fire another script when
teleported onto; `0x14` → `0x10` (#88) and `0x46` → `0x48` (#301) leave rooms that give no control on a fresh
save; `0x48` → `0x42` (#320, #321) and `0x74` → `0x79` (#549–#562) do not fire; `0x74` → `0x7b` (#548) needs
`PRISON_TOWN_EXIT`; the Dark Forest's north exits (#913, #914).

### 4.6 Traps found on the way

- **The cascade must move forward.** A failed plan names its landing strategy, and the next plan starts
  *after* it (`failedAt + 1`). Starting from the beginning sent #155 and #176 back to round 1's failed landing.
- **A test counts only for its own plan, followers included.** At first a follower always took its
  primary's result. #490 and #492 then showed "broken" with a test of a plan that was no longer the current one.
- **Strict Dog-only / Boy-only rules.** A loose "the Dog departures pass" rule called #142 and #218 Dog-only.
  The rule now needs every Boy departure to fail and every Dog one to pass.
- **A plan that passed is kept** (`keepPassed`, 2026-12-07). A passing later landing strategy leaves no
  failure to step past, so the next plan started the cascade over; and a fix tested in place makes its own
  entrance look fine, so the next plan dropped it (#113, #378, #404, #436, #491–#529). The fix test re-ran
  the same 11 arrivals every round. The passed plan is now rebuilt from its notes; three rounds of
  `door:test-fixes` converged (0 untested).
- **Enter scripts leave through `0xA4`, not `start`.** The rule about thread-shared doors had to follow trigger
  calls (knowledge `opcodes/a4.md`).

### 4.7 Kept vanilla by choice: Dog-only doors and boss rooms (on by default)

Not broken, left out on purpose (`script-model/door-exclusions.ts`, owner 2026-12-07). Both are on by
default in the randomizer and in the World tab's **Door Rando** view (toggles *Exclude Dog-only doors*,
*Exclude boss rooms*). `--shuffle-dog-doors` / `--shuffle-boss-rooms` turn them off.

| Exclusion | Rule | US, seed 7 |
|---|---|---|
| Dog-only door | Either direction needs the Dog: `edge.character === 'dog'`, or the walk reached the entrance with the Dog only. Both directions stay, because the Boy can leave a vent he can never enter (Dog maze `0x73` ↔ `0x71`/`0x72`, Pyramid `0x55` ↔ `0x06`, pipe chutes into `0x3e`) | 50 doors |
| Boss room | Source or target is a boss room (`BOSS_ROOMS`, the graph's `boss_arena` role, or the walk's "arrival starts a boss fight") | 57 doors |

`BOSS_ROOMS` evidence: the room's scripts attach a death handler (`0x3F`, mask `0x0200`) to an entity
they spawn, and the handler sets the fight's "defeated" flag or leaves the room. Hubs where such a
handler only guards a room (`0x00`, `0x35`, `0x48`, `0x7E`) are not boss rooms. Unsure, left out:
`0x27` (graveyard fight flag), `0x65` (swamp: the defeat flag is written in `0x01`).

**Detour rooms follow the door they sit on** (`detourFollowers`, `door-randomizer/chaos.ts`). One trigger
can lead into a kept room under one condition and straight on otherwise: `0x38`'s north trigger goes to
the raptors fight `0x5c` (#218) before `ACT1_RAPTORS_FOUGHT` and to the village `0x25` (#219) after.
`0x5c`'s way out (#406) lands exactly where #219 lands. When #219 is shuffled, #406 runs #219's new
arrival, so the fight stays vanilla and the door around it is shuffled. The rule: a kept, unpaired exit
whose landing is the landing of one shuffled exit of another room, whose trigger also leads into the
kept exit's room. The World tab shows it as a follower.

**Gap:** the pipe side rooms `0x3e` have Dog-only entrances and ordinary ones. Their exits back to
`0x3d` (#288, #289) are not excluded, because the graph does not know which sub-room they leave from
([open-problems.md](open-problems.md) P2).

---

## 5. Caveats

- **Story state.** The walk starts from a fresh save. Rooms with no control on a fresh save are kept vanilla,
  not proven unfixable: a mid-game save may give control (pool-decisions §5).
- **The pipe chutes into `0x3e`.** They give control only with the Dog in control, even after their own
  Boy departure. The fix gives the Dog control; whether the Boy is then stuck has not been checked by hand.
- **`$2261` bits 0–1.** The knowledge entry reads them as barriers, the scripts and the walk as the party
  split (knowledge `wram/CHARM_FLAGS.md`).
- **Thread-shared doors.** When an enter script sends the party out through a door, a shuffled door sends
  it elsewhere. That is the door's meaning, but a story scene may expect the vanilla room.
- **A carry is written twice (2026-12-07, open).** The carry copies the write into the arrival but leaves
  the original at the trigger (only the moved prep is NOPed). The six ways out of the bug `0x17` write
  `ON_BUG_LEGS` (`$22EC` bit 2) before the door global (`$93:C460`…), so in chaos mode the flag is set when
  leaving the bug, wherever the door now leads, and again when landing on the legs. The owner wants it only
  on landing. NOPing every carried write at its trigger was tried and reverted: on seed 396725 it also
  moved story-looking writes (`Volcano - Viper commander spawn?`, `Swamp leafpad activated`, `$22F4:0`, …),
  and nothing static tells a signal from a story flag. `ON_BUG_LEGS` is written only by those six
  triggers and cleared by no script, and the Bugmuck enter script does not always write it, so
  `restingValues` misses it. Next step: a list of carried cells known to be signals (checked in the game),
  NOPed at the trigger in chaos mode, then a fix-test walk. The World tab shows the write under Departure
  ("the arrival writes it too").
