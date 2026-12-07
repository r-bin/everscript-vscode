# Door walk: every exit walked, every entrance entered (2026-12-07)

Back to [README.md](README.md) · [entrance-audit.md](entrance-audit.md) · [progress.md](progress.md) ·
[world-tab-audit.md](world-tab-audit.md)

This page answers four questions about the World tab's connections, from a headless run of the real game:

1. Which connections get the player stuck, break the music, or fail in other ways?
2. Are there generic problems? Should the music always restart? Do some entrances have to move?
3. Which "exits" are not exits?
4. Does the player have control after the entrance animation?

The [entrance audit](entrance-audit.md) entered every arrival through one door (`0x25` step-on #10).
This walk goes further. It walks every exit trigger in its own room, then sends what that exit hands
over into every arrival.

---

## 1. How it was tested

`tools/door-randomizer/walk-doors.mts` (US ROM, headless `snes9x2005-wasm`, fresh save, about 10.7 M
frames, 2 h 17 min under the heat governor). How the harness works: [README](../../tools/door-randomizer/README.md#door-walk).

0. **The start of the game.** The harness boots straight into the hub `0x25`, so it sets the jungle
   landing's flag (`$22AB` bit `$40`, set by every real game before its first door). Before
   2026-12-07 it did not, and every arrival into `0x38` replayed the landing (#156, #407: "scene").
1. **The harness ROM.** The extractor (`runDoorRandomizer`, vanilla wiring) moves every randomisable
   exit's `load_map` into the 4th MB. The walk then points each of those call sites at a stub that
   writes the edge id and calls one **probe** script. The probe stops the exit at the point of
   hand-over, waits for the host to name an arrival, and runs it. So each exit is walked once, frozen
   in a snapshot, and can then go to any entrance.
2. **The walk.** For each of the 786 trigger exits (step-on and B):
   - enter the source room through a real arrival (several are tried until one gives control);
   - switch to the Dog or the Boy when the edge needs one character;
   - set the exit's gate (its preconditions that carry a write: one flag, one cell read as a truth
     value, or one cell `==` / `!=` a constant), so a branch a fresh save does not take fires as itself
     (since 2026-12-07);
   - walk onto the trigger from each side, or press B in it;
   - if that does not fire it, cheat (§1.1);
   - take the exit's own arrival;
   - judge it.
3. **Judging an arrival.**
   - It landed when the room is the target and `IN_ANIMATION` is clear.
   - The player **has control** when the character stands still on its own and the d-pad moves it
     at least 6 px (B is tapped through dialogue after 120 frames, up to 1,800 frames).
   - **TRAPPED**: no direction moves the character more than 24 px without leaving the room.
   - Music: the song id `$0E4D`, the volume `$9A`, the fade `$9B` and a leftover `CHANGE_MUSIC`.
4. **The matrix.** Exits are grouped by what they hand over:
   - the music (playing, fading out, or dimmed without a fade);
   - `IN_ANIMATION`;
   - who is in control;
   - the party split (`$2261`);
   - the map palette.

   The 404 exits that fired form 9 classes. One snapshot per class went into all 395 arrivals:
   - **with** the cross-act hygiene chaos mode adds: 3,555 runs;
   - **without** it, for the two common classes: 790 runs.

   A full 395 × 395 run would be about 50 hours; the classes cover the same hand-over states.

### 1.1 Cheats for exits a fresh save cannot reach (2026-12-07)

108 exits were untested: the trigger never fired, or the source room never gave control. The walk now
alters WRAM (and, for a frame, the running ROM) to reach them. Each exit records the cheats it needed
(`cheats` in the walk JSON); the World tab shows them in the walk's text. How each works:
[tools/door-randomizer/README.md](../../tools/door-randomizer/README.md#door-walk).

| Cheat (the main one an exit needed) | What it does | Exits |
|---|---|---:|
| Teleport onto the trigger | Character in the box, partner beside it, step-on gate forced (`$8F:B07E BNE` → `BRA`), gate flags written every frame | 54 |
| Run the trigger | The step-on table pointer `$1064` aimed for one frame at a one-record table holding the trigger's id, around the character | 14 (Metroplex `0x48` terminals, `0x43`, `0x54`, `0x06` #26) |
| Dog alone | `$2261` bit 1 for Dog-only exits (the Dog-maze holes test it in `$98:8C46`) | 5 (`0x72` holes) |
| Skip first-visit scenes | Enter the source room with every flag its enter script tests as `if! (!flag)` set | 3 (`0x11`, `0x5a`) |
| Teleport from a room with its scene running | The landing kept without control, then the teleport | 2 (`0x5c` raptors) |
| Gate set (the widened writer: truth values, `!=`) | Only the gate | 1 (#562) |
| None | The source room gave control in today's harness (`0x55`, `0x56`, `0x58`); the full walk predates v0.518–v0.521 | 8 |

**Result: 87 of the 108 now fire through their own exit and are judged like the others** (their own
arrival: 78 OK, 6 no control, 2 trapped, 1 bounced). 21 stay
unverified, each with its reason (`pool.json`):
- **Source room without control, even with its scenes skipped** (8): `0x14`, `0x1e` (Vigor),
  `0x22` (forest maze state), `0x46` (lab). During a scene the step-on gate does not run, so neither
  cheat fires anything there.
- **A cheat set off something else** (6): `0x0d` #67–#70 (a story box over the hall sends the party
  to `0x11`), #342 and #370 left the room without their extracted exit. An extracted exit always reaches
  the probe, so landing in the right room this way is no proof.
- **Not fired even teleported or run in place** (6): #215 (`0x37`, the script plays a scene first),
  #335–#337 (`0x48`), #340 (`0x49`: needs `$2264` bit 5 or `$22EB` bit 3, an `||` gate the graph
  does not record), #565 (`0x74` prison: `$2351` must equal the cell number, tested in a subroutine).
- **Gated** (1): #564 (`0x74` cell 2 → `0x7B`): the graph's gate is `PRISON_TOWN_EXIT != 0`, but the
  cell leaves only when it equals 2; the walk wrote 1 (§1.2).

A cheat is not the game: a cheated exit proves its departure and arrival, not that a player can reach
the trigger.

### 1.2 What the cheated walk found (2026-12-07)

**Arrivals of the newly walked exits.** 78 of 87 OK. The others, after their own vanilla departure:

| Exit | Outcome | Note |
|---|---|---|
| #178 `0x2f` → `0x06`, #391 `0x58` → `0x06` | no control | the pyramid outside: party split or scene (as #178 in §3.1) |
| #39 `0x06` → `0x2f` | no control | the camp (`#463` into it has no control either, §3.1) |
| #169 `0x2a` → `0x29` | no control | Collosia main hall (§3.1 lists the same arrival) |
| #331 `0x48` → `0x46` | no control | the Professor's lab: story scene |
| #566 `0x74` → `0x12` | no control | prison cell 3, east castle (`routines/ivor_prison_cell_exit.md`) |
| #412 `0x5e` → `0x0d` | trapped | the `0x0d` stair-hall pocket (§3.2) |
| #529 `0x72` → `0x73` | trapped | a Dog-maze cell (by design, §3.2) |
| #460 `0x69` → `0x52` | bounced | ends in `0x50` |

**Engine facts** (written into the knowledge entries for `$2429`, `$1064`, and
[map_collision_mechanics.md](../map-format/map_collision_mechanics.md) §7.1):
- The step-on gate (`$8F:B078`) reads the collision word `+0x3C` that the same frame has just
  recomputed: writing bit 14 there beforehand does nothing.
- After the character is moved by a write, the gate skips it for up to 7 frames (room `0x17`).
- During a scene the gate does not run at all: no cheat fires a step-on box in a room without control.
- In `0x48`, B never reaches the B-box search: a check at `$8F:CE15` (`JSR $ABED`) refuses it first.
- Some rooms clear a gate flag every frame: `0x18` clears `$22E9` bit 3, so the gate must be written
  again on each frame the trigger is forced.

**Script facts** (knowledge entries in `localizations/knowledge/`):
- *Door scripts wait for both characters.* Many exits walk the Boy and the Dog to a spot and `wait` for
  both (#162 `$97:A931`, #1, #310, #373): a Boy teleported alone hangs there. The cheat puts the partner
  12 px beside him (not on the same pixel: stacked, neither can move).
- *Gates hidden in calls.* The graph's preconditions miss tests made inside a called script that
  return through a cell:
  - the `0x72` holes refuse everyone unless the Dog is alone (`$2261` bit 1;
    `routines/ivor_dog_maze_hole_gate_72.md`, stricter than the `0x71` gate);
  - the prison cells (`0x74`) leave only by the cell number written to `$2351` (to `0x79`) or
    `$234F` (to `0x7B`, or `0x12` from cell 3). The graph also lists 5 branches no cell can take:
    #563, #567, #569, #572, #575 (`routines/ivor_prison_cell_exit.md`).
- *`||` gates.* `0x49` #340 runs only if `$2264` bit 5 or `$22EB` bit 3 is set; the graph records
  neither.
- *What the scene flags are.* `0x11`'s is `$22DF` bit 6 (its first-visit scene, `$98:EBE0`). `0x5A`'s
  is `$2258` bit 0, Acid Rain known: the room is the formula's giver, and the gift scene `$93:AE82`
  plays while the formula is unknown. `0x52`'s (`$22DC` bit 3, `$2273` bit 5) let the walk in, but its
  exit #370 then left through a scene.
- *Overlapping story boxes.* In the `0x0d` stair hall every teleport (#67–#70) sets off a story box that
  sends the party to `0x11`: the doors under it are tested only with that story state past.
- *Contradiction.* `$2261` bit 1 reads as "the Boy away" in every door script, but `CHARM_FLAGS` lists
  it as "Barrier active on Boy". Marked disputed there.

**Limits.**
- This is a fresh save, cheated where §1.1 says. Exits behind story flags, closed doors or bosses are not reached. In a
  randomizer the player can reach any room early, so fresh-save results still matter.
- "Did not fire" can also mean the harness could not reach the trigger.
- snes9x is never the accuracy reference (`reference-emulators` skill). This walk finds candidates;
  MesenCE confirms them.

---

## 2. Results of the walk (786 trigger exits)

| Outcome | Exits | What it means |
|---|---:|---|
| Fired and arrived, control back | 272 | OK |
| Fired, then ran another branch's exit | 19 | Multi-target triggers (`0x0a` → Aegis, `0x7c`/`0x7d`, `0x59`): the branch depends on state |
| Fired, no room change | 55 | See §5: 47 self-loops in `0x3c`/`0x4b`/`0x7d`, plus 8 doors (`0x0d` ×4, `0x35` ×2, `0x7d` ×2) |
| Arrived without control | 22 | §3.1 |
| Arrived trapped | 19 | §3.2 |
| Bounced or ended elsewhere | 16 | §3.3 |
| Died on arrival | 1 | `#82 0x13 → 0x20` Timberdrake clearing (fresh-save fight) |
| Did not fire | 321 | 179 self-loops, 28 Windwalker flights (they need the flight menu), 39 with known conditions, 75 others (closed doors, story gates, Dog-only holes whose script checks a flag) |
| Source room never gave control | 61 | 11 rooms (§3.4) |

The table is the walk before the cheats; §1.1 has what the cheats added.

### 2.1 What the matrix shows (with hygiene)

| Departure class (representative exit) | OK | No control | Trapped | Bounced | Other |
|---|---:|---:|---:|---:|---:|
| music playing, Boy (`#3`) | 297 | 75 | 12 | 11 | 0 |
| music fading, Boy (`#1`) | 298 | 75 | 11 | 11 | 0 |
| music dimmed (hut), Boy (`#61`) | 296 | 76 | 12 | 11 | 0 |
| fading, `IN_ANIMATION` clear (`#120`) | 320 | 62 | 11 | 2 | 0 |
| playing, `IN_ANIMATION` clear (`#144`) | 310 | 65 | 11 | 2 | 6 no landing, 1 died |
| fading, palette 7 (`#323`) | 296 | 76 | 12 | 11 | 0 |
| playing, palette 7 (`#463`) | 295 | 78 | 11 | 11 | 0 |
| fading, Dog in control (`#520`) | 338 | 40 | 14 | 2 | 1 died |
| fading, Dog in control, party split (`#541`) | 319 | 48 | 15 | 11 | 2 died |

Of the 395 arrivals:
- **39 fail after every departure.** The problem is in the entrance itself (§3).
- **81 fail after some departures only.** They depend on what the exit hands over (§4).

---

## 3. Entrances that fail whatever came before

### 3.1 No control after the entrance (fresh save)

| Arrival | Why (from the run; the reason is a reading of the room, to confirm in MesenCE) |
|---|---|
| `#53`, `#55` `0x0a` → `0x09` Aegis | boss fight starts |
| `#119` `0x1e` → `0x1d` Vigor | boss fight starts |
| `#218` `0x38` → `0x5c` raptors | boss fight starts |
| `#156`, `#407` → `0x38` | first-visit intro of the start area; `#190` gets control only after 1,392 frames of B |
| `#3`, `#152` → `0x51` huts | `#147` into the same room works: depends on the hut and its selector |
| `#69` `0x0d` → `0x5e` Verminator, `#70`/`#76` → `0x11` queen's room | story scenes (Gothica) |
| `#73` `0x0f` → `0x19` board | the chess board |
| `#75`, `#235` → `0x14` Tinker's room | story scene |
| `#178` `0x2f` → `0x06`, `#430` `0x64` → `0x06` | pyramid outside: party split or scene |
| `#215` `0x37` → `0x7a` | one-way drop (sewer outlet) |
| `#295` `0x40` → `0x13` | sewer exit |
| `#307` → `0x44`, `#308` → `0x47`, `#312` → `0x43` | the control-room camera trips (§5) |
| `#331` `0x48` → `0x46` Professor's lab | story scene |
| `#399` `0x59` → `0x5a` Acid Rain giver | NPC scene |
| `#410` `0x5d` → `0x7c` | `#468` into the same room works |
| `#439` `0x67` → `0x35` | cave hub (selector) |
| `#460` `0x69` → `0x52` | volcano top |
| `#463` `0x6b` → `0x2f` | camp scene |
| `#277`–`#287` `0x3d` → `0x3e` (9 chutes) | no control after every pipe chute in the walk |
| `#169` `0x2a` → `0x29` | main hall (Collosia), sometimes no landing |

### 3.2 Trapped on arrival (24 px or less of free movement)

`#71 0x0e→0x0d`, `#79 0x11→0x0d`, `#412 0x5e→0x0d` and `#561 0x74→0x0d` all land in the `0x0d`
stair hall: one pocket for four doors. Also trapped:
- `#91 0x17→0x67`
- `#155 0x25→0x41`
- `#181 0x30→0x68`
- `#402 0x5b→0x59`
- `#404 0x5b→0x25`
- `#436 0x66→0x69`
- `#590 0x79→0x6e`: every direction leaves the room again

The Dog maze arrivals `0x71→0x73` (`#489`–`#522`) are trapped by design: the cells are tight.

### 3.3 Bounced, or ended in another room

- `#61 0x0b → 0x4d` ends in `0x4f`: Horace's scene sends the party on.
- `#289 0x3e → 0x3d`: back in the pipe maze.
- `#352 0x4f → 0x2e` ends in `0x0b`.
- `#107 0x1a → 0x78` ends in `0x21`; `#108 0x1a → 0x21` ends in `0x78` (cutscene branch).
- `#617 0x7c → 0x5d` ends in `0x6e`.
- `#41 0x07 → 0x35`, `#121 0x1f → 0x22`, `#172 0x2c → 0x29`, and seven self-loops in `0x4b`/`0x4f`/`0x57`
  end in `0x25`, the room the walk booted into. A plausible reading: a pit, quicksand or fall
  respawns the party at a stored entry point that the walk never set. **Unverified.**

### 3.4 Rooms the walk could not stand in

Every arrival into them gave no control on a fresh save:
- `0x11` queen's room
- `0x14` Tinker's room
- `0x1e` holding room
- `0x22` forest
- `0x46` lab
- `0x52` volcano top
- `0x55`/`0x56` pyramid (split party)
- `0x58` Rimsala
- `0x5a` Acid Rain giver
- `0x5c` raptors

Their 61 exits were untested. Today `0x11`, `0x55`, `0x56`, `0x58`, `0x5a` and `0x5c` give their exits up
(§1.1); `0x14`, `0x1e`, `0x22` and `0x46` do not, nor `0x52`'s #370 (its scene leaves without the exit).

---

## 4. Generic problems (what the matrix adds)

### 4.1 The walk-in direction belongs to the arrival (fixed in this commit)

**Fixed:** `buildCrossActHygiene` now writes the edge's own direction (`tools/door-randomizer/chaos.mts`).

- **The cause.** Door globals write `TRANSITION_ENTER_DIRECTION` (`$238F`) during the *departure*
  ([world-tab-audit §1](world-tab-audit.md)). An arrival without its own write keeps the direction
  of whatever door was taken. Hygiene used to write 0 (no walk-in) instead.
- **The symptom.** The player stands on the return trigger (bounce) or in a dead pocket (no control).
- **The evidence.**
  - These arrivals were all OK in the walk (their own departure) and failed after every other departure.
  - With the edge's own direction, **9 of the 10** with a known direction pass after both main departure
    classes: `#114`, `#195`, `#414`, `#417`, `#418`, `#427`, `#610`, `#612` and `#628`
    (`out/door-randomizer/walk-fix.json`).

### 4.2 Who is in control

The Dog-maze arrivals (`#541`–`#560`, `0x73 → 0x71`/`0x72`) work only when the **Dog** arrives. With the
Boy in control there is no control at all. `#533`/`#534` into `0x71` fail the other way round. A
randomizer must:
- either keep Dog-only and Boy-only entrances in their own pools,
- or switch the character in the arrival.

The graph already knows which edges need which character (`WorldEdge.character`: 52 Dog, 34 Boy).

### 4.3 `IN_ANIMATION` must be 1

After a departure that left `IN_ANIMATION` clear (`#120`, `#144`), the enter scripts ignore
`load_map`'s point and put the party at the room's default spot. Fewer arrivals fail that way
(62 against 75), because the default spots are safe. But the entrance is then not the one chosen,
and 6 arrivals do not land at all. Every arrival must set `IN_ANIMATION = 1`, as the
[entrance audit](entrance-audit.md) asked.

### 4.4 Arrivals that need the vanilla source's state

These fail after any other departure, even with their direction right:
- `#120`/`#124` → `0x22` forest: maze state
- `#144` → `0x29`
- `#312` → `0x43`
- `#39` → `0x2f`

They read state their vanilla exit sets before `load_map`, outside the extracted prep. They need that
state carried into the arrival (D4 in [progress.md](progress.md)).

---

## 5. Exits that are not exits

| Kind | Exits | What happens |
|---|---|---|
| **Camera trips** | `0x43` control room B #2–#5 → `0x00`, `0x44`, `0x47` | The machine sets flag `0x22f8:3`, loads the other room (`0x44` off the map at (252, 255)) to show it, and that room's enter script sends the party straight back to `0x43`. Arriving there from anywhere else: no control. Leave them out of every pool. |
| **Self-loops** | 179 (258 edges in the graph) | Moves inside one room (stairs, ledges, `0x3c` chamber teleports): 47 fire without a room change. |
| **Doors that fire but stay** | `0x0d` step-on #0–#3, `0x35` #1 (→ `0x69`), `0x7d` #7 (→ `0x7c`) | The trigger runs, no `load_map` on a fresh save: story-gated branches. |
| **Multi-target triggers** | `0x0a` #6/#7 (→ Aegis, `#54`/`#56`), `0x7c` #1/#2, `0x7d` #6, `0x59` #27/#28, `0x63` #0 | One trigger, the branch picks the target: the graph's edges are branches, not doors. |
| **Windwalker** | 28 edges | Need the flight menu; not walkable. |

---

## 6. Music

| | Departure leaves music playing | Departure fades out |
|---|---|---|
| No hygiene: another song than the same arrival in vanilla | **113 of 216** | 5 of 215 |
| Hygiene (`CHANGE_MUSIC = 1` + fade when the room checks it) | 5 of 214 | 5 of 215 |

The 5 that differ every time are rooms whose song depends on story state.

- **The walk itself:** only `#190 0x33 → 0x38` leaves `CHANGE_MUSIC` set (song 8 playing). The other
  271 OK arrivals clear it.
- **Volume:** rooms set their own volume in vanilla (`0x1c`, `0x08`, `0x26` at 100, `0x68` at 226),
  so a lower volume is not a bug by itself.

**Should we always restart the music?** Yes, whenever the shuffled connection crosses into another
song. Without it half of all connections keep the old area's song. What hygiene does today:
- It restarts the music for every room that checks `CHANGE_MUSIC`, even when the same song plays.
  That costs an audible restart on doors that stay in one area.
- The better rule, "restart only when the target's song differs", cannot be read at run time: a
  script expression cannot read `$7E:0E4D` (save-area reads are 24-bit and reach `$7F`,
  [expression-eval.md](../disassembly/script-vm/expression-eval.md)).
- **Done at seed time instead (2026-12-07, `script-model/door-music.ts`).** The wiring is known when
  the seed is built. Each room's song is the `music(id)` behind its `CHANGE_MUSIC` test, and each
  departure either runs `music_fade_out` or not. Same song and no fade: the arrival keeps the song
  (no fade, `CHANGE_MUSIC = 0` after the prep). See [open-problems.md](open-problems.md) P4 and the
  music test below.

### 6.1 The music test (`walk-doors.mts --own music`)

Every exit whose own connection keeps its song, walked into the chaos arrival that keeps it, and the
same exits into today's restarting arrival (`--own hygiene`). `judgeArrival` records the lowest volume
and the sound-driver commands sent until control (`$2143` each time the `$2142` counter moves).
US ROM, 2026-12-07, 83 exits keep their song (71 fired from a fresh save):

| Arrival | OK | Volume never below the departure's | Music-change commands (`$1A`, `$28`, `$06`) |
|---|---:|---:|---:|
| Keeps the song (chaos, this change) | 65 | 64 | 0 |
| Restarts it (chaos before) | 57 | 1 | 7 |

- The one dip on the keeping side is `#158 0x25 → 0x26`: `0x26` sets its own volume (100), as in vanilla.
- The 8 more OK on the keeping side are the pipe chutes into `0x3e` (#277–#287, #289): the `music`
  arrival carries the connection's chaos fix (Dog control), the `hygiene` arrival does not. Not music.
- Sampling the ports once a frame can miss a command the game clears within the frame: the absence of
  commands is evidence, not proof. Listen in the game to confirm (`out/door-randomizer/walk-music-*.json`).

### 6.2 What counts as a wrong song (2026-12-07)

A wrong song is one **the departure decides**: the arrival plays one song after some departure classes and
another after the rest, because the last room's song kept playing. `walk-classify.mts` counts the runs
that play another song than the arrival's most common one (`musicWrong`).

| Arrivals, US walk | Same song after every departure class | Song depends on the departure |
|---|---:|---:|
| Plain (vanilla prep, no restart) | 165 | **140** of 305 |
| Hygiene (restarts the music) | 358 | 0 |
| Chaos fix test (restart or keep, per connection) | 161 | 0 |

The rule before compared each run with the song of **the same exit's vanilla arrival**. That flagged 9
connections as yellow whose arrival was right: their vanilla exit keeps the last area's song across the
border, and the restarted room plays its own. Each of those songs is the one the room plays through its
other vanilla entrances:

| Exit | Vanilla, through this exit | After the restart = through the room's other entrances |
|---|---:|---:|
| #21 `0x05` → `0x2b` | 30 (the song of `0x05`) | 51 (as from `0x29`) |
| #122 `0x20` → `0x13` | 16 | 51 (as from `0x12`) |
| #173 `0x2d` → `0x29` | 50 | 14 (as from `0x23`, `0x24`, `0x2b`, `0x2c`, `0x28`) |
| #180 `0x30` → `0x68` | 45 | 19 (as from `0x07`, `0x30`'s other doors, `0x4f`) |
| #408, #409 `0x5d` → `0x5f` | 48 | 50 (as from `0x5e`) |
| #579 `0x75` → `0x74` | 45 | 57 (as from `0x12`, `0x7b`) |
| #617 `0x7c` → `0x5d` | 52 | 48 (as from `0x5e`, `0x5f`) |
| #618 `0x7c` → `0x6e` | 52 | 58 (as from `0x6f`, `0x78`) |
| #413 `0x5e` → `0x60` | 50 | 45 (the only entrance: the room's own song behind `CHANGE_MUSIC`) |

Song ids here are the walk's (`judgeArrival`'s `song`, the sound driver's); `roomSong`
(`script-model/door-music.ts`) numbers songs by the script's `music(id)` operand, another scale (`0x2b`: 104).

---

## 7. Should entrances move?

Yes, a few. These land the player where an unprepared arrival traps or blocks them:

| Entrance | Proposal |
|---|---|
| `0x0d` stair hall (`#71`, `#79`, `#412`, `#561`: four doors, one pocket) | Land one tile further into the hall, or give each door its own walk-in |
| `0x41` from `#155`, `0x68` from `#181`, `0x59` from `#402`, `0x25` from `#404`, `0x69` from `#436`, `0x67` from `#91` | Move the landing one or two tiles away from the wall or ledge (each has under 24 px of free movement) |
| `0x6e` from `#590` | Every direction leaves the room again: move the landing off the triggers |
| Boss arenas, first-visit scenes (§3.1) | Not a landing problem: keep them out of the shuffle, or give the logic solver their story requirements |

The walk-in fix (§4.1) removes the bounces at `0x5d`, `0x62`, `0x7b`/`0x7c` and `0x7d` without
moving anything.

---

## 8. Next steps

The decision per transition (remove, cutscene, fix, keep), made by `walk-classify.mts`, is in
[pool-decisions.md](pool-decisions.md).

1. Re-run the matrix with the walk-in fix for all classes (`npm run govern -- -- node
   tools/door-randomizer/walk-doors.mts --cross hygiene`, about 70 min).
2. Pools: Dog-only and Boy-only entrances apart; camera trips, multi-target triggers and Windwalker
   flights out.
3. Carry the source state for the arrivals in §4.4 (D4).
4. The 21 exits the cheats do not reach (§1.1): a mid-game save for `0x14`, `0x1e`, `0x22`, `0x46`;
   preconditions read through calls and `||` gates for #340, #565.
5. Confirm §3.1 and §3.3 in MesenCE.
