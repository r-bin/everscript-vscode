# Pool decisions: which transitions a door randomizer may shuffle (2026-12-07)

Back to [README.md](README.md) · [door-walk.md](door-walk.md) · [world-tab-audit.md](world-tab-audit.md) ·
[../plans/door-randomizer.md](../plans/door-randomizer.md)

The [door walk](door-walk.md) walked every exit of the US ROM in a headless emulator, then sent the
state each kind of exit leaves behind into every entrance. This page turns that run into decisions,
one per transition:
- **Remove:** the transition is not a door, so it stays out of the pool.
- **Cutscene:** the transition is a scene or an interaction, not a door.
- **Fix:** the transition is a door, but something must change before it can be shuffled.
- **Keep:** shuffle it.
- **Unverified:** a fresh save never reached it.

It also says what a **universal tool** needs: one that finds a game's exits and moves their logic into
the entrances.

`tools/door-randomizer/walk-classify.mts` makes every decision on this page; none is made by hand. It
writes one record per transition to `out/door-randomizer/pool.json` (`{ edgeId, role, group, reason,
detail }`). Rerun it after any change to the graph, the extractor or the walk (§5).

Each transition has two roles. The two can disagree: a door can be a fine exit and a broken entrance.

- **Exit:** its trigger. May walking through it go somewhere else?
- **Entrance:** its landing (the arrival script). Does it work after *any* exit, not only its vanilla one?

Edge numbers (`#n`) are the World tab's (`npm run door:graph`).

---

## 1. The universal tool: what the findings require

The pipeline exists in parts:

| Stage | Today | What the walk showed it needs |
|---|---|---|
| **1. Find the transitions** | `buildWorldGraph` (`script-model/world-graph.ts`): 906 edges | Tell doors from the transitions in §2 and §4 by rule, not by room id (§1.1) |
| **2. Split departure from arrival** | `extractEdgeExitScript` (`script-model/exit-block-audit.ts`) | Everything the target room reads belongs to the arrival (§1.2) |
| **3. Move the arrival** | `runDoorRandomizer` (`tools/door-randomizer/extract.mts`): 437 extracted (395 before v0.518.0) | Followers of a shared `load_map` (§3.6, resolved) |
| **4. Prove it** | `walk-doors.mts`: walk + exit × entrance matrix, cheats for exits a fresh save does not reach ([door-walk.md](door-walk.md) §1.1) | A mid-game save for the 4 rooms the cheats do not open (§5) |
| **5. Decide the pool** | `walk-classify.mts` → `pool.json` | The logic solver reads `pool.json` and the edges' story conditions |

### 1.1 Rules that find "not a door"

All of these are in `walk-classify.mts`. Each works from the graph and the walk, never from a room list.

| Rule | Detects |
|---|---|
| `sourceKind === 'enter'` | The room sends the party on as it loads: intro, story scene, debug |
| `sourceKind === 'attach_script'` | Hooks: Escape/Wings, the pyramid Select switch, boss death |
| `kind === 'windwalker_flight'` | Chosen in a menu, not walked |
| `sourceMap === targetMap` | Moves inside one room |
| B-trigger, the target's enter script goes back to the source under a condition, and the landing is off the map or no departure ever gets control there | **Camera trip**: a machine shows another room and returns |
| The walk took another edge of the same trigger, and that edge has the same target | Same door, counted once per state branch: merge |
| ... with another target | **Multi-target trigger**: the story state picks the room |
| The trigger ran (the step registered) but no room change on a fresh save | Gated branch or interaction |

### 1.2 What the arrival must own

From the matrix, an entrance only works after any exit when its arrival script sets all of these
itself.

| State | Why | Status |
|---|---|---|
| `IN_ANIMATION = 1` (`$22EB` bit 5) | Without it the enter script ignores the landing and uses the room's default spot. 6 arrivals do not land at all. | Required ([entrance-audit.md](entrance-audit.md)) |
| **Walk-in direction** (`$238F`) | Door globals write it during the *departure*. Without its own write an arrival inherits the last door's, and the player lands on the return trigger or in a dead pocket. | **Fixed v0.516.0**: hygiene writes the edge's own direction |
| **Walk-in length** | Directions `0x0A`–`0x0D` are the short walk-ins. Three landings are trapped with them (§3.2). | To do: per-entrance override |
| Who is in control (`$0F42`) | 20 Dog-maze entrances give no control to the Boy | To do: switch character or separate pools (§3.3) |
| Music restart | Without a restart, 113 of 216 connections keep the old area's song | Hygiene does it ([door-walk.md §6](door-walk.md#6-music)) |
| Room selectors and story flags the target reads | 14 entrances still fail with their own direction (§3.4) | To do (D4 in [progress.md](progress.md)) |
| Act invariants (dog form, currency, palette, `PACIFIED`, volume) | [plans §3](../plans/door-randomizer.md) | Hygiene does it |

The departure keeps:
- the fade;
- the walk-out (`walk_by_direct`);
- door sounds and objects;
- the source room's own story flags.

---

## 2. Remove from the pool

| Exit | Count | Transitions |
|---|---:|---|
| **Camera trips** | 3 | `#306 0x43→0x00`, `#307 0x43→0x44`, `#308 0x43→0x47`: the Omnitopia control-room machines. They set `0x22f8:3`, show the room and come back. |
| Moves inside one room | 257 | Stairs, ledges, the `0x3c` chamber teleports, the `0x4b` and `0x7d` inner triggers (`pool.json`) |
| Windwalker flights | 32 | `0x04`, `0x36`, `0x39`, `0x3a`, `0x46`: flight menu |
| Hooks | 39 | `#637`–`#675`: Escape/Wings, Select switch (`0x06`/`0x55`/`0x56`), boss deaths (`0x09`, `0x2a`, `0x3f`, `0x46`, `0x5c`, `0x6d`) |

Also leave the camera trips' *entrances* out (`#307`, `#308`, and `#312 0x45→0x43` into the control
room). No departure but their own gets control there.

---

## 3. Fix before shuffling

### 3.1 Walk-in direction: fixed in v0.516.0

| | Entrances |
|---|---|
| Proven by the rerun | `#114 0x1b→0x0a`, `#195 0x35→0x59`, `#414 0x5e→0x5d`, `#417`/`#418 0x5f→0x5d`, `#427 0x63→0x62`, `#610`/`#612 0x7c→0x7d`, `#628 0x7d→0x7b` |
| Probably fixed (they have a walk-in direction; rerun the matrix) | `#24 0x06→0x64`, `#39 0x06→0x2f`, `#194 0x35→0x69`, `#219 0x38→0x25`, `#428`/`#429 0x63→0x62`, `#451 0x68→0x30`, `#609`/`#611 0x7c→0x7d`, `#629`–`#631 0x7d→0x7b`, `#632 0x7d→0x7c` |

### 3.2 Landings: change the walk-in length, or move the landing

| Entrance | Walk-in now | Free way after landing | Fix |
|---|---|---|---|
| `#155 0x25→0x41` | `0x0D` (short north) | up, 21 px | **Longer walk-in:** direction 4 |
| `#402 0x5b→0x59` | `0x0A` (short east) | right, 16 px | **Longer walk-in:** direction 1 |
| `#436 0x66→0x69` | `0x0B` (short west) | down, 20 px | **Longer walk-in:** direction 2, or move the landing down a tile |
| `#91 0x17→0x67` | 2 (west) | left, 17 px | Move the landing one tile west |
| `#181 0x30→0x68` | 8 | down, 20 px | Move the landing one tile down |
| `#404 0x5b→0x25` | 2 (west) | up, 22 px | Move the landing one tile up |
| `#71 0x0e→0x0d`, `#79 0x11→0x0d`, `#412 0x5e→0x0d`, `#561 0x74→0x0d` | 3, 3, 4, 1 | none: every step sets off a trigger | All four land in the `0x0d` stair hall, among the four triggers that run without leaving (§4). Land outside that cluster. |
| `#61 0x0b→0x4d` | 4 | — | Lands on a trigger, ends in `0x4f`. Horace's scene room: rather keep it vanilla (§4). |
| `#289 0x3e→0x3d` | 5 (no walk) | — | Lands on a pipe trigger and goes back into the pipe maze. Move the landing off it. |

"Free way" is the most the character can walk in one direction, in 40 frames, without leaving the room.

### 3.3 Who is in control

| | Entrances | Fix |
|---|---|---|
| Dog-only | `#541`–`#560 0x73→0x71`/`0x72` (20 Dog-maze holes) | Pool them with Dog exits, or switch to the Dog in the arrival |
| Unclear | `#533`/`#534 0x72→0x71` fail only when the Dog arrives with the party split | Look into it |

`WorldEdge.character` does not mark these holes. The walk found them through the controlling
character of each vanilla departure (`$0F42`). The graph should learn the same.

### 3.4 Entrances that need what their vanilla exit set

These fail after every other Boy departure, even with their own walk-in direction. They read state
their exit writes before `load_map`, outside the extracted prep (D4):

| Entrances | Probably reads |
|---|---|
| `#120`, `#121`, `#123`, `#124` → `0x22` forest | The maze cell and template state ([Dark Forest tab](../../src/games/evermore/dark-forest/README.md)) |
| `#144`, `#162` → `0x29` main hall | The Collosia doorway selector |
| `#277`–`#281`, `#285`–`#287` `0x3d→0x3e` pipe chutes | `PIPE_DESTINATION_ID` and the chute state |

### 3.5 Entrances that fail after some exits

These run after some departures and not after others:
- `#19`, `#25 →0x2f`
- `#142`, `#145`, `#171`–`#173 →0x29`
- `#176 →0x6b`
- `#197 →0x69`
- `#253 →0x3e`
- `#329`, `#330 →0x00`
- `#340 →0x48`
- `#391 →0x06`
- `#458 →0x35`

Most fail only after departures that left `IN_ANIMATION` clear, which every arrival will set (§1.2).
`#218 0x38→0x5c` is the raptor fight. In a group of their own, `#595`–`#599 0x7b→0x74` fail only
without `IN_ANIMATION = 1`.

### 3.6 Exits the extractor skips

> **Resolved in v0.518.0:** all 437 trigger doors are extracted; shared `load_map`s are one door with followers ([door-fixes.md](door-fixes.md) §1). The list below is the state before.

These walk fine but share one `load_map` with other targets, so the extractor cannot move them in place:
- `#31`, `#32 0x06→0x55`
- `#113 0x1b→0x4f`
- `#361 0x51→0x25`
- `#487`–`#514`, `#521`, `#522 0x71→0x73`: the kitchen holes into the Dog maze
- `#617 0x7c→0x5d`
- `#618 0x7c→0x6e`

The universal tool needs the per-trigger form: a selector, or a table indexed by the trigger, instead of
one shared `load_map`.

---

## 4. Cutscenes and interactions, not doors

### Exits

| Kind | Transitions | What happens |
|---|---|---|
| Enter-script redirects | 81 (`pool.json`) | Intro, story scenes, debug branches: the room sends the party on |
| Multi-target trigger, story branch | `#53`, `#55 0x0a→0x09`: on a fresh save the trigger takes `#54`/`#56` to `0x08`. Also `#204 0x36→0x66` (took `#205`) and `#219 0x38→0x25` (took `#218`, the raptors) | The story state picks the room. Shuffle the normal branch, keep the story branch vanilla |
| Trigger runs, no room change | `#67`–`#70` in `0x0d`, `#193`/`#194` in `0x35`, `#632`/`#633` in `0x7d` | Dialogue or a story-gated branch on a fresh save |
| Doors with a departure scene | 54 (`pool.json`) | They stay doors: the scene stays with the exit |

The same-door branches (`#396`, `#397`, `#428`, `#429`, `#609`, `#611`, `#629`–`#631` and others: 9) are
kept, merged with the branch the walk took.

### Entrances

| Kind | Transitions |
|---|---|
| Boss fight on arrival | `#53`, `#55 →0x09` Aegis, `#331 0x48→0x46` lab; also `#119 0x1e→0x1d` Vigor and `#218 →0x5c` raptors |
| A fight the character can die in | `#325 0x48→0x4a` final boss, `#284 0x3d→0x3e` |
| No control on a fresh save (a scene, an NPC or a story event) | `#3`, `#152 →0x51` huts; `#69 →0x5e`; `#70`, `#76 →0x11`; `#73 →0x19` board; `#75`, `#235 →0x14` Tinker; `#156`, `#407 →0x38` intro area; `#169 →0x29`; `#178`, `#430 →0x06`; `#215 →0x7a`; `#295 →0x13`; `#399 →0x5a` Acid Rain giver; `#410 →0x7c`; `#439 →0x35`; `#460 →0x52`; `#463 →0x2f` camp; and the camera trips `#307`, `#308`, `#312` |

Keep these entrances out of the shuffle, or let the logic solver place them only after their story
event. In vanilla the player arrives when the scene makes sense. A randomizer can bring them there on
the first visit.

---

## 5. Not verified yet (150 exits)

| Why | Exits | How to verify |
|---|---:|---|
| Not reached on a fresh save (closed doors, obstacles, harness reach) | 87 | A mid-game save per act |
| The source room never gave control | 39 | Rooms `0x11`, `0x14`, `0x1e`, `0x22`, `0x46`, `0x52`, `0x55`, `0x56`, `0x58`, `0x5a`, `0x5c`; same save |
| Gated by a known condition | 24 | Set the condition from the edge's `preconditions` before walking |

Commands, in order (the walk and the matrix run under the heat governor):

```sh
npm run door:graph -- --json out/door-graph.json
npm run door:rando -- --spoiler out/door-randomizer/baseline-spoiler.json --dry-run
npm run govern -- -- node tools/door-randomizer/walk-doors.mts --cross both            # ~2.5 h
npm run govern -- -- node tools/door-randomizer/walk-doors.mts --rooms 00,01 --cross hygiene \
    --arrivals <ids> --json out/door-randomizer/walk-fix.json                           # proof of a fix
node tools/door-randomizer/walk-classify.mts > out/door-randomizer/pool.md              # writes pool.json
```

---

## 6. Counts (from `walk-classify.mts`)

| Exits | | Entrances (395 extracted arrivals) | |
|---|---:|---|---:|
| keep | 296 | keep | 275 |
| remove | 331 | fix | 91 |
| cutscene | 93 | cutscene | 29 |
| fix (extractor) | 36 | | |
| unverified | 150 | | |
