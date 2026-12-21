# Door randomizer on top of Evermizer: a concept (2026-12-21)

Back to [README.md](README.md). Status: 💡 concept; E0 and the log parser of E1 built (v0.604.0,
`door-randomizer/evermizer.ts`); check placement and room matrices measured (v0.605.0,
[evermizer-checks.md](evermizer-checks.md)). Problems it closes:
[open-problems.md](open-problems.md) P1, P5, P9, P10, P12, P13 (and part of P16).

## 1. Why

Two randomizers do half of the job each:

- **Evermizer** (the community item randomizer, `black-sliver/evermizer`) shuffles items:
  gourds, boss drops, alchemists, sniff spots, the Energy Core. Its logic makes the seed
  beatable, **but only for the vanilla doors**. It has no idea of rooms. It only knows checks
  and what each check requires.
- **Our chaos mode** shuffles 437 doors and proves that each connection plays
  ([door-fixes.md](door-fixes.md)). But it **has no logic**: a seed may ask for an item behind a
  door the player cannot reach yet (P12).

The idea: take a ROM Evermizer already built, keep its item placement as it is, and shuffle
doors **inside each act** so that the placement stays beatable. Evermizer decides where the
items are. We decide where the doors lead, and only accept a door seed that our own solver
proves beatable with those items.

**The spoiler log is the one source of information** (owner's decision, 2026-12-21). Everything
the logic needs about the Evermizer seed (version, seed, settings, where each item is) is read
from the log the user gives, not decoded from the Evermizer ROM. The ROM is only the target the
door patch is written into, after two safety checks (§4.7). Without a spoiler log there is no
door seed on an Evermizer ROM.

Why inside an act: every room of an act shares the currency (`$2348`), the Dog's form (`$2443`)
and roughly the enemies' strength. A door seed that never crosses an act boundary does not
need cross-act hygiene (P1, P5), and the player does not meet Omnitopia enemies with a
level-3 Boy (P16).

## 2. Clean-room rules

Evermizer is GPLv3 ([AGENTS.md](../../AGENTS.md) §0.1: no code or data from other projects).

- We read **the user's spoiler log** at run time, and write into **their Evermizer ROM**.
  Neither enters the repo.
- We do not build or run Evermizer ourselves to make logs. The user generates the ROM and its log
  on evermizer.com (or their own copy).
- We never copy Evermizer's tables: its check list, its requirements, its patches, its
  location names. Every requirement in our logic comes **from the game**: scripts, collision
  maps, objects, and the door walk.
- What we may write down is how to work with its output: where the ROM says it is an
  Evermizer ROM, which ROM ranges it uses, the layout of the spoiler log, all in our own
  words (§3).

## 3. What an Evermizer ROM is (measured 2026-12-21)

Measured on one ROM: v051, seed `10e17e7a96b70f8a`, settings `n` (Normal, with Energy
Core Shuffle, and Alchemizer, Boss dropamizer, Gourdomizer, Sniffamizer, Ingredienizer and
Callbeadamizer on), against `Secret of Evermore (U) [!].smc`. The diff script and outputs were
throw-away and are not in the repo. Rerun: compare both files byte by byte, then
`node tools/door-graph/dump.mts <rom> --json` on each and compare edges by
`(sourceMap, targetMap, trigger, tile)`.

### 3.1 It says what it is

| File offset | Bus | Content |
|---|---|---|
| `0x3D0000` | `$FD:0000` | 8 bytes seed (little endian), then the version as ASCII (`051`), then the settings string (`n`), zero-padded to 48 bytes. The game copies this into WRAM at boot. |
| `0x3D0040` | `$FD:0040` | 64-byte id block (multiworld); zero here. |

The version, seed and settings come from the spoiler log's header (§3.5). This ROM header is
used only as a **safety check**: its seed, version and settings must equal the log's, otherwise
the log belongs to another ROM and we stop.

### 3.2 It is 4 MiB, and the 4th MB is not free

The input is 3 MiB; Evermizer pads to 4 MiB with **zeros** (not `FF`) and puts code and data there:

| File range | Bus | Note |
|---|---|---|
| `0x308000–0x30822A` | `$B0:8000` | code |
| `0x318000–0x319351` | `$B1:8000` | code: **our `DEFAULT_EXTENSION_OFFSET`** |
| `0x31C000–0x31E076` | `$B1:C000` | code |
| `0x328000–0x328008` | `$B2:8000` | data |
| `0x3D0000–0x3D122A` | `$FD:0000` | settings (§3.1) and code |
| `0x3D8110–0x3D8206` | `$BD:8110` | data |
| `0x3F8000–0x3F8106` | `$BF:8000` | code |

Other settings write more (seen in its source: `0x30FF00+`, `0x310000+`, which is **our derived
marker's offset**). It also leaves the `$B0` Mode 2 sky-read zone (`0x30E293–0x30E6D1`) at
zero instead of mirroring it the way `extendRomTo4Mb` does.

**Trap:** `extendRomTo4Mb` accepts any 4 MiB image as it is, and `ExtensionAllocator`
starts at `0x318000`, so an Evermizer ROM would get its code silently overwritten. Since v0.604.0
`runDoorRandomizer` refuses a ROM with the §3.1 block (E0), until the allocator learns reserved
ranges (E4).

### 3.3 What it changes in the first 3 MiB

1,045 runs, about 10.8 KB, attributed through [rom-map](../disassembly/engine-core/rom-map.md):
almost all inside **event scripts**: item givers (gourds, boss drops, alchemists, the loot
counter `$92:A584`), cutscenes it shortens or reorders, the volcano top, the market timer,
Tinker, the prison. The rest is strings, the alchemy cost table (`$84:601F`), the EXP award
and level-up code (`$8F:827A`, `$8F:8310`, `$8F:84F5`), and two slack areas
(`$95:E8C1`, `$98:DCBD`).

### 3.4 What it changes in the door graph

Our graph reads the changed scripts as they are. From vanilla to Evermizer: 906 → 916 edges,
coupled pairs 184 → 185. Door-relevant changes:

| Where | Vanilla | Evermizer |
|---|---|---|
| `0x41` north jungle → `0x3c` volcano | open | gated (`CHECKED_IN_NORTH_JUNGLE`) |
| `0x0d` → `0x5e` Verminator's front room | open | `VERMINATOR_DEAD` |
| `0x0f` Naris' room → `0x19` chessboard | open | `WEST_CASTLE_COLLAPSED` |
| `0x13` sewer exit ↔ `0x20` Timberdrake | open | `TIMBERDRAKE_DEAD`; new one-way `!TIMBERDRAKE_DEAD` |
| `0x0a` market → `0x08` / `0x09` (Aegis) | both Diamond Eyes | Diamond Eyes held **or stolen**, and `VIGOR_DEFEATED` |
| `0x1c` ↔ `0x1e` colosseum holding room | none | new pair, `VIGOR_DEFEATED` |
| `0x48` ducts → `0x4a` final boss | open | `ENERGY_CORE_TELEPORTER_USED` |
| `0x4b` Oglin cave → `0x6d` Aquagoth / `0x6c` well | one drop | split on `RANDO_AQUAGOTH_DONE` |
| `0x6b` waterfall exits | `!WINDWALKER_UNLOCKED` | ungated |
| `0x74` → `0x0d` | `VERMINATOR_DEAD` | `PRISON_TOWN_EXIT` |
| `0x52` volcano top → `0x69` | none | new scene and one-way door |
| new scene chains | | `0x05`/`0x06` → `0x2f` Horace's camp, `0x4a` → `0x59` |

Of the 441 shufflable `load_map` sites, **11 lie inside bytes Evermizer changed and 12 are at
other addresses than in vanilla**. The door patch must not use the vanilla offsets for those doors.

How the spoiler-log approach handles this: these changes do not depend on the seed. They come
from Evermizer's version and settings, which the log names. We measure them **once per
(version, settings)**: the gate changes above and the moved `load_map` sites. We keep the result
as our own table, an **Evermizer profile**: the door graph's edits as our names and flags, and
the moved sites as addresses. A log whose (version, settings) has no profile is refused until we
measure it. Only settings that touch doors or scripts need a profile of their own; which settings
those are is measured too (open question §6). The door walk's verdicts ([door-walk.md](door-walk.md),
`script-model/door-walk.json`, US vanilla) do not apply to the changed doors until they are
walked on a ROM with that profile.

### 3.5 Its logic and its spoiler log

Its logic is **per check, not per room**. Each check has requirements counted in progression
tokens (a weapon class, Levitate, Revealer, rocket parts, story events), and providing items
add tokens. Its "All accessible" setting guarantees every check under the vanilla door graph.

The spoiler log (`<rom name>_SPOILER.log`, written only when "Spoiler Log" is on, CRLF text):
one header line (version, settings, seed), one line with tree depth and scores, one with EXP%
and Money%. Then fixed-width tables, each a header row, a row of dashes, `(NN) name  value`
rows and another row of dashes: alchemy (formula, two ingredients with amounts, where it
drops), boss drops, alchemist drops, and, only when shuffled, gourd drops (`(NNN)`) and sniff
drops. It names **places, not rooms**. Mapping a place to a room is our job (§4.3).

Checked on the owner's v051 log for the measured ROM (2026-12-21; the log stays outside the repo):

- **The header matches the ROM block** (§3.1): `settings n`, the same seed. Turning the log
  on does not add `l` to the printed settings string or to the ROM's, so a log made later for
  the same seed and settings belongs to the same ROM.
- **Table sizes for v051 with these settings**: 34 formulas, 19 bosses, 34 alchemists,
  286 gourd rows (`000`–`285`); no sniff table (sniffs not pooled).
- **Row numbers are not always a count**: the formula table skips a number (its rows carry
  Evermizer's own formula ids). Key by the printed number, never by the row's position.
- **Place names repeat** (one place name for many gourd rows), and some carry a hint
  such as "w/ weapon". The name cannot be the key; section + row number is (§4.3). The hint is
  Evermizer's logic, so it is not our requirement (§2).
- **Formula locations name other formulas**: an alchemy row's location column names the
  alchemist whose spot teaches it, so it reads like a formula name. The alchemists table holds the
  same facts from the other side.
- The parser cuts each row at its table's title columns and refuses a value that runs into the
  next column, rather than guessing (`parseEvermizerSpoilerLog`).

## 4. The concept

### 4.1 A room is a little graph

Our World graph has one node per room (or pseudo room). Logic needs finer grain:

- **Door nodes**: every doorway and landing of the room (an exit trigger and its arrival tile;
  for a wide doorway, one node).
- **Check nodes**: every item the room gives (gourd, chest, boss drop, alchemist, sniff spot).
- **The room matrix**: for every ordered pair *(from node → to node)* a requirement:
  `always`, `never`, or a formula over tokens (`cut`, `levitate`, `revealer`, a flag such as
  `VERMINATOR_DEAD`, a weapon class, Boy only / Dog only).

The owner's example: **jungle east (`0x5b`)**: entering from the west, the north exit needs a
cutting weapon (owner's observation, unverified). Its matrix row `west → north` reads `cut`,
and `west → west` reads `always`, so a door that sends a weaponless Boy into `0x5b` from the
west is fine only if the west door leads somewhere useful.

A room whose matrix is all `always` is a **corridor**. A room with a `never` pair
(a ledge you can drop down but not climb) is a **one-way room**, and the solver treats it
like a one-way door (P10).

### 4.2 Where the matrix comes from (our sources, in this order)

1. **Scripts.** Edge `preconditions` and gates the graph already reads (flags, cells, character).
   Evermizer's gates (§3.4) arrive this way for free.
2. **Collision flood fill.** Per room, flood the walkable tiles from each door node's tile on
   the decoded collision map ([../map-format/](../map-format/)), once with every blocker
   closed and once per blocker kind open. A blocker is an object or tile that a token removes:
   grass or bushes (`cut`), the rocks Levitate lifts, the bridges Revealer shows, weapon-only
   walls. Each blocker kind gets a knowledge entry with evidence (which object, which routine
   removes it) before the fill uses it.
3. **The door walk proves it.** For every matrix cell the fill claims, the walk harness
   (`tools/door-randomizer/walk-doors.mts`) drives from node A to node B with and without the
   token, headless. A cell counts only once walked; otherwise it is `unproven` and the solver
   treats it as `never`.
4. **Hand overrides** last, each with its evidence line, for what 1–3 cannot see (a boss that
   needs a weapon class to damage, an NPC that blocks until talked to).

### 4.3 The item placement, from the spoiler log

- **Parse the log** (§3.5): the header gives version, seed and settings. Each table row gives
  a place and what it holds: alchemy formulas (and their ingredients, which the Ingredienizer
  changes), boss drops, alchemist drops, gourd drops and sniff drops.
- **Place → check node.** Each row's place maps to one check node (a room and its spot). This
  mapping table is ours, keyed by **section and row number per Evermizer version**, written in
  our own room names. The log's place text is compared only at run time, as a check that the
  row is the one we expect. A row we have no mapping for stops the seed.
- **What a log does not list.** Places it leaves out (gourds when gourds are not shuffled,
  sniff spots unless they are pooled, NPC gifts such as the Jaguar Ring) hold their vanilla item,
  from our own vanilla loot table ([../scripts/](../scripts/)).
- **Tokens**: each item maps to the tokens it gives (a weapon to its classes, an alchemy
  formula to its token, rocket parts and the Energy Core to the goal). This table is ours,
  from the game's item and weapon records.
- **No ROM decoding for placement.** The ROM is never read to find items.

### 4.4 What shuffles and what stays

Shuffle, **inside one act only**: `coupled_door` pairs 2-way with each other, `one_way`
among themselves (pools in [world-graph.md](world-graph.md)).

Stay vanilla (anchors):

- Everything that crosses an act: Windwalker flights, the rocket, act-entry scenes.
- Scene chains, boss-death exits, Escape/Wings hooks (`cutscene_excluded`, `special_hook`).
- Boss rooms and Dog-only doors (already the default, P6, P15).
- Evermizer's own new gates and pairs (§3.4) in the first version. They are its logic's
  assumptions; shuffling them comes later, once our matrix covers them.

### 4.5 The solver

**Sphere search** (forward fill) on a candidate door seed:

1. Start at the act's start node with the tokens the player has.
2. Reach every node the shuffled doors and the room matrices allow with the current tokens.
3. Collect every reachable check's item; add its tokens; repeat until nothing new.
4. **Accept** if the goal is reached (rocket parts + Energy Core + final boss, as the settings
   say) and, when the ROM's settings say "All accessible", if every check is reached.
5. **No traps**: from every node reachable in a sphere there is a way back to the act's anchor
   with that sphere's tokens (Escape/Wings count as a door to their vanilla point, P11). A
   one-way door or one-way room into a pocket fails the seed (P9, P10).

**Generating**:

- **First version: reject and retry.** Shuffle doors in each act, run the solver, take the
  next seed on failure. Record the acceptance rate per act. If it is high enough, stop here.
- **If too low: grow constructively.** From the act's anchor, connect one open door at a time,
  only to a door whose room is reachable with the tokens of the current sphere, and close
  unreachable branches last. The randomness stays in the choices, the logic in the order.

The solver is deterministic from (Evermizer seed, door seed), so a seed reproduces from those
two numbers.

### 4.6 Sequence breaks

Evermizer's settings can put out-of-bounds tricks and rock skips "in logic". First version:
**our logic never assumes a trick**. A seed stays beatable without tricks, even if Evermizer's
settings allowed one. The settings string (§3.1) tells which ones are on; supporting them
means a token per trick, each proven by a walk.

### 4.7 Building the ROM

- **Inputs**: the spoiler log (all information) and the Evermizer ROM (the target).
- **Safety check 1**: the ROM's header (§3.1) has the log's seed, version and settings.
- **Safety check 2**: the log's (version, settings) has an Evermizer profile (§3.4). The door
  graph is vanilla plus the profile's edits, and the patch sites are vanilla plus the profile's
  moved sites. Before writing, every patch site must hold the `load_map` bytes the profile
  expects. Any mismatch stops the build.
- **Find free space**: scan the 4th MB for runs of zero (Evermizer) or `FF` (our extension),
  treat any non-empty 64 KB bank half as taken plus a margin, and also reserve the ranges its
  settings may write (`0x30FF00`, `0x310000`). Give `ExtensionAllocator` a list of reserved
  ranges and move the derived marker to a free place.
- **Do not mirror** the `$B0` sky zone when the image is already 4 MiB (keep Evermizer's bytes).
- **Doors the profile changed** are walked once on a ROM with that profile, then kept with it.
- **Patch collisions**: list the bytes both write before shipping (`patch-collisions` skill).
  Goal 0 overlaps.
- Write the door spoiler next to the user's ROM (`out/`, never in the repo) and the door seed
  into the derived marker.

### 4.8 In the World tab

Seed bar: a **Spoiler log** picker; with a log loaded, show its version, seed and settings, a
**Logic** toggle next to Chaos, and the check nodes on the Map Atlas (coloured by the sphere
they unlock in). The matrix of a room opens from the room's panel; each cell shows its
source (script, flood fill, walk, hand) and whether the walk proved it.

## 5. Milestones

| # | Step | Done when |
|---|---|---|
| E0 ✅ | Guard: `runDoorRandomizer` refuses an Evermizer ROM, until E4 (v0.604.0) | `door:rando` on an Evermizer ROM stops with a clear message |
| E1 🟨 | Spoiler-log parser (✅ v0.604.0, reads the owner's v051 log whole) (header, every table); the v051 profile for the measured settings (§3.4) as a checked-in table plus the CLI that measures a profile | the parser reads a real v051 log (from the owner); the profile reproduces §3.4 |
| E2 🟨 | Door and check nodes per room; matrix from scripts + collision flood fill, one act (Prehistoria) | every Prehistoria room has a matrix; `0x5b` west→north reads `cut` (✅ v0.605.0 for every room with a check, all acts; Revealer and in-room gates open) |
| E3 🟨 | Place → check-node table for v051 (section + row number); vanilla loot for the places a log leaves out | every row of the owner's log maps to a check node (✅ 339/339, 6 picks to check in-game) |
| E4 | Allocator with reserved ranges; both safety checks; build an Evermizer + doors ROM; door walk on it | the built ROM boots; replay-free walk of every shuffled connection |
| E5 | Solver (sphere search, no traps) + reject-and-retry, one act | a Prehistoria door seed on an Evermizer ROM is played to Thraxx and through the volcano by hand |
| E6 | All acts; acceptance rate per act; constructive growth if needed | a full seed beaten by hand |

## 6. Open questions for the owner

1. Which Evermizer versions to support: only the newest (v051), or every one we can measure?
2. Doors inside an act only, or later across acts (needs P1/P5 for each act boundary)?
3. Shuffle boss rooms when the logic can prove the weapon to win (P15), or keep them vanilla?
4. ✅ The owner's v051 log arrived (2026-12-21, §3.5). Still open: which settings change doors
   or scripts and therefore need a profile of their own.
5. Should a door seed also work on a vanilla ROM (our own item tokens, vanilla placement)? The
   same solver does both. A vanilla ROM is simply a placement with no Evermizer header.
