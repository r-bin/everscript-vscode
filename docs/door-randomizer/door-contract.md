# Door contract: what each connection must run so any door can lead anywhere (2026-12-07)

Back to [README.md](README.md) · [door-walk.md](door-walk.md) · [pool-decisions.md](pool-decisions.md) ·
[world-tab-audit.md](world-tab-audit.md)

The goal: any randomizer-compatible door can be connected to any other, and in the emulator the
player arrives, gets control, and hears the right music. This page answers three questions, from
the ROM (static) and from the [door walk](door-walk.md) (measured):

1. **The script per connection.** Which part of a door's script stays with the exit, and which part must
   run for the entrance?
2. **Missing commands.** Every compatible room can be the next room. What must the entrance's script
   set that it does not set today?
3. **Problem entrances.** Which entrances fail even when the exit prepares the room?

A **door contract** is the answer for one connection. Code: `buildDoorContract`
(`src/games/evermore/script-model/door-contract.ts`). It is shown in the World tab
(Exit Debug → **Doors** lens) and marked in the Scripts tab.

---

## 1. The two parts of a transition

Each door script has two parts, and the contract splits it into them:

| Part | Holds | Where it runs in a randomizer |
|---|---|---|
| **Exit part** | The walk-out, the fade, door objects and sounds, the source room's story flags. When the door calls a door global (`PREPARE_ROOM_CHANGE_*`), the call itself. | Stays at the trigger, unchanged |
| **Entrance part** | (a) **Hygiene**: commands the randomizer adds (walk-in direction, music, volume, palette, dog form, currency, `PACIFIED`).<br>(b) **Missing** commands: nothing sets them yet.<br>(c) **Moved** prep: the next-room writes, including the ones copied out of the door global (`IN_ANIMATION`, direction, selectors).<br>(d) `load_map` | Runs for whatever exit leads to this landing: the relocated arrival script in the 4th MB |

- The split comes from `extractEdgeExitScript` (`exit-block-audit.ts`).
- The hygiene comes from `arrivalHygieneOps`. It is the same list the randomizer encodes
  (`buildCrossActHygiene` in `tools/door-randomizer/chaos.mts` now only encodes it), so the World tab
  shows exactly the bytes a randomized ROM runs.
- Checked across every room and every combination of existing writes (65,536 cases): the encoding is
  byte-identical to the one before this change.

In the Scripts tab, an `exit_room` block marks its rows:
- **Grey** stripe: the exit part.
- **Green** stripe and tint: the entrance part.
- The block header counts both (`exit n`, `entrance m`).

The World tab's **Open in Scripts** opens the trigger script at the door's `load_map`.

---

## 2. What the next room needs (static)

For each connection, the contract lists what the target room's enter script reads. For each item it
says whose job it is. The reads come from the room's enter-script audit (`auditEnterScript`: the
handshake cells it reads, whether it checks `IN_ANIMATION` / `CHANGE_MUSIC`, whether it starts a song).
The writes come from the arrival's own prep, read through script-vm facts by address, never by text.

| Item | Needed when | Set by today | If nobody sets it |
|---|---|---|---|
| `IN_ANIMATION = 1` (`$7E:22EB` bit 5) | The room checks it | The door global, copied into the prep | **Missing**: the room ignores `load_map`'s spot and uses its default one (door-walk §4.3) |
| Walk-in direction (`$238F`) | Always | Door global, else hygiene (the edge's own direction) | Hygiene writes it |
| Music restart (`music_fade` + `CHANGE_MUSIC`) | The room checks `CHANGE_MUSIC` | Hygiene | Hygiene writes it |
| Volume, map palette | Always (unless the room sets volume) | Hygiene | Hygiene writes it |
| Dog form, currency, `PACIFIED` | The room does not set them itself | Hygiene, by act | Hygiene writes it |
| Room selectors (`DOORWAY_ARRIVAL`, `HUT_HOUSE_TO_ENTER`, `LOAD_EAST_CASTLE`, `$2357`, …) | The room reads them | The arrival's prep, for the selector that names *its* landing | **Stale**: the room keeps what the last door left |
| Character in control | The walk found a Dog-only or Boy-only entrance | The chaos fix: `player_control(dog/boy)` (opcode `0x98`) | **Missing** without the fix |

### What the static check found (US ROM, raw graph)

These counts cover only the 574 transitions that are doors (not self-loops, Windwalker flights or hooks).

- **Music.** Every target room either checks `CHANGE_MUSIC` or starts its own song. No room leaves the
  old song playing by design, so hygiene's restart is enough. The music errors the walk still sees
  (4 entrances, "another song after some exits") come from rooms whose song depends on story state.
- **`IN_ANIMATION` missing: 121 doors.**
  - The room checks it, but the arrival's prep never writes it.
  - In 30 of them nothing else is wrong. Those are the yellow `missing: IN_ANIMATION` connections.
  - The fix is one command in the entrance part (`IN_ANIMATION = 1;`).
  - The randomizer does **not** add it yet. Where vanilla lands at the default spot on purpose,
    forcing 1 would use `load_map`'s coordinates instead. Re-run the matrix for those arrivals before
    adding it to the hygiene.
- **Stale selectors.**
  - Hubs read several selectors. Each arrival sets only its own, so after a shuffle the others keep
    the last door's value. Examples: `DOORWAY_ARRIVAL` (67 doors), `Load east castle` (51), `Hut/house to enter` (39),
    `CASTLE_DOORWAY_ARRIVAL` (23), `$2357` (22).
  - A stale read only counts against a connection when the walk did not already prove its entrance
    after every departure class.
  - Resetting each one to its vanilla value is the next hygiene step. The value an arrival must have
    is the one its vanilla exit leaves, so it needs the walk's state snapshot per exit.

---

## 3. Which entrances are problematic (measured)

The guess was "none, because the exit has to prepare the room". That holds for most entrances, but
not for all:

| Problem | Entrances | Why no exit-side command fixes it |
|---|---|---|
| Trapped landing | 10: `#71 #79 #91 #155 #181 #402 #404 #412 #436 #561` | The spot or the walk-in length is wrong ([pool-decisions §3.2](pool-decisions.md)) |
| Lands on a trigger | `#61`, `#289` | The landing sits on another exit |
| Needs its vanilla exit's state | 14: `#120 #121 #123 #124` forest, `#144 #162` main hall, `#277`–`#281 #285`–`#287` pipe chutes | The room reads state the exit writes outside the extracted prep (D4). The contract shows it as a stale selector where the cell is known (`$24C3` pipe destination) |
| Dog-only | 20: `#541`–`#560` | Only the Dog gets control |
| No control / a scene / a fight | 22 + 5 | Story scenes, boss arenas, NPCs on a fresh save ([pool-decisions §4](pool-decisions.md)) |
| Fails after some exits | 18 | Mostly departures that left `IN_ANIMATION` clear; still red until rerun |

On the exit side:
- 80 enter-script redirects and 8 triggers that run without leaving are not doors.
- 4 branches of multi-target triggers are not doors either.
- 36 exits the extractor cannot move (shared `load_map`) are red too.

---

## 4. World tab: static compatibility in Debug mode

**Exit Debug** has two lenses:
- **Doors** (the default): this page.
- **Block quality**: the older lens, which shows how cleanly the exit block was identified.

The Doors lens colours every connection with `doorCompat`. A measured failure beats a static suspicion,
and evidence beats suspicion.

| Colour | Meaning | Raw graph |
|---|---|---:|
| Green | Walked, and the entrance worked after every departure class | 206 |
| Yellow | Commands are missing that the tool can add (`IN_ANIMATION`, stale selectors, a walk-in direction the matrix has not re-checked) | 62 |
| Red | A measured failure no arrival command fixes, or not a door in the randomizer's sense (redirects, extractor skips) | 215 |
| Blue, dashed | Nothing wrong statically, but the walk did not reach it (story gates, rooms without control on a fresh save) | 91 |
| Grey, dashed | Not a door (self-loops, Windwalker, hooks, camera trips) | 332 |

- Map Atlas triggers carry the same colour.
- The overview lists every reason with its edges.
- Clicking an edge shows its contract: **Departure** (the exit part, plus the trigger's own writes the
  randomizer leaves in place, noted when the arrival carries them too), **Arrival** (the entrance part as
  it runs, grouped: reset for any exit, missing, moved from the exit, chaos fix, load; a write that a
  later line overwrites is left out, and the later line says what it replaces), the checklist, and the
  measured outcome. The vanilla shape of the trigger is in the Scripts tab (Open in Scripts).
- Room selectors (`HUT_HOUSE_TO_ENTER = 5`, `ON_BUG_LEGS = 1`) are drawn at the landing in the target
  map, not at the trigger: they belong to the arrival (moved prep or carry). What the exit needs (Dog,
  conditions) stays at the trigger.

The measured part is `src/games/evermore/script-model/door-walk.json`.
- **What it holds:** observed outcomes only (groups, reasons, OK counts); no ROM bytes.
- **Keys:** each entry is keyed by transition (real rooms, trigger, `load_map` site, landing tile), so the
  split-forest graph finds it too (867 of 875 edges; the 8 forest-part edges are new).
- **ROM:** it is used only for the US ROM.
- **Regenerate** it after a new walk:

```sh
npm run build:ts
node tools/door-randomizer/walk-classify.mts --verdicts src/games/evermore/script-model/door-walk.json
```

---

## 5. The universal tool, revisited

[pool-decisions §1](pool-decisions.md) listed the stages. The contract adds stage 2½: **what the arrival must own**, per entrance,
as data the randomizer and the World tab share.

The four next steps this page listed (`IN_ANIMATION`, stale selectors, landing overrides, the character)
are done as the **chaos fix** of each connection, with a fix test that proves it: [door-fixes.md](door-fixes.md).
With a fix context (the World tab, the randomizer) the contract carries the fix: its commands are `FIX`
lines, its items `fixed`, and the colours follow the fix test (§4 of door-fixes.md). The counts in §3 and §4
above are the state before the fixes.
