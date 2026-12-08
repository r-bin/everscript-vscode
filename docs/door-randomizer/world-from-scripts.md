# The World graph from the scripts (audit, 2026-12-08)

Back to [README.md](README.md) · [world-tab-audit.md](world-tab-audit.md) · [open-problems.md](open-problems.md)

The goal: the World tab and the door randomizer should get the world from the game's own scripts,
not from lists we write by hand. This page reviews the whole feature (`script-model/world-graph*.ts`,
`pseudo-rooms.ts`, `door-*.ts`, `door-randomizer/`, `world-tab/`) against that goal. For each fact the
graph uses, it records where the fact comes from today, what the scripts say about it, and what is
still needed. All numbers come from the US ROM, `npm run door:graph -- --json`, v0.527.0.

Legend: 🟩 read from the scripts · 🟨 written by hand, with a derivation found but not yet switched ·
🟥 written by hand, no derivation yet · ⚙ measured in the emulator (by design, not a gap).

---

## 1. What the scripts already give

| Fact | Source | Status |
|---|---|---|
| Rooms, triggers, their rectangles, enter scripts | room headers and trigger tables (`script-vm` `roomScripts`) | 🟩 |
| Every exit: trigger → `load_map` (map, tile, direction) | each path to `0x22 load_map` (`paths.ts`, `decomposeExitPaths`), plus the `0x3E`/`0x3F` attach handlers | 🟩 |
| Walk-in direction and walk-out of the door globals `0x19`–`0x31` | the globals' own bytes (`inspectTransitionGlobals`) | 🟩 |
| What an exit needs (character, flags, money) and the room selectors it writes | per-path constant propagation against the cells the destination reads before writing them (`edge-conditions.ts`) | 🟩 |
| Wide doorways (several triggers, one door) | same script, same landing, adjacent rectangles (`groupWideDoorways`) | 🟩 |
| 1:1 door pairs | trigger rectangle near the reverse landing (`pairDoorEdges`) | 🟩, except the Metroplex special case (§2.2) |
| Dark Forest maze: cells, exits, template per cell | the room-change script's template chain (`$99:BCD3`) and exit tests (`world-graph-forest.ts`) | 🟩 |
| Music per connection | the song behind each room's `CHANGE_MUSIC` test, the departure's fade (`door-music.ts`) | 🟩 |
| **Windwalker flights** | the way to `load_map` runs the mode-7 flight opcode `0x99` | 🟩 since v0.527.0 (was a room-id set) |
| **Landing pads** (role `windwalker_hub`) | a flight leaves the room, and its enter script picks the landing by a selector cell | 🟩 since v0.527.0 |
| **Scene rooms** (role `cutscene_only`, pool `cutscene_excluded`) | the room has an enter script and no trigger leads into or out of it | 🟩 since v0.527.0 |
| **Pyramid character switch** | an attach handler writes a cell that both rooms' enter scripts read (`$2357`/`$2358`) | 🟩 since v0.527.0 |
| **Each act's dog form and currency** (hygiene) | the value most enter scripts of the act write to `$2443` / `$2348` (`WorldNode.actState`) | 🟩 since v0.527.0 |
| Which exits work, which entrances strand the party | the door walk ([door-walk.md](door-walk.md), `door-walk.json`) | ⚙ |
| Chaos fixes per arrival | static plan + fix test ([door-fixes.md](door-fixes.md)) | ⚙ |

### How the v0.527.0 switch was checked

Each derived rule replaced a hand set only if the graph came out identical. A byte diff of the
`--json` dump before and after shows every edge (kind, pool, pair) unchanged. The rules that changed
anything:

- **Scene rooms** derive 8 rooms (`0x02 0x03 0x31 0x32 0x50 0x53 0x61 0x6A`). The hand set had 5. The
  three it missed are scenes: Podunk 1995 mansion grounds (`0x03`), the sky above the volcano
  (`0x50`, the geyser ride), the Antiqua waterfall scene (`0x6A`). Their role changes; no edge's pool
  does. The cutscene-chain tracer starts at the new rooms too: 62 chains instead of 57 (§3.1).
- **Act state**: the majority votes equal the old table exactly: Prehistoria 2 / 0, Antiqua 6 / 3,
  Gothica 8 / 6, Omnitopia 12 / 9, Podunk 10 / none.

`tests/script-model/world-graph.test.mts` pins all five derivations on the US ROM.

---

## 2. Hand facts still in the code

### 2.1 Boss rooms — 🟥 `door-exclusions.ts` `BOSS_ROOMS` (18 rooms)

The comment's rule (a `0x3F` death handler, mask `0x0200`, that sets the fight's flag or leaves the
room) was applied by hand. Done literally, it is far too broad: 34 rooms attach a `0x0200` handler,
because ordinary enemies get one too (the hub `0x35`, the alarm room `0x00`). Two listed rooms attach
none: the Colosseum arena `0x1D` and Gomi's tower `0x37`. Their fights run some other way.

Derivation still needed: the handler must belong to an entity spawned with a **boss** record (the
entity's type, `docs/entities/`), and its script must set a save flag the rest of the game tests.
Until then the list stays, with the graph's `boss_arena` role (a death handler that leaves the room)
and the walk's "arrival starts a boss fight" added to it.

### 2.2 Sub-room hubs and selector cells — 🟨 `world-graph-pairing.ts`

`MULTI_SUBROOM_HUBS` (7 rooms), `SHARED_INTERIOR_MAPS` (6), `SELECTOR_ADDR_SET` (8 cells), the
Metroplex pairing for `0x48`, and `classify.ts` `HANDSHAKE_CELLS` / `HANDSHAKE_FLAGS`, which feed
each room's `selectorsRead`.

What the scripts say: a hub is a room **entered with several values of a cell its enter script
reads before writing**. `edge-conditions.ts` already computes those cells per edge
(`roomSelectorWrites`). Grouping the incoming edges by target finds:

| Room | Cell, values written by the ways in | In the hand set? |
|---|---|---|
| `0x35` caves | `$234D` {1..6}, `$234E` {1..5} | yes |
| `0x3E` pipe maze side rooms | `$24C3` {1,2,3,4,7,8,9,10} | yes |
| `0x51` huts | `$234B` {1..9} | yes |
| `0x63` trailers | `$234B` {0,2} | yes |
| `0x7D` Ebon Keep inside | `$234B` {1..9} | yes |
| `0x30` ship cabins | `$234C` {1..5} | **no**: `$234C` is missing from `HANDSHAKE_CELLS` too, so the room shows no selector |
| `0x6E` `0x70` `0x71` `0x72` `0x77` `0x78` castle rooms | `$234B` (values such as 96, 142, 160, 176) | no: the castle uses `$234B` as "which door you came through", not a hut number |
| `0x0C` `0x1B` `0x5D` `0x7C` | one flag or cell with 2–3 values | no |
| `0x22` Dark Forest, `0x36` fire pits | `$24F7`, `$237D` | split as pseudo rooms instead |
| `0x48` Metroplex tunnels, `0x74` dungeon | — | yes, but the ways in write no differing value the destination reads first: `0x48` is entered by escape hooks writing `$24FD`, `0x74`'s cell is read inside a called subroutine (P18) |

Why it is not switched: the derived rule marks 109 edges as entering a hub, the hand set 30
(mostly static doors that would become selector portals), and so it changes the pools the randomizer
shuffles. That must be walked first. The switch, in order:

1. `selectorsRead` from the upward-exposed reads (`arrivalReads`), not `HANDSHAKE_CELLS`. This also
   finds `$234C`.
2. A hub is a room with two or more incoming values of one such cell. Drop `MULTI_SUBROOM_HUBS`,
   `SHARED_INTERIOR_MAPS` and `SELECTOR_ADDR_SET`.
3. Pair selector doors by (room, selector value) instead of the `0x48` special case.
4. Diff the pools, walk the changed connections (`npm run door:test-fixes`), then switch.

The castle rooms show the cost of a name: `$234B` is named "Hut/house to enter" (names.json, frozen by
D4), but in Gothica it numbers doorways. Name the meaning per use when the name is rewritten.

### 2.3 Acts from room names — 🟨 `world-graph.ts` `actOf`

A room's act is the first part of its name (our localization; D3 names). The scripts have a better
witness: the act's dog form (§1). Of the enter scripts' constant writes to `$2443`, all 35 in Antiqua
are the Greyhound, 25 of 26 in Gothica the Poodle, 15 of 22 in Omnitopia the Toaster. Exceptions are real
(a Podunk room writing the Toaster). Derivation: an act per room from the
dog form its enter script writes, and for rooms that write none, from the acts of its trigger
neighbours (P1's fix). Not switched: the names are right for all 127 US rooms today (no room in act
`Other`), so this matters first for pseudo rooms and other releases.

### 2.4 Pseudo rooms — 🟨 `pseudo-rooms.ts` (castle, fire pits, waterfall)

The cell that picks the place is in the scripts: the castle maps' enter scripts read
`LOAD_EAST_CASTLE` (`$22DD` bit 6), the fire pit reads `$237D`. The specs still say by hand which rooms
split, which value is which side, the palette set per side and the waterfall's two windows.
Derivable: the split cell (an enter-script branch on a selector that changes the landing or
`MAP_PALETTE`), the palette per branch (the `$2437` write under it). The waterfall's windows are
camera bounds written by the drop's script, `$23E9`/`$23ED`: readable, not read yet. Labels and
`homeAreas` stay ours. Evidence per map: [../scripts/reused-maps.md](../scripts/reused-maps.md).

### 2.5 Dark Forest areas and object states — 🟨 `world-graph-forest.ts`

The cells and exits are read from the room-change script. The five area rectangles (sub 4,
`$99:AF97`) and the object states per template (sub 5, `$99:B3BF`) are copied out of the same
script by hand, and the open sides per template were inferred from neighbouring cells
([../scripts/dark-forest.md](../scripts/dark-forest.md) §3). Subs 4 and 5 are plain script writes and
can be read the way the template chain is.

### 2.6 Engine cells — 🟩 by name (not a gap)

`ARRIVAL_CELL`, `MACHINERY`, `IN_ANIMATION`, `CHANGE_MUSIC_OFFSET` and the door-fix cells are engine
addresses with documented meaning (`soe://ram/`). They name what the engine does; they do not
describe rooms.

---

## 3. Implementation health

| Finding | Status |
|---|---|
| `MULTI_SUBROOM_HUBS` and `CUTSCENE_ONLY_MAPS` were written twice (`world-graph.ts`, `world-graph-pairing.ts`); the copies could drift | fixed in v0.527.0: one copy, scene rooms derived |
| `RANDOMISABLE_POOLS` was written twice (`world-layout.dom.ts`, `door-randomizer/extract.ts`) | fixed in v0.527.0: `world-graph-types.ts` |
| The World tab, randomizer and script-model suites pass (`world-graph`, `world-tab`, `door-randomizer`, `door-randomizer-rom`, `classify`) | 🟩 |
| 179 edges have no conditions (`conditionsKnown: false`): 105 are same-room warps, the rest exits found only by the fallback walk | 🟨 open |
| Next-room prep: 554 clean / 352 review, unchanged since v0.500.0 (W2, W3 in world-tab-audit.md not done) | 🟨 open |
| 184 door pairs, unchanged since v0.500.0 (W5 not done) | 🟨 open |

### 3.1 The cutscene-chain tracer

Of 62 chains, 34 run 8 rooms or longer, through the Windwalker pits into unrelated rooms
(`0x02 > 0x32 > 0x03 > 0x46 > 0x38 > 0x25 > 0x36 > 0x3A > 0x08 > 0x1E`). Each step is an enter redirect, but
a chain should be one scene. The tracer follows any enter redirect whose guards do not contradict
the chain's state, and it reads guards as **text without polarity**: an edge's `guards` list every
test on its script, both the taken and the skipped side. A rule "never mix credits-tour steps
(`INSIDE_OUTRO`) with story steps" was tried on that text and cut the intro into pieces, because
intro steps list the outro test too. Fix (W7): build chains from `edge-conditions.ts`'s per-path
conditions (which know the polarity), and stop a chain where the next step needs a flag no earlier
step set.

---

## 4. Documentation health

| Page | Finding | Done |
|---|---|---|
| [../todo/door-randomizer.md](../todo/door-randomizer.md) | Shipped list ended at v0.520.0; "music per connection" and "pseudo rooms" listed as open although P4 is decided per connection and pseudo rooms shipped in v0.523.0–v0.524.0 | updated |
| [open-problems.md](open-problems.md) | P1 / P5 named `ACT_CURRENCY` / `ACT_DOG_FORM`; P20 said `BOSS_ROOMS` applies to every release, which holds only if room ids match | updated |
| [world-tab-audit.md](world-tab-audit.md) | W1 (split door globals into departure and arrival) is done by the door contract (v0.517.0) but was not marked | marked |
| [README.md](README.md) | status line at v0.520.0; this page missing | updated |
| `.agents/skills/door-randomizer` | listed the hand scene rooms and two homes for `RANDOMISABLE_POOLS` | updated |

---

## 5. Work list (in order)

| # | Change | Clears |
|---|---|---|
| S1 | `selectorsRead` from upward-exposed reads; hubs from incoming values; walk the changed pools, then switch | §2.2 |
| S2 | Chains from per-path conditions (W7) | §3.1 |
| S3 | Pseudo-room split cell and palettes from the enter scripts; specs keep only labels | §2.4 |
| S4 | Dark Forest areas and object states read from subs 4 and 5 | §2.5 |
| S5 | Act per room from the dog form, neighbours for the rest | §2.3, P1 |
| S6 | Boss rooms from boss entity records + flag-setting handlers | §2.1 |
