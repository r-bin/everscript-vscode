# Door Randomizer for Secret of Evermore — Architectural Analysis & Design

> Status: **design & architectural analysis.** Grounded in the US ROM's script VM (`docs/scripts/`), room-enter disassembly (`docs/disassembly/engine-core/room-enter.md`), and Open Evermore (`docs/open-evermore/`). Phase 0 audit is built; implementation of Phases 1–4 is not yet started — see [`docs/door-randomizer/progress.md`](../door-randomizer/progress.md) for current readiness and block-detection evaluation.

---

## 1. Goal & Comparison to Zelda 3 (ALttP) Door Randomizer

A Zelda 3 (*A Link to the Past*) door/entrance randomizer shuffles where doorways, stairs, caves, and dungeon transitions lead while keeping the game completable through a logic solver.

Why Zelda 3 makes this clean:
- **Exits and entrances are separate tables.** ALttP has a declarative **Entrance Table** (`EntranceID → {room, scroll/quadrant, x, y, direction, layer, music, flags}`). A door or stair simply points to an `EntranceID`; shuffling doors only rewrites an `ExitID → EntranceID` table.
- **Rooms prepare themselves from entrance metadata.** When Link enters an entrance, the engine sets camera bounds, layer, and music from the destination entrance record, not from ad-hoc code in the previous room.

**Secret of Evermore has no entrance table** ([arrivals.md](../scripts/arrivals.md)):
- Across the 127 rooms (`0x00`–`0x7E`, room `0x15` has no enter script), there are **589 statically reachable `load_map` (`0x22`) instructions** (`soe://rom/assets/scripts/opcodes/22.md`) and **605 extracted transitions** (`src/games/evermore/script-model/doors.ts`).
- An "entrance" only exists implicitly as `load_map(map_and_entrance, tile_x, tile_y)` inside *another* room's script, preceded by whatever WRAM writes and global calls that specific trigger happened to run.
- Worse, **one map ID frequently houses multiple logical rooms** (9 huts in `0x51`, 6 caves in `0x35`, 17 Metroplex duct segments in `0x48`, both Ebon Keep and Ivor Tower interiors in `0x7D`, 10 volcano pipe rooms in `0x3E`), selected via WRAM variables staged *before* `load_map`.

### Mapping Zelda 3 Randomizer Modes to Evermore

| Mode | Zelda 3 Equivalent | Evermore Scope | Feasibility |
|---|---|---|---|
| **Overworld / Entrance Shuffle** | Entrance Rando (Simple / Full) | Shuffle outer doors of huts, caves, shops, houses, and dungeon entrances; dungeon interiors keep vanilla topology | **Best first milestone** |
| **Basic Dungeon Door Shuffle** | Basic Door Rando | Shuffle doors inside each dungeon independently (Bugmuck, Halls of Collosia, Volcano, Ebon Keep, Ivor Tower, Omnitopia) | **Medium** (must isolate Boy/Dog split rooms) |
| **Crossed Door Shuffle** | Crossed Door Rando | Mix doors across acts and dungeons | **Hard** (requires cross-act invariant normalization: Dog form, currency, palette, music) |
| **Coupled vs Decoupled (Insanity)** | Coupled / Insanity | Coupled keeps A↔B symmetric; Decoupled turns every doorway into a directed portal | Coupled first; Decoupled requires a stronger graph/Escape failsafe |

---

## 2. How Vanilla Evermore Transitions Actually Work

```mermaid
flowchart TD
    T["Step-on trigger ($8F:ACB1, bit 14, latch $7E:2429) or B-trigger"]
    --> P["Source-side preamble (freeze, door object, sound, story gate)"]
    --> G["Exit global call_id(PREPARE_ROOM_CHANGE_*)<br/>sets IN_ANIMATION=1, TRANSITION_ENTER_DIRECTION, fade_out, exit walk"]
    --> S["Destination-prep writes (HUT_HOUSE_TO_ENTER, CAVE_ENTRANCE_ID, LOAD_EAST_CASTLE, ...)"]
    --> L["0x22 load_map(map, x, y) at $8C:DB71<br/>writes 16-bit $7E:0ADB, calls reset_per_room_state ($90:8E90), places party at (x*8, y*8)"]
    --> E["script_start_room_enter_script ($8C:CE99)<br/>$92:801B + 5 * room -> Enter Script runs"]
    --> F["Enter script checks IN_ANIMATION, sets camera bounds, music, spawns, objects"]
    --> FI["FADE_IN ($92:A050, global 0x36)<br/>consumes TRANSITION_ENTER_DIRECTION, walks/falls party in, resets dir = 0"]
```

### Real Anatomy of Vanilla Door Triggers

Inspecting the decoded scripts shows four distinct patterns that any randomizer design must handle:

1. **Standard doorway mixing source-exit, coupled global, and destination-prep** — Room `0x7B` step-on #4 (`$98:C39F`):
   - Source exit: `freeze(active()); object[3] = 1; yield(); sound(DOOR); sleep(8);`
   - Coupled global: `call_id(PREPARE_ROOM_CHANGE_NORTH_EXIT_SOUTH_ENTRANCE_OUTDOOR_INDOOR);` (`0x26`)
   - Destination prep: `(Byte)HUT_HOUSE_TO_ENTER = 1;`
   - Transition: `load_map(IVOR_EBON_HOUSES, 202, 83);` (`0x7D`)
2. **Story-gate guard & source-room cleanup** — Room `0x25` step-on #9 (`$94:BEAD`):
   - Gates exit on `THRAXX_DEAD && !VILLAGE_POST_THRAXX_MESSAGE_SHOWN` (plays Fire Eyes cutscene instead of leaving).
   - Calls `$92:CC2B` to reset village NPC dialogue flags on exit, then calls `FADE_OUT_STOP_MUSIC`, `PREPARE_ROOM_CHANGE_*`, and `load_map(0x41, 7, 77)`.
3. **Volume restoration without music stop** — Room `0x51` step-on #1 (`$94:D0A7`):
   - Room `0x51`'s enter script dims music (`music_volume(39%)`) inside huts (`$94:E4C5`); the hut exit restores `music_volume(100%)` before leaving without stopping the track.
4. **One trigger box serving multiple logical exits** —
   - Room `0x35` step-on #1 (`$94:A1FF`): checks `(Byte)CAVE_ENTRANCE_ID == 3` vs `== 5` because two separate Antiqua caves share one physical chamber and one exit trigger leading to two different spots on Volcano Path (`0x69`).
   - Room `0x7D` (`$98:DD5C`): branches on `(Byte)HUT_HOUSE_TO_ENTER == 6` vs `== 7` to land on different coordinates in `0x7C`.
   - Room `0x7C` step-on #8 (`$98:C78A`): branches on `LOAD_EAST_CASTLE` to load either Ebon Keep (`0x5D`) or Ivor Tower (`0x6E`).

### Critical Discovery: Decoupling `PREPARE_ROOM_CHANGE_*` and `FADE_IN` (`$92:A050`)

Global scripts `$92:9F40..$92:A04B` (such as `0x21`, `0x27` `door_exit_prepare`, `0x2E` `room_exit_stopped`) **fuse departure and arrival into one call**:
- **Departure half** (belongs to **Exit A**): `fade_out()`, `walk_by_direct(script_owner(), dx, dy)` (or `freeze_boy_and_dog()`), `sleep(16)`.
- **Arrival half** (belongs to **Entrance B**): sets `IN_ANIMATION = 1` (`$7E:22EB` bit 5) and `TRANSITION_ENTER_DIRECTION = dir` (`$7E:238F`).

In the destination room, `FADE_IN` (`$92:A050`, global `0x36`) switches on **19 values** of `TRANSITION_ENTER_DIRECTION` (`0`, `1..4`, `5`, `6..9`, `0x0A..0x12`, including `0x0E` L-shaped walk and `0x12` vertical fall-in with `FALL` animation and `velocity = -32`), waits for characters, unfreezes them, and resets `TRANSITION_ENTER_DIRECTION = 0`.

**Why this matters for shuffling:** If Exit A (say, walking south out of a hut, `TRANSITION_ENTER_DIRECTION = 0x0C` / south) is wired to Entrance B (say, an east cave entrance where the player must walk west into the room), keeping Exit A's `TRANSITION_ENTER_DIRECTION` will walk the player straight back into Exit A's return trigger or into a solid wall. **Departure animation must stay with Exit A; `TRANSITION_ENTER_DIRECTION` and `IN_ANIMATION = 1` must move to Entrance B.**

---

## 3. Inter-Room Handshake State & Cross-Act Invariants

`reset_per_room_state` (`$90:8E90`) clears collision, triggers, screen shake, and `TEMP_COMPILER_ARENA` (`$7E:2834..$7E:28FB`, 200 bytes) — and clears only bit 0 of `$7E:22EB`. Everything else in WRAM survives `load_map`.

### Verified Handshake Variables Crossing `load_map`

| WRAM | Name | Role Across Transition | Shuffling Implication |
|---|---|---|---|
| `$7E:0ADB` | `CURRENT_ROOM_ID` | 16-bit room ID written by `0x22` (`load_map`). Read as 16-bit index into `$9F:FDE7 + id*4` and `$92:801B + id*5`. | **Do not hijack `$0ADC` (high byte)** for a room-version byte — `reset_per_room_state` reads `$0ADB` as a 16-bit word, so nonzero `$0ADC` indexes out of bounds. |
| `$7E:22EB` bit 5 | `IN_ANIMATION` (flag `0x49D`) | Checked at top of enter scripts; when `0`, enter script runs `teleport_party(default)` and `FADE_OUT_STOP_MUSIC`; when `1`, keeps `load_map` coords and clears bit to `0`. | Must be `1` when arriving through any shuffled portal so `load_map` landing coordinates are honored. |
| `$7E:238F` | `TRANSITION_ENTER_DIRECTION` | Consumed by `FADE_IN` (`$92:A050`) to walk/fall Boy & Dog into the room, then cleared to `0`. | Must be owned by the **destination entrance**, not the source exit. |
| `$7E:238D` | `CHANGE_MUSIC` | Set to `1` by `FADE_OUT_STOP_MUSIC` (`$92:9E0C`); cleared to `0` by `FADE_IN_START_MUSIC` (`$92:9E12`). | Enter scripts skip `music(...)` when `0`. **Cross-act doors must force `FADE_OUT_STOP_MUSIC` (or `CHANGE_MUSIC = 1`)** or the old act's music keeps playing. |
| `$7E:234B` | `HUT_HOUSE_TO_ENTER` | Subroom selector for `0x51` (9 Prehistoria huts), `0x63` (3 Ivor trailers), and `0x7D` (Ebon Keep / Ivor Tower houses). | Cannot be inferred from `(x, y)` alone; sets `MAP_X_START/END`, spawns, gourds, and exit branches. |
| `$7E:234D` / `$234E` | `CAVE_ENTRANCE_ID` / `CAVE_EXIT_SECTOR_ID` | Selector (`1..6` / `1..5`) for shared Antiqua/Prehistoria caves map `0x35`. | Caves 3 and 5 share one chamber and one exit trigger (`$94:A1FF`). |
| `$7E:22DD` bit 6 | `LOAD_EAST_CASTLE` (flag `0x42E`) | Selects Ebon Keep vs Ivor Tower in `0x74`, `0x7B`, `0x7C`, `0x7D`. | Toggles music, spawns, object states, palette (`0x74`), and north-door destinations. |
| `$7E:24C3` | `PIPE_DESTINATION_ID` | Volcano pipe chute selector (`1..10`) from `0x3D` into `0x3E`. | Controls landing pad and gate objects in `0x3E`. |
| `$7E:24FD` / `$22F8` bit 2 | `DUCT_ENTRANCE_SECTOR_ID` / `OMNITOPIA_DUCT_EXIT_ARRIVAL` | Omnitopia duct portal (`1..17`) into `0x48` and exit-hatch arrival flag back to exterior Omnitopia rooms. | All 17 Metroplex entrances execute identical `load_map(0x48, 15, 17)` — distinguished **only** by `$24FD`. |
| `$7E:2357` / `$2358` | `PYRAMID_CURRENT_LEVEL` / `PYRAMID_ENTRANCE_SECTOR` | Tracks Boy/Dog split level and entrance sector in Great Pyramid (`0x06`, `0x55`, `0x56`). | Room `0x56` hides Boy/Dog (`BOY_UNAVAILABLE` / `DOG_UNAVAILABLE`) if level/sector != 2! |
| `$7E:22EB` bit 6 | `DOORWAY_ARRIVAL` | Arrival branch latch between connected rooms (28 uses across 12 rooms). | Part of destination entrance prep. |
| `$7E:22EC` bit 4 | `CASTLE_DOORWAY_ARRIVAL` | Castle interior doorway arrival flag (`0x7D`). | Part of destination entrance prep. |
| `$7E:22EB` bit 4 | Quicksand Field route handoff (`0x10`) | Passed from `0x5B`/`0x67` into `0x59` and cleared on east/south exits. | Part of `0x59` arrival state. |
| `$7E:2551` | `WARP_RETURN_FLAG` | Warp/return branch word (`0x00`, `0x01`, `0xFF`). | Used in select transitions (`$94:A591`, etc.). |

> [!IMPORTANT]
> **`TEMP_COMPILER_ARENA` (`$7E:2834..$7E:28FB`) is wiped on every room load.** Any new `PORTAL_ID`, `ROOM_VERSION`, or `RETURN_EXIT_ID` variable used across `load_map` **must** live in non-cleared WRAM — e.g. allocated via Open Evermore's `wram/` kind or inside verified-free WRAM such as `$7E:ADFE..$7E:FFFD` ([unused-wram.md](../unused-wram.md), keeping `$7E:FFFE..$7E:FFFF` at `$0000`).

### Cross-Act Invariants Missing from Many Vanilla Enter Scripts

Inspecting rooms across acts reveals that vanilla enter scripts rely on the *previous* room having already set act-wide state:
- **Dog breed (`CHANGE_DOGGO`, `$7E:2443`):** Set in `0x51` (Wolf), `0x56` (Greyhound), `0x74` (Poodle), `0x48`/`0x54` (Toaster), but **omitted** in rooms like `0x63` (Ivor Tower trailers). Crossing from Prehistoria straight into `0x63` leaves a Wolf instead of a Poodle.
- **Currency (`CURRENCY_CURRENT`, `$7E:2348`):** Set in `0x48`/`0x54` (Credits) and `0x7D` (Gold Coins), but **omitted** in `0x51`, `0x56`, `0x63`, `0x74`, `0x35`, `0x36`.
- **Combat & music volume (`PACIFIED` `$7E:23BF`, `music_volume` `0x86`):** Huts in `0x51` set `PACIFIED = True` and `music_volume(39%)`; leaving via a shuffled door to an outdoor combat room must restore `music_volume(100%)` and `PACIFIED = False`.
- **Map palette (`MAP_PALETTE_INDEX`, `$7E:2437`):** Rooms like `0x74` (when `LOAD_EAST_CASTLE` is set) or `0x18` (Coleoptera) override `MAP_PALETTE = 7`; leaving into a room that expects palette `0` without resetting it corrupts tileset colors if not reset.
- **Party availability (`BOY_UNAVAILABLE` `$7E:2261` bit 1, `DOG_UNAVAILABLE` `$7E:2261` bit 0, `DOG_SLEEP_SPOT`):** Pyramid `0x56` and Ivor Kitchen `0x71 → 0x73` disable one character. Leaving a split dungeon via a crossed door requires reuniting or explicitly gating the exit.

---

## 4. Evaluating the Three Architectural Approaches

You outlined three ways to structure a door randomizer. Below is how each behaves against Evermore's actual script VM and room layout.

### Approach A — Static Script Slicing into Extracted Arrival Scripts

**Idea:** Identify the destination-prep lines before each `load_map`, extract them into a standalone arrival script per entrance, and have each exit script `call` an arrival script (then shuffle the calls).

- **How it works:**
  1. Split every exit trigger into `[source-exit preamble + departure-only fade]` + `call @arrival_K`.
  2. Each `@arrival_K` sets `IN_ANIMATION = 1`, `TRANSITION_ENTER_DIRECTION`, destination selector (`HUT_HOUSE_TO_ENTER`, etc.), and calls `load_map(...)`.
- **Strengths:**
  - Pure script space — works with Open Evermore's `scripts/` codec today with **zero 65816 ASM patches**.
- **Weaknesses:**
  - Every one of ~400–600 arrival scripts duplicates boilerplate (currency, dog, music volume, palette reset).
  - **Shared-exit interiors still break** (`0x35` cave 3/5, `0x7D` houses 6/7, `0x7C` north door): an interior room still needs a persistent variable to know *which* outer exit you came in from when leaving.
  - **Shuffling a new seed requires editing and re-imploding scripts**, making per-seed generation slower and tightly coupled to Open Evermore instead of a tiny table patch.

### Approach B — Pure Self-Preparing Rooms

**Idea:** Rooms prepare themselves on entry without the caller staging anything; an exit simply calls `load_map(target_room, x, y)`.

- **Why it hits a wall as a standalone solution:**
  1. **Coordinates alone are ambiguous in multi-subroom maps.** All 17 Metroplex duct entrances pass `load_map(0x48, 15, 17)` and rely on `DUCT_ENTRANCE_SECTOR_ID` (`$7E:24FD`) to choose the sector. Ebon Keep and Ivor Tower (`0x74`, `0x7B`, `0x7C`, `0x7D`) overlap on identical `(map, x, y)` coordinates and rely on `LOAD_EAST_CASTLE`. Caves 3 and 5 in `0x35` share one chamber.
  2. **Splitting multi-subroom maps into separate map IDs hits the 256-map ceiling.** `script_start_room_enter_script` (`$8C:CE99`) uses the SNES 8×8 hardware multiplier (`$4202/$4203`) for `map_id * 5`, hard-capping map IDs at `0xFF` (256 slots; 127 used in vanilla). Adding 9 huts + 6 caves + 17 ducts + 10 pipe rooms + 10 castle rooms + 25 houses would use ~200+ slots and require duplicating map/tile/collision blobs.
- **What to keep from Approach B:** The **principle of room-owned invariants** — a room's enter script (or a central enter hook) should guarantee its own act invariants (`CHANGE_DOGGO`, `CURRENCY_CURRENT`, `MAP_PALETTE`, `PACIFIED`, `music_volume`) instead of trusting the caller.

### Approach C — Room-Version / Portal ID + Enter Hook & Entrance Table *(Recommended)*

**Idea:** *"Hook the enter script and add a switch which reads a room version word — you only have to wish which room you want and then load it."*

This directly mirrors Zelda 3's **Entrance Table**, and works in two progressive tiers:

#### Tier C1: Script-Only Prototype (No Custom ASM Required)
- Allocate three persistent (non-`TEMP`) WRAM words: `PORTAL_ID`, `ROOM_VERSION`, and `RETURN_EXIT_ID`.
- Every exit trigger ends with:
  ```everscript
  // Source-only cleanup & departure walk/fade
  call_id(DEPART_NORTH);
  PORTAL_ID = <exit_id>;
  call @portal_dispatch;
  ```
- `@portal_dispatch` (or a binary-branching script helper) maps `exit_id → entrance_id`, sets `ROOM_VERSION` + `RETURN_EXIT_ID` + `TRANSITION_ENTER_DIRECTION`, and executes `load_map(map_id, x, y)`.
- Enter scripts that have multiple versions or tricky cutscenes switch on `ROOM_VERSION` at the top.

#### Tier C2: Production Architecture — Custom Opcode `enter_portal(u16 exit_id)` + ROM Entrance Table + `$8C:CE99` Enter Hook

Because we already mapped the free opcode slots in `docs/todo/custom-opcodes.md` (40 free `STP` slots, e.g. `0x01`), we can replace per-exit boilerplate with a **single 3-byte opcode** (`enter_portal(exit_id)`) backed by two clean ROM tables:

```mermaid
flowchart LR
    EX["Exit Trigger in Room A<br/>1. Source preamble + sound<br/>2. Departure fade/walk<br/>3. enter_portal(EXIT_ID) [3 bytes]"]
    -->|reads| ST["PORTAL_SHUFFLE_TABLE[EXIT_ID]<br/>(~1 KB, patched per seed)"]
    ST -->|gives ENTRANCE_ID| ET["ENTRANCE_TABLE[ENTRANCE_ID]<br/>(map_id, x, y, dir, room_ver, act_profile, flags, return_exit_id)"]
    ET -->|ASM handler sets WRAM & runs 0x22 flow| LM["$8C:DB71 load_map path<br/>$7E:0ADB = map_id, reset_per_room_state, place_party(x*8, y*8)"]
    LM --> EH["$8C:CE99 Enter Hook / Enter Script Wrapper<br/>Applies act invariants (dog, currency, palette, vol)<br/>and switches on ROOM_VERSION if needed"]
```

**`EntranceRecord` layout (fixed 12–16 bytes per logical entrance, ~450 entrances ≈ 5–7 KB):**
- `map_id` (`u16`): destination room ID (`0x00..0x7E`).
- `spawn_x`, `spawn_y` (`u8`, `u8`): 8-px tile landing coordinates (matching `0x22`).
- `enter_dir` (`u8`): `TRANSITION_ENTER_DIRECTION` (`$7E:238F`) for `FADE_IN` (`$92:A050`).
- `room_version` (`u8`): logical subroom/version ID written to `ROOM_VERSION` WRAM (and written into the vanilla selector variable: `HUT_HOUSE_TO_ENTER`, `CAVE_ENTRANCE_ID`, `LOAD_EAST_CASTLE`, `PIPE_DESTINATION_ID`, `DUCT_ENTRANCE_SECTOR_ID`, `PYRAMID_CURRENT_LEVEL`/`SECTOR`, or `DOORWAY_ARRIVAL`).
- `selector_kind` (`u8`): enum telling the handler *which* vanilla selector WRAM byte/bit to populate from `room_version` (so 90% of rooms need **zero** enter-script edits!).
- `act_profile` (`u8`): `0=Prehistoria, 1=Antiqua, 2=Gothica, 3=Omnitopia, 4=Indoor/Pacified` — automatically sets `CHANGE_DOGGO`, `CURRENCY_CURRENT`, `PACIFIED`, `MAP_PALETTE = 0`, `music_volume = 100%`, and `CHANGE_MUSIC = 1` before the enter script runs.
- `flags` (`u16`): bitmask (`force_music_stop`, `reunite_party`, `clear_duct_arrival`, `set_doorway_arrival`, `suppress_cutscene`).
- `return_exit_id` (`u16`): the logical exit ID to use when leaving a shared-exit room (`0x35`, `0x7D`, `0x48`), stored into `RETURN_EXIT_ID` WRAM so `enter_portal(0xFFFF)` returns to whoever linked to that shared exit.

**Why C2 is the cleanest long-term architecture:**
1. **Build the Base ROM once; randomize seeds in milliseconds.** Open Evermore builds the "Door-Rando-Ready Base ROM" once (and proves `identity_table == vanilla` via `sample-playbacks`). Every randomizer seed only overwrites **`PORTAL_SHUFFLE_TABLE`** (~1 KB) — no script re-decoding, no re-imploding, no free-space fragmentation per seed.
2. **Every enter script can stay mostly intact.** Setting `selector_kind` + `room_version` in the opcode handler satisfies `0x51`, `0x35`, `0x48`, `0x3E`, `0x63`, `0x7D`, and `0x74` without rewriting their internal `if (HUT_HOUSE_TO_ENTER == ...)` ladders. Only rooms with story-cutscene traps or missing invariants need a small `ROOM_VERSION` switch or `$8C:CE99` pre-enter hook.
3. **Clean separation of concerns.** Exit triggers know nothing about destinations; entrances are pure data; seeds are pure permutations.

### Opcode Signature: Alter `0x22` vs New Opcode

When replacing `load_map(0x48, 15, 17)` across the ROM, four concrete options exist:

| Option | Effect | Verdict |
|---|---|---|
| **Alter `0x22 load_map(map, x, y)` in place** to `(room_id, entrance_id)` | Breaks all 589 vanilla call sites, non-door cutscenes/title warps, and existing script tooling (`script-vm` / `script-model`) at once. | **Reject.** Keep `0x22` intact. |
| **New opcode `load_portal(exit_id, enter_id)`** | Stores a hardcoded vanilla `enter_id` in the script stream, so shuffling seeds requires patching script banks instead of a 1 KB table. | **Reject** for door triggers. |
| **New opcode `load_portal(enter_id, optional=exit_id)`** | Same drawback for shuffling (destination `enter_id` is baked into every exit script); variable-length optional operand complicates VM decoding. | **Reject.** |
| **New opcode `enter_portal(u16 id)` (`0x01`)** *(Recommended)* | Fixed 3-byte opcode. `0x0000..0x7FFE` is `exit_id` → `PORTAL_SHUFFLE_TABLE[exit_id]` → `ENTRANCE_TABLE[enter_id]`. `0xFFFF` is shared-exit return (`RETURN_EXIT_ID` WRAM). `0x8000 \| enter_id` loads an entrance directly (for cutscenes/debug without touching the shuffle table). | **Use this.** |

Each physical exit trigger keeps only its source preamble + departure animation and ends with `enter_portal(exit_id)`. Each logical entrance has one `EntranceRecord` (and a `ROOM_VERSION` switch case in the destination enter script only when the room has multi-subroom or cutscene logic that a `selector_kind` write alone cannot express).

### Comparison Matrix

| Criterion | A: Script Slicing | B: Self-Preparing Rooms | C1: Script Portal Switch | C2: Custom Opcode + Entrance Table + Enter Hook |
|---|---|---|---|---|
| **65816 ASM hooks needed** | None | Enter hook only | None | 1 custom opcode (`0x01`) + optional `$8C:CE99` hook |
| **Multi-subroom maps (`0x51`, `0x35`, `0x48`, `0x7D`)** | Works (via pre-writes) | Breaks without cloning/exceeding 256 map cap | Works cleanly via `ROOM_VERSION` | Works cleanly via `EntranceRecord.selector_kind` + `room_version` |
| **Cross-act safety (dog/currency/music/palette)** | Duplicated per arrival script | Handled in room enter | Central dispatch + enter scripts | Declarative `act_profile` + `$8C:CE99` / enter hook |
| **Per-seed generation cost** | Re-compile/re-implode scripts | Re-compile scripts | Patch dispatch script or table | **Patch 1 KB `PORTAL_SHUFFLE_TABLE` only** |
| **Vanilla lockstep provable** | Hard (addresses shift) | Hard | Medium | **Easy (identity table = vanilla)** |

---

## 5. Evermore-Specific Gameplay, Geometry & Softlock Hazards

A door randomizer that only swaps `load_map` targets will softlock immediately unless it handles these eight Evermore-specific hazards:

1. **Wide doorways (multiple trigger rects per physical door):**
   - Many doorways use 2–6 adjacent step-on boxes pointing to the same script or identical target (already merged for display in `mergeArrivals` in `src/games/evermore/script-model/arrivals.ts`). All rects of one doorway must share one `exit_id` and shuffle atomically.
2. **Shared-trigger multi-exits (`0x35`, `0x7D`, `0x7C`):**
   - When a single interior exit serves multiple exterior doors (e.g., `0x35` trigger #1 serves caves 3 & 5; `0x7D` serves multiple Ebon Keep / Ivor Tower rooms), the entrance stores `return_exit_id` into `RETURN_EXIT_ID` WRAM on arrival, and the exit executes `enter_portal(0xFFFF)` to look up `RETURN_EXIT_ID`.
   - For `0x7C` step-on #8 (`LOAD_EAST_CASTLE`), split into two logical exits (`exit_ebon_keep_north` vs `exit_ivor_tower_north`) or treat Ebon Keep vs Ivor Tower as separate logical nodes in the door graph.
3. **Arrival ping-pong (landing on the return trigger):**
   - Vanilla transitions walk the party forward via `TRANSITION_ENTER_DIRECTION` (`$92:A050`) while `Boy`/`Dog` are frozen (`$7E:2429` suppresses re-triggering until the player steps off and back on, see [trigger-modernization.md](../scripts/trigger-modernization.md)).
   - If a shuffled destination lands directly inside a trigger box without a valid `enter_dir`, or walks the wrong axis, the player can immediately re-trigger or get stuck in geometry. Every `EntranceRecord` must preserve its vanilla `(spawn_x, spawn_y, enter_dir)` pair and be validated in MesenCE.
4. **Boy / Dog split dungeons (`0x55`/`0x56` Pyramid, `0x71`→`0x73` Ivor Dog Maze, `0x4B` Oglin Cave, `0x19`/`0x1A` Chessboard):**
   - Room `0x56` sets `BOY_UNAVAILABLE` / `DOG_UNAVAILABLE` if `PYRAMID_CURRENT_LEVEL` or `PYRAMID_ENTRANCE_SECTOR != 2`, and `0x71` trigger `$1329` sets `BOY_UNAVAILABLE` when dropping the Dog into `0x73`.
   - **Rule for Phase 1–2:** Keep split-character interiors grouped as atomic dungeon subgraphs (shuffle only the outer entrance, e.g. Pyramid entrance `0x06`, Ivor Tower outer doors).
   - **Rule for Crossed mode:** Add a `reunite_party` flag on exits leaving a split dungeon (clearing `BOY_UNAVAILABLE`/`DOG_UNAVAILABLE` and teleporting the missing partner to the active character).
5. **Boss arenas & locked-exit traps (`0x18` Thraxx, `0x2A` Coleoptera/Vigor/Rimsala/Mungola/etc.):**
   - Example: Thraxx's chamber (`0x18`) locks its exit behind `THRAXX_DEAD && <0x22e9, 0x08>`. Entering a boss arena under-leveled in a randomizer can hard-lock the save.
   - Mitigation: Logic solver gates boss doors behind weapon/alchemy/level spheres, OR a "boss back-out" patch enables leaving / using Escape.
6. **One-way drops, chutes & Mode 7 flight:**
   - Quicksand pits (`0x59` → `0x35`), Volcano pipe maze (`0x3D` → `0x3E`), Ivor kitchen chute (`0x71` → `0x73`/`0x74`), and Windwalker landings (`0x36`, `0x04`, `0x39`, `0x3A`) are **one-way** edges (`TRANSITION_ENTER_DIRECTION = 0x12` fall-in, etc.).
   - Graph solver must classify them as directed edges and guarantee a return path to a hub (or Escape/Wings) from the landing subgraph.
7. **Story cutscenes & progression blockers:**
   - Opening/outro/cutscene-only maps (`0x61`, `0x02`, `0x31`, `0x32`, `0x53`, `0x6A`, `0x4A` final boss) and forced first-visit cutscenes (`0x25` Fire Eyes post-Thraxx gate, `0x74` first-entry prison throw-in cutscene `$98:AD85`, `0x38` planetfall intro) can hijack control or softlock out-of-order visits.
   - Cutscene-only maps stay **excluded** from the shuffle pool; forced first-visit cutscenes in reachable rooms are bypassed via `ROOM_VERSION` or normalized flags in the Base ROM.
8. **Escape / Wings / Save-Load / Death failsafe:**
   - Like Zelda 3's Save & Quit / Mirror, players need a guaranteed recovery path if a decoupled/one-way transition traps them. Verify `WINGS_HOOK` / Escape alchemy behavior and save-file reload (`UNKNOWN_INTRO_OUTRO_FLAG_IN_PROF_LAB`) across shuffled acts.

---

## 6. Concrete Phased Roadmap

All four phases build directly on existing repo tools (`src/games/evermore/script-vm`, `src/games/evermore/script-model`, `tools/open-evermore/`, `tests/` + MesenCE headless verification):

### Phase 0 — Automated Door & Invariant Audit Tool *(Built: `script-model` + `tools/script-classify/`, 🟨 [progress & gaps](../door-randomizer/progress.md))*
- Implemented in `src/games/evermore/script-model/` (`classify.ts`, `line-usage.ts`, `transition-audit.ts`) and `tools/script-classify/` (`npm run script:classify`) on `ScriptRom` + `script-model` (`doorsOf`, `lootOf`, `paths`):
  - Infers script reasons (`enter`, `enter_redirect`, `loot_sniff`, `loot_container`, `exit_door`, `exit_conditional`, `exit_special`, `cutscene_transition`, `cutscene`, `shop_or_trade`, `save_point`, `dialog`, `puzzle_or_switch`, `noop`, `other`) with triggers, guards, altered memory, and opcode profiles.
  - Auto-splits each `0x22` path into `guards` / `sourcePreamble` / `departure` / `destinationPrep` / `unknownPreOps`, groups wide doorways into `exit_id`s, deduplicates incoming arrivals into `enter_id`s (flagging coordinate collisions like `0x48`), and audits all enter scripts for cross-act invariants.

### Phase 1 — Decoupled Portal Proof of Concept (Open Evermore Demo)
- Build a minimal demo under `tools/open-evermore/demos/` (modeled on `brians_room_blue` and `cheat_menu`):
  - Separate departure-only globals (`fade_out`, walk out) from arrival (`IN_ANIMATION = 1`, `TRANSITION_ENTER_DIRECTION`).
  - Allocate `PORTAL_ID` / `ROOM_VERSION` in verified non-`TEMP` WRAM.
  - Swap two huts in `0x51` and link one cross-act door (e.g. `0x25` Fire Eyes' Village ↔ `0x54` Omnitopia Shops).
  - Prove in headless MesenCE: arrival position, facing/walk-in, Dog breed, currency, music, and return trip all work cleanly.

### Phase 2 — Base ROM Portal Engine (Architecture C2)
- Implement custom opcode `0x01` (`enter_portal(u16 exit_id)`, `docs/todo/custom-opcodes.md`), `ENTRANCE_TABLE`, `PORTAL_SHUFFLE_TABLE`, and the `$8C:CE99` / enter-script normalization hook as an Open Evermore overlay (`door_rando_base`).
- Rewrite vanilla door triggers to call `enter_portal(exit_id)` and split shared-exit interiors using `RETURN_EXIT_ID`.
- **Gate:** Run `PORTAL_SHUFFLE_TABLE` with the **identity permutation** against stored `sample-playbacks` in MesenCE — must play identically to vanilla.

### Phase 3 — Door Graph, Logic Solver & 1 KB Seed Patcher
- Generate `door-graph.json` (nodes = logical subrooms, edges = exits/entrances with direction, one-way flag, and item/story/act requirements).
- Implement coupled, basic dungeon, crossed, and decoupled shufflers with sphere-based reachability verification (Boy/Dog availability, weapon/alchemy gates, boss locks).
- Emit a standalone seed patcher that writes only the ~1 KB `PORTAL_SHUFFLE_TABLE` (plus seed metadata / spoiler log) onto the Base ROM.

### Phase 4 — Automated MesenCE Seed Verification & QoL
- Automated headless MesenCE walker that warps through every shuffled transition in a generated seed and asserts: `$7E:0ADB` matches expected `map_id`, no crash/hang, no immediate ping-pong back out, valid `CHANGE_DOGGO`/`CURRENCY_CURRENT`, and working return transition.
- Optional Escape/Return Failsafe and spoiler/tracker JSON export compatible with the Rooms tab (`src/games/evermore/rooms/`).
