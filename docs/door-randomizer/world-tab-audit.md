# World tab audit for a door randomizer (2026-12-06)

Back to [README.md](README.md) · [progress.md](progress.md) · [../plans/door-randomizer.md](../plans/door-randomizer.md)

This page checks the World tab (`buildWorldGraph`, `src/games/evermore/script-model/world-graph.ts`)
against what a door randomizer needs. It answers four questions:

1. Does the exit split keep the departure animation with the exit, and move the arrival with the entrance?
2. Why are so many connections marked "review" or "unmatched", and how do we fix that?
3. Do cutscenes, the intro above all, stay exactly as in vanilla?
4. Can all of a connection's logic move to the entered room without moving any vanilla script?

All numbers come from the US ROM, `npm run door:graph -- --json` at `v0.500.0`. "Prototype" means a
throwaway script that was not committed. Its method is described here so the result can be
rebuilt in `transition-audit.ts`.

The tab's header, as it reads today: **Randomisable 494** doors (301 optimal · 193 review),
**1:1 Pairs 184** (456 matched / 330 unmatched triggers), **Next-Room Prep** 554 optimal · 352 review.

---

## 1. Departure vs arrival: the exit split is coarser than the game's

### What the game does (read from the ROM)

Door exits call one of 22 global scripts, `0x19`–`0x2E` and `0x31` (`$92:9EC0`..`$92:A03B`).
Each global does two unrelated jobs:

```text
global 0x1B:  IN_ANIMATION = 1; TRANSITION_ENTER_DIRECTION = 4;   ← arrival  (room B)
              fade_out(); walk_by_direct(script_owner(), -2, 0);  ← departure (room A)
              sleep(16);
```

- **Departure (stays with exit A):** `fade_out`, a 1–2 tile walk of `script_owner()` toward the
  door, then `sleep(16)`.
- **Arrival (moves with entrance B):** `IN_ANIMATION = 1` and `TRANSITION_ENTER_DIRECTION = n`.
  The destination's enter script calls `FADE_IN` (global `0x36`, `$92:A050`). `FADE_IN` reads that
  direction and walks the active character 2–3 tiles into the room, with the partner behind (19
  values: `1`/`0x0A` east, `2`/`0x0B` west, `3`/`0x0C`/`6`/`7`/`8` south, `4`/`0x0D` north, `0x0E`
  south then west, `0x10`/`0x11` diagonals, `5`/`9`/`0x0F` no walk, `0x12` fall in from above).
  It then clears the direction to 0.

The two halves are independent. In vanilla they often point different ways: `0x1B` walks west out
and in again walking north, `0x20` walks east out and south in, `0x2D` walks south out and
arrives with direction 8. A shuffled door must therefore keep exit A's walk-out and use
entrance B's walk-in.

| Global | Departure walk (dx, dy) | Arrival direction |
|---|---|---|
| `0x19` | (−2, 0) | 2 (west) |
| `0x1A` | (−2, 0) | `0x0B` (west, short) |
| `0x1B` | (−2, 0) | 4 (north) |
| `0x1C` | (−2, 0) | 3 (south) |
| `0x1D` | (2, 0) | 1 (east) |
| `0x1E` | (2, 0) | `0x0A` (east, short) |
| `0x1F` | (2, 0) | 4 |
| `0x20` | (2, 0) | 3 |
| `0x21` | (0, 2) | 3 |
| `0x22` | (0, 2) | `0x0C` (south, short) |
| `0x23` | (0, 2) | `0x0E` (south then west) |
| `0x24` | (0, 2) | 2 |
| `0x25` | (0, 2) | 1 |
| `0x26` | (0, −2) | 4 |
| `0x27` | (0, −2) | `0x0D` (north, short) |
| `0x28` | (0, −2) | 1 |
| `0x29` | (0, −2) | 2 |
| `0x2A` | (0, −2) | 3 |
| `0x2B` | (0, −1) | 7 |
| `0x2C` | (0, −1) | 8 |
| `0x2D` | (0, 1) | 8 |
| `0x2E` | none (`freeze_boy_and_dog`) | 5 (no walk) |
| `0x31` | none (freeze + `sound(GORE_FLOWER)`) | 9 (no walk; no `IN_ANIMATION`) |
| `0x2F` | (0, −1), no fade | 6 |
| `0x30` | (0, 1), no fade, `unfreeze_mask(8)` | none |

### What the audit does today

`decomposeExitPaths` treats every `call_id(<door global>)` as one **departure** line. It reads the
arrival direction out of the global into `enterDirection`, but the line stays on the source side.

| How the 494 randomisable exits run their transition | Exits | Split today |
|---|---:|---|
| Call a fused door global | 435 | ❌ The arrival half (`IN_ANIMATION`, direction) is shown under "Stays w/ Source → Departure". "Relocate w/ Dest" shows only the selector writes and `load_map`. |
| Same body written out inline (e.g. `0x19` step-on #0 walks (2, 2)) | 55 | ✅ `IN_ANIMATION`/direction go to destination prep. The walk and fade stay with the source. |
| No arrival direction at all (Dark Forest `0x1F`/`0x20`/`0x21`→`0x22`, `0x24`→`0x29`, `0x37`→`0x7A`, final boss `0x4A`) | 10 | ✅ Correct: they arrive with direction 0 (no walk). |

64 of the 435 also walk inline before the global, e.g. `0x0C` step-on #0:
`walk_by_direct(script_owner(), 0, 3)` and then `call_id(0x2E)`. That walk is a departure line, and
the audit already classifies it as such.

Globals `0x2F` and `0x30` are not recognised as door globals because neither fades out and `0x30`
sets no direction. Their calls land in `unknownPreOps`.

### Fix

- **Model:** expand each call to a door global into two virtual lines:
  `depart(dx, dy)` in the `departure` phase and `arrive(dir)` in the `destination_prep` phase. Keep
  the instruction's address, so the listing still points at the real `call_id`. Derive the
  (walk, direction) pairs from the globals' bytes, as `inspectTransitionGlobals` already does, never
  from a hand table. Accept `0x2F`/`0x30` as door globals when they walk `script_owner()` and set,
  or leave alone, the direction.
- **UI:** "Relocate w/ Dest" then shows `arrive(4)` and "Departure" shows `depart(-2, 0)`. A door is
  "optimal" only when *both* halves are found.

---

## 2. Why connections look sketchy, and how to fix it

### 2.1 "Review" (193 of 494): an allow-list where a data-flow check belongs

A path is "review" as soon as one write before `load_map` falls outside a short allow-list:
`HANDSHAKE_CELLS`, `HANDSHAKE_FLAGS` and `SCENE_CAMERA_CELLS` in `classify.ts`. The question that
actually matters for each write is whether the next room reads it. The audit never asks it.

Where the 193 fall:

| Cluster | Edges | What the "unknown" ops really are |
|---|---:|---|
| Ivor Tower Dog holes `0x71`/`0x72` ↔ `0x73` | 61 | `$7E:24B3/24B5/24B7` (named `TRAJECTORY_*`) used as **scratch** by the hole scripts. One of them returns the "refused" verdict (§2.4). `ACTIVE_CHAR_X/Y` scratch, `player_control(dog())`. |
| Omnitopia ducts and transporters | 34 | Crawl animation: `TRANSIT_ORIGIN/DEST` coordinate pairs, the grate objects, `DOG PALETTE`, `attribute_bit`, the `async $92:DED8` lift (Boy and Dog rise together). `TARGET_X/Y` (`$7E:23B9`) is walk-to scratch. `$7E:24FF..2505` holds the Boy's and Dog's positions for the alarm room. |
| Desert pits and sand | 18 | Fall-in animation scratch (`ACTIVE_CHAR_X/Y`, `TRANSIT_ORIGIN`), `FALLING_INTO_A_PIT`, `$7E:23DB`, `DESERT WRAP` |
| Pyramid split `0x06`/`0x55`/`0x56`/`0x58` | 15 | Who is controlled (`camera_on_dog()` branches), `BOY/DOG_UNAVAILABLE`, `PYRAMID_*`: real arrival state |
| Volcano pipes `0x3D`→`0x3E` | 12 | `TRAJECTORY_*` parameters for `PIPE_FALL_TRAJECTORY` (the departure arc) |
| Other | 53 | Story-flag resets in the source (Fire Eyes' village `0x25`/`0x5C`: 16 flags), single real handshakes the list lacks (`$7E:234C` ship cabins, `$7E:24F7` Dark Forest, `$22EC:1`/`:6`, `$22F5:2`, `DOGGO_CLOSE`, `$22EF:5`), camera bounds `$7E:23E9/23ED` (`0x74`→`0x79`) |

**Fix: classify every write by liveness, not by name.** For each write on an exit path before
`load_map`:

1. **Departure scratch:** it is read again on the source side before `load_map`, by the exit's own
   animation calls (`PIPE_FALL_TRAJECTORY`, the duct crawl, the hole drop). → stays with the exit.
2. **Destination prep:** the destination room reads it before writing it itself (an "upward-exposed
   read"), in its enter script or in any of its trigger scripts. → moves with the entrance.
3. **Neither:** a persistent side effect of leaving (story flags, "visited" bits). → stays with the
   exit. A shuffle cannot break it.

**Prototype result.** The check ran on the first-access order (address order, local calls followed)
of each destination room's scripts:

- 851 of the 941 "unknown" writes on the 193 review edges are never read by the destination before
  it writes them.
- The 90 that are read are the real handshakes, which the allow-list misses: `$7E:234C`, `$7E:24F7`,
  `$22EC:1/2/6`, `$22F8:3`, `$7E:2350`, `$7E:2385/2387`, `$7E:24FF..2505`, among others.
- With that alone, 55 edges become clean. 64 more are held back only by untagged presentation
  opcodes. The remaining 74 become clean once their live writes move to destination prep
  automatically.
- A first version that counted any read in the destination as "live" misclassified the Dog maze:
  `0x73`'s enter script *writes* `$7E:24B3/24B5` before reading them, as scratch for the Dog's
  position. The order of access matters, and address order is only an approximation. The real
  implementation should walk `paths()` in execution order.

**Untagged opcodes:** `player_control`, `attribute_bit`, `shake_screen`, `apply_screen_layers` and
`write_word_at` are presentation (`OPCODE_TAGS` in `classify.ts`). A `call_async` of a script that
only animates (`$92:DED8`) is departure. Coordinate-pair writes (`tilePair`) need the same liveness
check as plain writes.

### 2.2 "Unmatched" (330): mostly not doors, the rest a matcher that is too strict

| Group | Triggers | Cause |
|---|---:|---|
| Same-room transitions (`A → A`) | 169 | Not doors. They should not count in the denominator. (88 *matched* triggers are also same-room chamber pairs, which is why "456 matched" does not equal 2 × 184 pairs.) |
| Windwalker flights | 20 | Excluded pool, correctly |
| The reverse trigger already pairs with a sibling | 70 | **Many-to-one.** The pairing in `pairDoorEdges` needs a *mutual* best match, so when several triggers land on one spot, only one of them gets a pair. Examples: the 14 Ivor holes in `0x71` → one landing in `0x73`; the Desert `0x4F` 19-rect edge → `0x2E`; the Dark Forest maze `0x22` → `0x1F`/`0x20`/`0x21`; `0x74` step-on #26–31 → `0x12`; `0x7B`/`0x7C` → `0x7D` |
| The reverse trigger's best match is a duplicate of this edge | 14 | **Branch duplicates.** One trigger produces several edges with the same landing that differ only by a selector value written on another branch (`0x7B`→`0x74` #0 ×5, `0x7D`→`0x7B` #6 ×3). 92 trigger edges share trigger + landing with another edge. |
| The reverse lands far away | 19 | Shared interiors where the way out is not the way in: the duct exits `0x48`→`0x44`/`0x00`/`0x54`/`0x42` come out of a different hatch than you went in; `0x74`→`0x7B`; Windwalker landings in `0x46` |
| No reverse room at all | 24 | Real one-way drops |

**Fix:**

- Collapse branch duplicates into one edge with a list of alternative guards.
- Pair *doorways* (trigger groups) by assignment, allowing N:1, instead of mutual best.
- Give every multi-subroom map one node per (map, selector value), i.e. one per logical room.
  Pair duct entrances and exits through the `DUCT_ENTRANCE_SECTOR_ID` value written on the way in.
- In the header, show doors only. Self-loops and Windwalker flights get their own line.

### 2.3 "Randomisable" (494) is too wide

The count is the sum of the pools `coupled_door` (300), `shared_interior` (82), `selector_hub` (30)
and `one_way` (82). The `one_way` pool includes 52 one-way **cutscene doors** and the Dog holes.
A first randomizer should count coupled doors and selector hubs, and show one-way drops on a
separate line.

### 2.4 Character-locked passages: Dog-only holes, Boy-led ducts

The owner asked whether the Dog's passages can be shuffled at all. The scripts answer it:

- **The Ivor Tower holes (`0x71`/`0x72` → `0x73` Dog maze) are Dog-only.**
  - Each hole trigger first calls `$98:819B`. If the Boy is the active character (and still
    available), it shows a text box, walks him back off the hole and refuses. It also refuses the
    Dog while `QUEEN_S_KEY_ON_DOG` is set. It returns the verdict in the scratch cell `$7E:24B3`, and
    the trigger then runs `if (TRAJECTORY_INITIAL_VY) return;`.
  - On success, `$98:8675` runs: `player_control(dog())`, the Dog walks into the hole and falls
    (`SANDPIT_SWALLOW`, the screen dims), `FADE_OUT_STOP_MUSIC`, then `HUT_HOUSE_TO_ENTER = 0x96`.
    From there the Dog plays alone.
  - The gate lives in a called script and returns through a cell, so no guard on the edge
    mentions the Dog. That is why the audit sees neither the restriction nor the meaning of
    `$7E:24B3`.
  - 81 randomisable edges sit inside `0x70`–`0x73`, 61 of them "review".
  - **Recommendation:** these edges are not general doors. They need the Dog active, with the Boy
    left behind, and they change who is played. Exclude them from the door pool, or shuffle them
    only among themselves, with the maze kept whole and its exits leading back up.
- **The Omnitopia ducts (`0x48` Metroplex) are not Dog-only.**
  - Going in, `$92:DED8` raises the Boy *and* the Dog.
  - The duct exits and transporters (`0x48`→…, `0x43`→…) start with
    `if (active() == dog()) return;`, so they fire only while the **Boy** is the active character.
  - They can be shuffled within a duct pool, with "Boy active" as a logic requirement. The player
    can switch characters, unless the party is split.
- **The Pyramid (`0x06`/`0x55`/`0x56`):** the same trigger leads to a different place depending on
  `camera_on_dog()`. These are character-dependent edges and stay an atomic subgraph, as
  [../plans/door-randomizer.md](../plans/door-randomizer.md) §5.4 already says.
- **To build:** a `characterGate` field on `WorldEdge` (`dog-only`, `boy-active`, `by-character`).
  It is found by following the calls a trigger makes before `load_map`, not only its own guards.
  `detectCharacterGate` in `classify.ts` only looks at guard expressions.

---

## 3. Cutscenes, the intro above all

**The intro does not go through a single door trigger.** Every hop is an enter-script redirect or
an attached hook (pools `cutscene_excluded` / `special_hook`):

- `0x31` (title, town 1965) → `0x02` → `0x32` → `0x03` → `0x46` lab.
- Pressing Start on the title skips straight to `0x31` → `0x38`: `load_map(FLOWERS, 70, 137)`.
- `0x46` → `0x38` is reached through an `attach_script` hook. The graph labels it
  `boss_death_exit` from the hook mask (`0x0200`/`0x0300`). **The label is suspect**: the lab has no
  boss fight before planetfall. To check.

**The game tells a door arrival from a cutscene arrival through `IN_ANIMATION`.** Room `0x38`'s
enter script runs `if (IN_ANIMATION) skip; teleport_party((0x46, 0x89));`. A cutscene load leaves
`IN_ANIMATION = 0` and gets the room's default spawn. A door sets it to 1 and keeps the `load_map`
coordinates. 121 of 126 enter scripts test it. The five that don't (`0x02`, `0x1D`, `0x31`, `0x32`,
`0x61`) are cutscene or boot rooms.

**Rules that keep cutscenes identical:**

1. Only replace `load_map`s that sit in randomisable *trigger* exits. Never replace those in enter
   scripts, attached hooks or globals (Escape, credits, attract mode).
2. Any new arrival logic, such as an enter hook at `$8C:CE99`, must check its *own* flag, set only
   by the portal opcode and cleared on use. Checking `IN_ANIMATION` is not enough: non-door
   loads set it too (the Dark Forest maze exits set it with no direction, `$99:C3EA`).
3. Proof:
   - The identity shuffle table must play replay 01 (mandatory; it covers the intro) identically
     against MesenCE.
   - **Caveat:** a new opcode handler costs cycles, and the engine is cycle-sensitive (`prove
     --strict`), so a byte-different identity build may desync replays even when it is correct.
     Plan for either a build switch that emits the vanilla `load_map` bytes for identity, or a
     per-room-arrival state comparison in place of a frame-exact replay.

**The "Multi-Room Cutscenes (57)" panel is mostly noise.** `traceCutsceneChains` follows
enter-redirect edges without checking that their guards can hold together, so it stitches debug and
Windwalker landing branches onto the intro. For example, chain #0
`0x02 → 0x32 → 0x03 → 0x46 → 0x38 → 0x25 → 0x36 → 0x3A → 0x08 → 0x1E` runs through `0x25 → 0x36`,
which needs `debug`, and `0x36 → 0x3A`, which needs `IN_ANIMATION = 0` after a door arrival.

**Fix:** evaluate guards against the state the incoming edge leaves behind: `IN_ANIMATION` (0 after
an enter redirect, 1 after a door), `DEBUG = 0`, `RUNNING_SHOWCASE = 0`, `INSIDE_OUTRO` fixed per
chain. Drop edges that only a debug build can take.

---

## 4. Moving the logic into the entered room without moving vanilla scripts

Yes. And it can be done **in place**, because the opcode sizes allow it:

- `load_map` (`0x22`) is **5 bytes**: opcode, x, y, map word.
- A portal opcode `enter_portal(u16 exit_id, u16 vanilla_entrance_id)` is also 5 bytes. It can
  overwrite each randomisable `load_map` byte-for-byte. No script moves, no pointer changes, and
  the CDL, recomp and Ghidra addresses stay valid.
  - The second operand gives the vanilla destination with no table lookup, for identity builds and
    as a fallback.
  - Free opcode numbers: [../todo/custom-opcodes.md](../todo/custom-opcodes.md) (40 free table
    entries).

What stays in exit A, untouched: its guards, the source preamble, the door global with its
departure walk, the inline walks, its selector writes, then `enter_portal`.

What the portal does, using the entrance record of the shuffled target B:

1. **Overwrite** the arrival state that A's own code just staged: `TRANSITION_ENTER_DIRECTION`,
   B's selector cells and flags, `IN_ANIMATION = 1`. This works because the last write wins, so
   A's stale direction and selector never reach B.
2. Settle music: if A did not stop the music and B's act or track differs, fade it out and set
   `CHANGE_MUSIC = 1`. 285 exits call `FADE_OUT_STOP_MUSIC`; the rest rely on staying in the same
   area.
3. Set the portal flag, then run the vanilla `load_map` path with B's (map, x, y).
4. B's enter script runs unchanged. The act invariants (dog breed, currency, palette, `PACIFIED`,
   music volume) are applied by the pre-enter hook while the portal flag is set
   ([../plans/door-randomizer.md](../plans/door-randomizer.md) §3).

**Generate the entrance records, don't hand-write them.**

- An entrance record is the list of arrival writes that the liveness check in §2.1 finds live in B,
  plus B's vanilla direction and landing. This replaces the plan's fixed `selector_kind` enum with
  `(address, mask, value)` triples.
- It also covers the arrival state the enum never named: `OMNITOPIA_DUCT_EXIT_ARRIVAL`,
  `DOORWAY_ARRIVAL`, and the saved Boy/Dog positions `$7E:24FF..2505` for the alarm room.

**A stale selector of A is harmless if one invariant holds**, and the tool can check it from the
ROM: for every selector cell *X*, the only rooms that read *X* before writing it are the rooms of
*X*, and every vanilla edge into those rooms writes *X*.

**What does not fit this model:**

- The Dog holes (§2.4): they change the controlled character.
- The Pyramid: the destination depends on who is controlled.
- Exits whose `load_map` sits in a shared subroutine: Dark Forest `$99:AF97`…, Ivor `$98:86FD`. One
  `load_map` then serves several exits. They need a `RETURN_EXIT_ID`, or a portal id per call site,
  written just before the call.

---

## 4b. Built in v0.502.0: requirements and room selectors in the World tab

`script-model/edge-conditions.ts` reads every path to an edge's load, with constant propagation, so
a gate that returns through a cell prunes the impossible paths. Per edge:

- **`character`**: `dog` / `boy` when every path names who is active, or when, with the party
  together and the room as on arrival, only one character reaches the load. Ivor holes → Dog,
  Metroplex duct exits → Boy, Pyramid edges split by `camera_on_dog()`.
- **`preconditions`** (true on every path) and **`alternativeConditions`**: flags, values, room
  state (temp area), money. Examples: Thraxx's chamber exits need `THRAXX_DEAD`; `0x2C`→`0x29` needs
  `RUINS_SE_SWITCH_ACTIVATED`; shared interiors show which door you came in by
  (`HUT_HOUSE_TO_ENTER == 1`).
- **`roomSelectors`**: writes on the path that the destination's enter script reads before writing.
  This is the 1:N case: `PIPE_DESTINATION_ID = n`, `CAVE_ENTRANCE_ID`, `OMNITOPIA_DUCT_EXIT_ARRIVAL`,
  `TARGET_X = 1..3` into `0x5D`, `$7E:24B3` into `0x71`.

The tab shows them as a **Requirements** chip (edge colours), trigger markers in Map Atlas
(🐕 / 👦 / 🔒), selector pills under the trigger of lit edges, badges on exit rows, and an inspector
section.

New facts:
- Volcano pipes `0x3D` #30–#32 write **no** `PIPE_DESTINATION_ID`. They land by coordinates only and
  leave the previous value in place.
- `$7E:24B3` is shared scratch with four meanings
  (`localizations/knowledge/wram/SCRIPT_SCRATCH_24B3.md`).

Limits:
- The order of the enter script's reads is approximated by address order.
- 179 edges, mostly same-room transitions found by walking, have no path to analyse
  (`conditionsKnown: false`).

## 5. Work list

| # | Change | Where | Clears |
|---|---|---|---|
| W1 | ✅ v0.517.0 by the door contract (`extractEdgeExitScript` copies the arrival half out of the global, [door-contract.md](door-contract.md)). Was: split door-global calls into `depart(dx, dy)` and `arrive(dir)`; accept `0x2F`/`0x30` | `transition-audit.ts`, `world-tab/webview/world-inspector-format.dom.ts` | §1 |
| W2 | Liveness classification of pre-`load_map` writes and `tilePair`s (execution order via `paths()`) | `transition-audit.ts` | most of the 193 "review" |
| W3 | Tag the presentation opcodes; `call_async` of animation-only scripts → departure | `classify.ts` | 64 "review" |
| W4 | ✅ v0.502.0 `character` on edges, following calls. Still to do: Dog-hole and Pyramid pools out of the door pool | `world-graph.ts`, `world-graph-pairing.ts` | §2.4 |
| W5 | Collapse branch duplicates; N:1 doorway assignment; (map, selector) nodes; duct pairing by sector | `world-graph-pairing.ts` | ~100 "unmatched" |
| W6 | Header counts doors only (no self-loops, no Windwalker; one-way on its own line) | `world-inspector-format.dom.ts` | misleading totals |
| W7 | Guard-consistent chain tracing (`IN_ANIMATION`, `DEBUG`, showcase, outro); guards are text without polarity, so build it on per-path conditions ([world-from-scripts.md](world-from-scripts.md) §3.1) | `world-graph-pairing.ts` | §3 noise |
| W8 | Check the selector invariant (§4) from the ROM; report violations | new check in `script-model` | proof for in-place portals |
| W9 | Check the hook mask behind `0x46` → `0x38` (`boss_death_exit` label) | `world-graph-pairing.ts` | §3 |
