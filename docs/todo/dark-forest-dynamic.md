# Concept: a Dark Forest generated in the game

Status: ✅ built in v0.509.0 as Everscript (owner's choice), with these changes: the generator runs as its own
thread (the first cell waits only for the tree; the owner's tip), extras are placed as you explore (placing them
up front cost ~400 frames), the block is 78 bytes at `$7E:2843` (Everscript's CUSTOM_MEMORY starts at `$2891`,
not `$28A0`), and a VM quirk (a shift by 0 gives 0) is worked round. What was built and checked:
[../scripts/dark-forest.md §6](../scripts/dark-forest.md#6-the-forest-the-game-generates). Still open from §10:
the timer mode of §5, re-entry giving the same forest. v0.510.0 replaced the start (binary tree + K moves) with a
way-first growth (more turns and junctions with difficulty; dark-forest.md §6); Origin Shift is now the shifting
step only. v0.511.0: that growth lagged the game for seconds, so a fast one-pass tree is the default and the
way-first one is the tab's Twisty option; shifting capped at 8 moves a room change. The rest of this file is the
design as proposed.

**Route shape** (2026-12-06): the ways are mostly an L (Fast) or a diagonal zigzag (Twisty). Proposals
and measures: [dark-forest-fun-mazes.md](dark-forest-fun-mazes.md).

**Likely fixed in v0.515.0 (below):** Twisty with cells settled early can give a cell four sides (no template): seen once,
Insane part 1, `walk.mts --dynamic` with `WALK_DELAY=7 WALK_STAND=20`, cell 86. Suspects: `serve` (side
passages until full) against a cell the walk's head or a paused `free_dirs` mask still counts as free;
the final sweep. Reproduce with that walk, read the block when cell 86 is shown, compare the degree rule.
Broader (2026-12-06, v0.512.0 and v0.512.1 alike): Twisty **Hard**, `WALK_STAND=20`, `WALK_DELAY` 0/3/7/11:
two of four walks fail in both builds: a step the model calls open is blocked (`no step`), or the finished
maze's neighbours disagree (`cell 85 E and cell 86 W disagree`). Insane passed all four in v0.512.1. Only
with an impatient player (room changes that wait: `serve`), so the settling path is the suspect.
New suspect (v0.515.0, found reading the room change, not yet reproduced): a settled cell shown early
was not an exit cell, so the room change could place an extra on it (`extra_unplaced`, a 1-in-2 roll)
and write its number into HOSTS, which is the growing tree's bitmap while PHASE.GROWING. A cell then
seems in the tree or out of it wrongly: that gives exactly a fourth side or two neighbours that
disagree. v0.515.0 places no extra before DONE (as the model's `lookup` always did). Checked: Twisty
Hard, `WALK_STAND=20`, the v0.514.0 script against v0.515.0's: old 2 of 4 bad (`WALK_DELAY=11`: the
finished maze not playable; `3`: 400 moves without reaching the exit), new 8 of 8 passed (delays 0, 1, 3,
5, 7, 9, 11, 13). Likely fixed; close after Insane impatient walks pass too.

Builds on [../scripts/dark-forest.md](../scripts/dark-forest.md)
(how room 0x22 stores its maze) and the 🌲 Forest tab (`src/games/evermore/dark-forest/`), which today
bakes one maze into the ROM. Here the ROM holds **no maze**: the game generates one when you walk in,
keeps it while you are inside, and forgets it when you leave.

Legend: ✅ read from the code or docs · 🟡 to build · 🔴 to verify first · 💡 idea

## 1. What it must do

| # | Requirement | How (section) |
|---|---|---|
| R1 | No precompiled maze; generated on entry | the enter script fills the matrix when it is empty (§4) |
| R2 | Width × height from the difficulty | per-difficulty table (§6) |
| R3 | A maze that can morph around you | **Origin Shift** (§2) |
| R4 | Cells stay constant until you leave | nothing writes the matrix unless shifting is on (§4) |
| R5 | Optional, default off: shifting while inside (time or event) | shift batches with a frozen current cell (§5) |
| R6 | Leaving invalidates the maze | free: the temp block is cleared on every room load (§3) |
| R7 | Owls and/or loops by difficulty | owl = on the route to the exit, loops = a short extra-edge list (§6) |
| R8 | (owner's idea) an x·y matrix in the temp block, read by indirect addressing | yes, 2 bits per cell (§3) |

## 2. The algorithm: Origin Shift

Origin Shift (published by CaptainLuma, 2023) keeps a **perfect maze** (one way between any two cells)
as a tree in which every cell points at one neighbour, and all pointers lead to one cell, the
**origin**. A passage is open between two cells exactly when one points at the other. The whole maze is
one direction per cell: **2 bits**.

One move:

1. Pick a random neighbour `n` of the origin `o`.
2. `o` points at `n`.
3. `n` points nowhere: `n` is the new origin.

The result is again a tree of all cells, so it is again a perfect maze. A move either changes nothing
(when `n` already pointed at `o`, the passage just turns round) or swaps one passage for another
(opens `o–n`, closes `n`'s old passage). Many moves in a row stir the whole maze, and **any number of
moves never disconnects it**: the exit is always reachable.

### 2.1 Three moves on a 4 × 3 grid

Arrows are the pointers, `●` / `O` the origin. Computed by a small simulator, not drawn by hand.

```
start (binary tree,       move E: (0,1) pointed       move S: (1,1) pointed       move S: (2,1) pointed
origin top left)          at the origin: reversal     at the origin: reversal     WEST, not at the origin:
                          (no wall changes)           (no wall changes)           a real rewire
 ●  ←  ←  ←                →  ●  ←  ←                 →  ↓  ←  ←                  →  ↓  ←  ←
 ↑  ↑  ←  ↑                ↑  ↑  ←  ↑                 ↑  ●  ←  ↑                  ↑  ↓  ←  ↑
 ↑  ←  ↑  ←                ↑  ←  ↑  ←                 ↑  ←  ↑  ←                  ↑  ●  ↑  ←

+---+---+---+---+         +---+---+---+---+          +---+---+---+---+           +---+---+---+---+
| O             |         |     O         |          |               |           |               |
+   +   +---+   +         +   +   +---+   +          +   +   +---+   +           +   +   +---+   +
|   |       |   |         |   |       |   |          |   | O     |   |           |   |       |   |
+   +---+   +---+         +   +---+   +---+          +   +---+   +---+           +   +   +   +---+
|       |       |         |       |       |          |       |       |           |   | O |       |
+---+---+---+---+         +---+---+---+---+          +---+---+---+---+           +---+---+---+---+
                                                                                  opened (1,1)–(2,1)
                                                                                  closed (2,0)–(2,1)
```

### 2.2 Why it fits the forest

- **Start state for free.** The *binary tree* maze (every cell points north or west, row 0 west,
  column 0 north) is already a valid Origin Shift tree with the origin in the top-left corner. One pass,
  no stack.
- **No cross, ever.** In a binary tree a cell has its own passage plus at most the ones from its east
  and south neighbours: at most 3 sides. Room 0x22 has no four-way template, so this matters. Moves keep
  the cap by refusing any move whose origin already has its maximum (3, or 2 on an exit cell).
- **Every cell is a template.** A cell has 1–3 open sides, and each of the 14 non-empty, non-cross side
  sets is exactly one template ([dark-forest.md §3](../scripts/dark-forest.md#3-the-14-templates)).
  Sides → template is one 16-entry lookup.
- **The route is built in.** If the origin sits on the exit cell, following the pointers from any cell
  is the way out. The owl's route = the pointer chain from the entrance.
- **Re-rooting is free.** Moving the origin along an existing passage is a reversal (no wall changes).
  So after any shuffle the origin can walk back to the exit along the tree path without changing the
  maze.
- **It shifts locally.** A move touches 3 cells (`o`, `n`, `n`'s old target). That is what lets the
  maze morph while the cell you stand in stays put (§5).

## 3. Storage: a matrix in the temp block

✅ Facts:

- `temp[]` is `$7E:2834`–`$7E:28FB` (200 bytes, `temp[0]`..`temp[99]` as words) and is **cleared on
  every room load** ([TEMP_COMPILER_ARENA](../../src/games/evermore/localizations/knowledge/wram/TEMP_COMPILER_ARENA.md)).
- Room 0x22 is never reloaded while you walk the maze: a cell change is a fade, a camera move and new
  object states ([dark-forest.md §1](../scripts/dark-forest.md#1-the-idea)). Leaving loads room 0x21,
  0x1F or 0x20, which clears temp. **R6 needs no code.**
- Vanilla room 0x22 uses `temp[1]` (cell), `temp[3]` (previous cell), `temp[5]` (template),
  `temp[7]` (landing side), `temp[13]` (the owl). 🔴 A full census of the room's temp use comes first.
- Indirect access: expression sub-ops `$55` / `$56` read the word / byte at the address in the current
  value; opcode `0x7A` writes to a computed `$7E` address with no bounds check
  ([vm.md](../scripts/vm.md), [opcodes.md](../scripts/opcodes.md)). In Everscript that is `Deref`
  (`expr[offset]`, `write deref`). 🔴 Whether `0x7A` writes a byte or a word: the sketch below does a
  word read-modify-write, which is safe either way.
- In Everscript builds, `CUSTOM_MEMORY` sits at `$28A0` and up (e.g. `RETURN` = `$28E4`), so the block
  stays below `$28A0`.

The cell number stays vanilla's: `row × 10 + column` (part 2: `150 + row × 10 + column`), so the step
triggers' ±1 / ±10, the landing sub and the Wings hook (`temp[1] < 140`) all keep working. The matrix
index is the **local** number `row × 10 + column` (< 140), 4 cells per byte:

```
byte  = TREE + (local >> 2)
shift = (local & 3) × 2
ptr   = (byte >> shift) & 3          0 = N (−10)   1 = E (+1)   2 = S (+10)   3 = W (−1)
```

Proposed block (`MAZE` = a free temp offset under `$28A0`, 🔴 after the census):

| Offset | Size | Name | Meaning |
|---|---|---|---|
| +0 | 2 | `STATE` | 0 = empty (what a room load leaves), 1 = part 1 ready, 2 = part 2 ready |
| +2 | 1+1 | `W`, `H` | size in cells (W ≤ 9: column 9 stays free for exit numbers) |
| +4 | 2 | `BASE` | 0 or 150 |
| +6 | 2 | `ORIGIN` | local number of the origin (kept on the exit cell between batches) |
| +8 | 2+2 | `ENTRY`, `EXIT` | local numbers of the two exit cells |
| +12 | 2+2 | `ENTRY_NO`, `EXIT_NO` | the `temp[1]` values one step outside (what the room-change script compares) |
| +16 | 2 | `SHIFT` | shift mode and counter (§5) |
| +18 | 8 | `SIDES_OF` | sides → template, 16 nibbles (written at init: one deref can't reach ROM) |
| +26 | 8 | `LOOPS` | up to 4 extra passages: `cell \| side << 8` (side E or S) |
| +34 | 35 | `TREE` | 140 cells × 2 bits |
| | **69** | | |

One byte per cell (140 bytes) would save the shifts and masks but does not fit next to
`CUSTOM_MEMORY`; 2 bits does, in both vanilla-based Play builds and Everscript builds.

A cell's sides are its own pointer, every neighbour pointing back at it, its loops, and its exit:

```
sides(c) =  (c != ORIGIN ? bit(ptr(c)) : 0)
          | (row > 0   && ptr(c − 10) == S ? N : 0)
          | (col < W−1 && ptr(c + 1)  == W ? E : 0)
          | (row < H−1 && ptr(c + 10) == N ? S : 0)
          | (col > 0   && ptr(c − 1)  == E ? W : 0)
          | loops(c) | exitSide(c)
template = SIDES_OF[sides]            N=1 E=2 S=4 W=8
```

`SIDES_OF` from [dark-forest.md §3](../scripts/dark-forest.md#3-the-14-templates):

| sides | N | E | NE | S | NS | ES | NES | W | NW | EW | NEW | SW | NSW | ESW |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| mask | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 |
| template | 14 | 9 | 4 | 13 | 3 | 2 | 10 | 7 | 5 | 1 | 12 | 8 | 11 | 6 |

Sketch of the read, Everscript-ish (syntax per the compiler's `Deref`; not compiled):

```
fun maze_ptr(local) {
    // byte at TREE + local/4, then the 2-bit field
    return (deref_byte(MAZE.TREE + (local >> 2)) >> ((local & 3) << 1)) & 3;
}
fun maze_set_ptr(local, dir) {
    arg[0x10] = MAZE.TREE + (local >> 2);
    arg[0x12] = (local & 3) << 1;
    deref(arg[0x10]) = (deref(arg[0x10]) & ~(3 << arg[0x12])) | (dir << arg[0x12]);
}
```

## 4. Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Outside
    Outside --> Entering: load room 0x22 (temp cleared)
    Entering --> Generate: STATE == 0
    Generate --> Ready: binary tree, K moves, exits, loops,<br/>re-root at EXIT, STATE = part
    Ready --> Step: walk through an opening
    Step --> Shift: shifting on (optional)
    Shift --> Lookup
    Step --> Lookup: shifting off
    Lookup --> Ready: temp[5] = SIDES_OF[sides(temp[1])],<br/>camera, objects, owl, enemies
    Lookup --> Outside: temp[1] == ENTRY_NO / EXIT_NO → load_map<br/>(the room load clears temp = maze gone)
```

1. **Enter** (`$99:C2CA`): a `call` into the extension first. If `STATE == 0`, pick the part from the
   arrival in `$7E:24F7` (✅ −6 from 0x21 or 119 from the Doubles west side → part 1; 169, the bridge,
   or 146, Timberdrake → part 2) and generate:
   - write `W`, `H`, `BASE` and `SIDES_OF` from the difficulty;
   - choose the exits: part 1 entrance in row 0, column 1..W−2, Doubles exit in column W−1, any row
     (so the two never share a cell);
     part 2 bridge in column 0, Timberdrake exit in row 0. Exit numbers: north `c − 10`, east
     `row×10 + W`, west `row×10 − 1` (column 9 of the row above), as vanilla's 118 → 119 and
     170 → 169. None of them is a cell;
   - binary tree in one pass; where a choice would give an exit cell (or its neighbour) a fourth
     side, take the other direction (always possible: entrance column ≥ 1, the bridge's east
     neighbour points north);
   - K Origin Shift moves (difficulty, §6), each refused when it would exceed a cap;
   - loops: pick up to `LOOPS` pairs of neighbours that are not joined and both have a free side;
   - re-root at `EXIT`; set `STATE`.

   Then the vanilla arrival code goes on, but starts from `ENTRY_NO` / `EXIT_NO` instead of the
   constants (the other rooms still write the old values; this is the same trick the Play build
   uses today).
2. **Room change** (`$99:BC6D`): the four exit tests compare `temp[1]` with `ENTRY_NO` / `EXIT_NO`;
   the 14-block template chain becomes `temp[5] = SIDES_OF[sides(temp[1])]`. Canopy: by area and
   `temp[1] % 6` (each cell keeps one, cosmetic). Owl: §6.
3. **Leave**: nothing to do.

🔴 Things that might reload room 0x22 while inside, and so give a new maze: death (respawns at 0x21's
save point, so harmless), `restart_room_at` (`0x21`, re-runs the enter script: does it clear temp?),
Wings (leaves the forest).

## 5. Shifting while you are inside (default off)

The screen only ever shows one cell, and its walls are object states set once, at the room change. So
the matrix can change at any time **as long as the cell you stand in keeps its sides**: the opening you
walk through must lead into a cell with the matching opening, or sub 7 lands you on an impossible side
([dark-forest.md §2](../scripts/dark-forest.md#2-the-scripts), `$99:B0BB`).

**Freeze rule.** Let `P = temp[1]`. A move from `o` to `n` (old target `p`) opens `o–n` and closes
`n–p`. Refuse it when `P` is `o`, `n` or `p`, **unless** it is a reversal (`n` already points at `o`:
nothing opens or closes). The origin can always leave `P` by a reversal (all of `P`'s passages point
in when it is the origin), so it never gets stuck. Option: freeze `temp[3]` too, so the way you came
back is always there.

Moves never disconnect the tree, so **the exit stays reachable from wherever you stand**; only the way
there changes. After a batch, re-root at `EXIT` so the owl still points the right way.

Below: a 6 × 4 maze, entrance `E` (north), exit `X` (east), you at `P`, `·` = the route from the
entrance (the owl's cells). 12 rewires, 30 reversals and 2 refused moves later (simulated, mulberry32
seed 7):

```
before                                     after a shift batch
+---+---+---+---+---+---+                  +---+---+---+---+---+---+
|       | E   ·   · |   |                  | ·   · | E         |   |
+   +---+   +   +   +   +                  +   +   +   +   +   +   +
|       |   | P | ·     |                  | · | ·   · | P |       |
+   +---+---+---+   +---+                  +   +   +---+---+---+---+
|       |       | ·   X |                  | · |   |           | X |
+---+   +---+   +---+   +                  +   +---+---+---+   +   +
|                       |                  | ·   ·   ·   ·   ·   · |
+---+---+---+---+---+---+                  +---+---+---+---+---+---+
P: one opening, north                      P: one opening, north (frozen)
route: 5 cells, east                       route: 13 cells, round the west
```

You see nothing change. Step north and the cell you reach is not the one you would have found before:
the short way east is gone, and the way out now runs round the west side of the forest.

Triggers (one of):

| Mode | When | Notes |
|---|---|---|
| `off` (default) | never | R4: the maze is constant until you leave |
| `steps` | every N room changes, K moves, before the lookup | deterministic, hidden by the fade; no extra thread |
| `timer` | a thread the enter script starts: `sleep(T)`, then K moves, loop | needs a free script slot; the frame counter (`$58`/`$59`) can pace it |

A batch must not yield halfway: the VM is cooperative (a thread runs until a yielding instruction), so
moves written with assignments, expressions and jumps only are atomic against the room-change script.
🔴 Confirm `0x7A` and the jumps continue in the same frame (vm.md lists jumps as "continues").

## 6. Difficulty

Starting values, to tune by play:

| | Part 1 W × H | Part 2 W × H | Initial moves K | Loops | Owls |
|---|---|---|---|---|---|
| Easy | 5 × 6 (30) | 4 × 3 (12) | 2 × cells | 4 | every route cell |
| Medium | 7 × 10 (70) | 6 × 4 (24) | 5 × cells | 2 | route cells with 3 sides (where you could go wrong) |
| Hard | 9 × 12 (108) | 8 × 5 (40) | 10 × cells | 1 | none |
| Insane | 9 × 14 (126) | 9 × 10 (90) | 10 × cells | 0 | none |

Vanilla is about Hard: 110 + 30 cells. Part 2 ends by row 24 (cells < 250; 255 is a "no cell"
constant). Fewer initial moves leave more of the binary tree's long north and west corridors, which is
easier: K is a difficulty knob of its own.

- **Owl.** On entering cell `c`, walk the pointers from `ENTRY` to the origin (= `EXIT`); the owl
  perches if `c` is on that chain (vanilla's owl sits on exactly the route cells). Its spot comes from
  the cell's canopy, as the Play build already does ("the spot vanilla uses most with its canopy").
  💡 On Easy the owl could perch on the side the pointer leads to: a hint in every cell.
- **Loops** are kept out of the tree so the tree stays a tree; the route ignores them (it is still a
  valid way). A shift that would open a passage that is already a loop removes the loop entry.

## 7. What else is keyed by cell number

Every extra tests `temp[1]` against a vanilla number ([dark-forest.md §2](../scripts/dark-forest.md#2-the-scripts)):
15 sniff spots (each its own flag), 10 signs, the vendor (95), the Oglin (155, story flags), the owl.
In a generated maze cell 12's loot would turn up in whatever cell 12 is now. Proposal, **owner's
call**:

- sniff spots and the vendor go to dead ends (a perfect maze always has some), stored as cell numbers
  in the block, the tests rewritten to compare with them; the flags stay, so each loot is still once
  per save;
- the Oglin likewise, part 2 only;
- signs off (their texts were written for the vanilla layout);
- enemies unchanged (a roll per cell, part odds by `temp[1] < 140`).

That adds a few words to the block (≤ 20 bytes for 4 sniff spots + vendor + Oglin).

## 8. Cost

The VM interprets each expression sub-op, so generation is the expensive part: a move is about four
statements of ~10–16 sub-ops (2-bit reads, a cap check, two writes). Rough guess, 🔴 to measure: a few
thousand CPU cycles per move, so K = 5 × 70 moves on Medium is a few seconds at worst. It runs behind
the fade from room 0x21, but seconds are too long. Options, in order:

1. Measure first (headless boot, count frames from the enter script to the fade-in).
2. Smaller K (the binary tree is already a maze; K only removes its bias).
3. 🟡 Generate in a native 65816 routine behind a custom opcode
   ([custom-opcodes.md](custom-opcodes.md), way A: a repointed free table entry). The script side
   stays as above; only `generate` and `shift(K)` are native. The matrix format does not change.

The game's RNG (`$2A` / `$2B`) serves everything else too: generation consumes many rolls, which
shifts combat luck afterwards (harmless in play, but it breaks replays through the forest).

## 9. Plan

| # | Step | Check |
|---|---|---|
| M1 | 🟡 TS model `dark-forest/model/shifting.ts`: binary tree, moves with caps, freeze, re-root, sides → template, route | unit tests: always a spanning tree; 1–3 sides incl. exits; frozen cell's sides unchanged after any batch; re-root keeps every passage; route ends at the exit |
| M2 | 🔴 Census of room 0x22's temp use; pick `MAZE`; confirm `0x7A` width and no yield | the script viewer + one headless run |
| M3 | 🟡 Emit the bytecode (the Forest tab already writes chains at `$BC:C000`); Play option "generated in game" | read the matrix back from WRAM after entry and compare with the TS model given the same moves |
| M4 | 🟡 `walk.mts --dynamic`: read the matrix from WRAM each cell, compute the route, walk it out of both parts | emulator tier, Boy invincible ([dark-forest.md](../scripts/dark-forest.md#evidence)) |
| M5 | 🟡 Shifting `steps` / `timer`, walked with shifting on; extras placement (§7) | walk test with shifts every step |
| M6 | 🔴 Frame budget; native generator if needed | frames from enter to fade-in |

## 10. Open questions

- §7: what happens to sniff loot, the vendor, the Oglin and signs.
- Does `restart_room_at` (or anything else inside the forest) clear temp?
- Difficulty fixed when the ROM is built (Forest tab), or chosen in game (a save byte set by an NPC
  or sign)? The concept works with both: only the difficulty table read changes.
- Should re-entering part 1 from the Doubles clearing give a new maze (it does, by R6) or the same
  one? "The same" would need the seed in a save-area byte instead of temp.
