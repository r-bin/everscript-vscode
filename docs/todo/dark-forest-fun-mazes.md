# Dark Forest: mazes that are fun to walk

Status: 🟡 partly built. v0.513.0 built §3.1 as the **Wandering** algorithm (model, Everscript, the
tab's algorithm switch; block-bound shifting of §3.1 too). v0.514.0 replaced its staircase blocks
(owner: straight corridors, rows of identical dead ends) with a random tree per block (hunt and kill),
and renamed Fast / Twisty / shifting to the tab's Binary Tree / Growing Tree / Origin Shift: measured in the model and walked in the game,
see [../scripts/dark-forest.md §6](../scripts/dark-forest.md#6-the-forest-the-game-generates). The rest
is still a proposal (2026-12-06, on v0.512.1): those numbers come from the reference model and a
throwaway prototype, not from the game.

Builds on [../scripts/dark-forest.md §6](../scripts/dark-forest.md#6-the-forest-the-game-generates)
(how the in-game forest is grown) and [dark-forest-dynamic.md](dark-forest-dynamic.md) (the design).

Legend: ✅ measured on the model · 🧪 measured on a prototype · 🟡 to build · 💡 idea

## 1. The problem

The owner's observation: the way from the entrance to the exit is mostly an **L** or a **\\**. A fun
way takes more turns and goes through more of the forest.

Both shapes come straight out of the two growth modes:

- **Fast (L).** Every cell points south or toward one corner, so the way runs down a staircase from
  each exit until it meets the corridor along the bottom row or the corner's column. The way is
  *monotone*: it never goes back the way it came. It is the Manhattan distance plus a little.
- **Twisty (\\).** The way's walk leaves "going straight on" out of the choices on a roll below
  `straight` (192 of 256 on Hard, 218 on Insane). The walk therefore turns at almost every cell, and it
  turns left and right in turn. A walk that alternates turns is a **staircase**: a diagonal line.
  The "34 turns on Hard" in dark-forest.md §6 are mostly one-cell zigzags. They raise the turn count but
  do not change the shape.
- **Shifting** (Origin Shift) wears either shape down toward a uniformly random tree. That tree's way is
  only ~1.9× the distance between the exits, and its neighbourhood covers about half the grid (table below).

So **turns are the wrong measure**. A staircase has the most turns possible and still looks like a
line from one corner to the other.

### Pictures (model, Hard part 1, seed 4242; `*` = the way)

```
fast: way 29 cells — the L                      twisty: way 23 cells — the \
+---+---+---+---+---+---+---+   +---+    +---+---+---+---+---+---+---+   +---+
|   |   |       |   |   |   | * |   |    |           |               | *   * |
+   +   +   +---+   +   +   +   +   +    +   +   +---+   +---+   +---+---+   +
|       |   |   |   |   | *   * |   |    |   |       |   |   |         *   * |
+   +---+   +   +   +   +   +---+   +    +   +---+   +   +   +---+---+   +---+
|   |   |       |   | *   *     |   |    |   |       |           |     *   * |
+   +   +   +---+   +   +---+---+   +    +   +   +---+---+---+   +---+---+   +
|       |   |       | *             |    |   |           |       |     *   * |
+   +---+   +   +---+   +---+---+---+    +   +---+   +---+   +---+---+   +---+
|               |   | *     |   |   |    |       |       |       |     *   * |
+   +---+---+---+   +   +---+   +   +    +---+   +---+   +---+   +---+---+   +
|   |   |   |   | *   * |   |   |   |    |       |           |   |     *   * |
+   +   +   +   +   +---+   +   +   +    +---+---+   +---+   +   +---+   +---+
|   |   |   | *   * |               |    |           |       |   |     *   * |
+   +   +   +   +---+   +---+---+---+    +   +   +---+---+---+   +---+---+   +
|       |   | * |   |       |       |    |   |   |       |       |     *   * |
+   +---+   +   +   +   +---+   +---+    +   +---+   +   +   +---+---+   +   +
|           | * |               |   |    |       |   |       |     *   * |   |
+   +---+---+   +   +---+---+---+   +    +   +   +   +---+---+---+   +---+---+
| *   *   *   * |   |   |       | *      |   |       |           | *   * | *
+   +---+---+---+   +   +   +---+   +    +   +---+---+---+---+   +   +   +   +
| *                     |   | *   * |    |       |       |       |   | *   * |
+   +---+---+---+---+---+   +   +---+    +---+   +   +   +   +   +---+   +   +
| *   *   *   *   *   *   *   *     |    |           |       |       |   |   |
+---+---+---+---+---+---+---+---+---+    +---+---+---+---+---+---+---+---+---+

two-level (§3.1): way 51 cells                  walker (§3.2): way 67 cells
+---+---+---+---+---+---+---+   +---+    +---+---+---+---+---+---+---+   +---+
| *   *   *   *   *   * |     *   * |    |                 *   *   *   * |   |
+   +---+   +---+---+   +   +---+   +    +---+---+---+---+   +---+---+   +   +
| * |       |       | * |   |   | * |    | *   *   *   * | * |               |
+   +---+   +---+   +   +   +   +   +    +   +---+---+   +   +---+---+---+---+
| *   * |   |       | * |       | * |    | * |       | * | * | *   *   *   * |
+   +   +   +   +---+   +   +---+   +    +   +   +   +   +   +   +---+---+   +
|   | * |   | *   *   * |   | *   * |    | * |   |   | * | *   *         | * |
+---+   +---+   +---+---+---+   +---+    +   +   +---+   +---+---+---+   +   +
|     *   * | * |     *   *   *     |    | * |         *   *   *   * |   | * |
+   +---+   +   +---+   +---+---+   +    +   +---+---+---+---+---+   +---+   +
|       | * | * | *   * |           |    | *   *   *   * |         *   *   * |
+   +---+   +   +   +   +   +---+---+    +   +---+---+   +---+---+---+---+---+
|   | *   * | * | * |   |   |       |    |   |       | * | *   *   *   *   * |
+   +   +   +   +   +   +   +---+   +    +   +---+   +   +   +---+---+---+   +
|   | * |   | *   * |   |           |    |           | * | * |           | * |
+---+   +---+---+---+---+---+---+---+    +---+---+---+   +   +   +---+   +   +
|     *   * |           |           |    | *   *   *   * | * |       |   | * |
+   +---+   +   +---+   +   +   +---+    +   +---+---+   +   +---+---+   +   +
|   |   | * |   |   |   |   |   | *      | * |           | *   *   *   * | *
+   +   +   +   +   +   +   +---+   +    +   +---+---+---+---+---+---+   +---+
|   |   | *   * |       | *   *   * |    | * | *   *   *   *         | * |   |
+   +   +---+   +---+---+   +---+---+    +   +   +---+---+   +---+---+   +   +
|           | *   *   *   *         |    | *   *         | *   *   *   *     |
+---+---+---+---+---+---+---+---+---+    +---+---+---+---+---+---+---+---+---+
```

## 2. What to measure instead

The player sees one cell at a time and knows only that the exit is to the east (part 1) or the north
(part 2). So a way feels long and twisty when it **leads away from where the exit seems to be**,
**reaches every part of the forest**, and has **corridors** (runs of 2–4 cells) rather than a
cell-by-cell zigzag. Proposed measures, each computed on the way (`Forest.route()`):

| Measure | Definition | Fun when |
|---|---|---|
| cover | way cells / grid cells | high (40–60 %) |
| reach | grid cells within one step (8 directions) of the way / grid cells | high (≥ 80 %): no large region the way never comes near |
| stretch | (way length − 1) / Manhattan distance between the exits | high (≥ 3 on Hard) |
| away | share of the way's steps that move *away* from the exit (Manhattan) | 30–40 %: you must turn your back on the exit |
| run | mean length of a straight stretch of the way | 2–4: corridors, not a zigzag |
| same-sense | share of turns in the same sense as the turn before (left-left, right-right) | ~50 % or more: a U-turn or a switchback. Alternating turns (low) is a staircase |
| turns | direction changes on the way | kept for comparison only: a zigzag maxes it out |

✅ Today (means over 1,000 seeds, part 1, the far exit as the target):

| | way | cover | reach | stretch | away | run | same-sense | turns |
|---|---|---|---|---|---|---|---|---|
| Fast Medium | 20.4 | 29 % | 64 % | 2.06 | 23 % | 2.87 | 40 % | 6.5 |
| Fast Hard | 25.9 | 24 % | 55 % | 2.12 | 24 % | 3.09 | 33 % | 8.0 |
| Fast Insane | 28.3 | 22 % | 52 % | 2.07 | 24 % | 3.22 | 31 % | 8.5 |
| Twisty Medium | 23.4 | 33 % | 62 % | 2.29 | 25 % | **1.17** | 39 % | 18.3 |
| Twisty Hard | 38.2 | 35 % | 62 % | 3.05 | 30 % | **1.12** | 39 % | 32.2 |
| Twisty Insane | 53.2 | 42 % | 69 % | 3.84 | 34 % | **1.09** | 39 % | 46.9 |
| Hard, Origin Shift stirred (20,000 moves) | 23.6 | 22 % | 51 % | 1.86 | 20 % | 1.78 | 34 % | 12.5 |

Fast leaves about half the forest out of reach. Twisty reaches a little more, but with a mean run of
~1.1 cells: it is the zigzag. Part 2 is smaller and scores higher on cover and reach for all modes (in
a 4 × 3 grid most cells are next to anything).

## 3. Ways to get there

All of them keep what the forest needs: a tree (2 bits a cell, re-rooted at the exit, owl on the
way), 1–3 sides a cell counting exits, the cell you came into settled first, and the 78-byte block.

### 3.1 Two levels: a coarse route over blocks, then the cells (recommended)

Cut the grid into blocks of about 3 × 3 or 3 × 4 cells (Hard part 1, 9 × 12: 3 × 4 = 12 blocks).

1. **Coarse route.** A path over the blocks from the arrival's block to the far exit's block that
   visits many or all of them: a serpentine, a spiral, a U. This alone decides the big shape.
2. **Doors.** Where the route goes from block A to block B, join one cell of A to a neighbouring
   cell of B. Each door must keep both cells at 3 sides or fewer.
3. **Fill each block** as a tree that leads from the cell where you come in to the block's door out.
   The blocks the route skips hang off a neighbouring block by one door: they are dead-end regions
   (the expensive wrong turns).

🧪 Prototype: the coarse route is a randomized backtracking search for a path through every block
(2,000 steps at most, else the longest found), and each block is filled depth first, preferring to
go straight on. Over 500 seeds per row there were no failures and no cell outside 1–3 sides:

| | way | cover | reach | stretch | away | run | same-sense |
|---|---|---|---|---|---|---|---|
| Medium p1 | 38.0 | 54 % | 91 % | 3.83 | 36 % | 1.94 | 50 % |
| Hard p1 | 49.1 | 46 % | 84 % | 4.01 | 37 % | 1.91 | 45 % |
| Insane p1 | 59.8 | 47 % | 87 % | 4.40 | 38 % | 1.83 | 45 % |
| Hard p2 | 20.1 | 50 % | 88 % | 2.45 | 28 % | 1.67 | 48 % |

Compared with Twisty Hard, the way is 29 % longer and reaches 84 % of the forest instead of 62 %.

Why it fits the game:

- **The difficulty knob becomes the shape**: Easy, a coarse route of 2–3 blocks; Hard, every block;
  Insane, every block plus doors that make each block's inner way long. Easy can also leave
  `toward`-style shortcuts.
- **Cheap coarse step.** The block grid is ≤ 12 nodes. Better than a search in the VM: the tab writes a
  small table of coarse routes for the part's block grid into the per-ROM header (it already writes
  `FCFG` there). The game picks one by a random number, mirrored where the exits allow. That means no
  search at run time and no new temp bytes.
- **Fast stays Fast** (✅ v0.513.0, replaced in v0.514.0 by a random tree per block: the staircases
  lined up into straight corridors and rows of one-cell dead ends): fill each block with the existing one-pass staircase,
  pointed at the block's door instead of the part's corner. To keep the 3-side cap that door must
  be a corner of its block, as the corner is in `growFast` today. The L then exists only inside a
  3 × 4 block, which the player does not notice, while the coarse route gives the big shape. Cost
  stays one pass plus a door per block, so it should stay within the "first cell no later than a
  baked maze" budget. **Measure before claiming it** (`walk.mts --dynamic`).
- **Your cell first.** Grow from the arrival block forward, then re-root at the exit, as Twisty does
  today. The arrival block is then settled first.
- **Shifting keeps the shape** (💡): refuse an Origin Shift move whose new passage crosses a block
  border unless it replaces a door. Shifting then stirs the inside of the blocks and leaves the
  coarse route alone. An occasional coarse change (swap two doors) would be the big "the forest
  moved" event. It fits the existing freeze rule (a refused move is already a thing).

### 3.2 Fix the walk: corridors, switchbacks, waypoints

A smaller change to Twisty's way walk (`chooseDir` in `grow.ts`, `grow` in the .evs):

- **Run length instead of "not straight".** Go straight on until a run of `L` cells (2–4 by
  difficulty), then turn. This removes the zigzag.
- **Same-sense turns.** On a turn, prefer the same sense as the last turn on a roll below `q`. Two
  lefts in a row is a U-turn, the switchback that leads away from the exit. Alternating turns is the
  staircase. Costs one byte of state (the last sense) in the walker's locals.
- **Waypoints.** Instead of `toward` the far exit, aim at 1–2 waypoints first (random cells far from
  both exits and from each other), then the exit. `toward` already takes a target, so this only
  switches the target when the walk comes within a step of the waypoint.

🧪 Prototype (L 2/3/3/4, q 64/128/160/192, waypoints 0/1/2/2, Easy → Insane; the rest filled depth
first with the same run bias): no failures over 500 seeds; 1.0–1.5 tries a seed (a try fails when a
cell is left with no neighbour to join).

| | way | cover | reach | stretch | away | run | same-sense |
|---|---|---|---|---|---|---|---|
| Medium p1 | 28.7 | 41 % | 79 % | 2.88 | 30 % | 2.68 | 55 % |
| Hard p1 | 47.1 | 44 % | 80 % | 3.82 | 35 % | 2.67 | 56 % |
| Insane p1 | 44.6 | 35 % | 72 % | 3.23 | 32 % | 3.50 | 59 % |

Its corridors are the longest of all the variants (run 2.7–3.5). On Insane, a run of 4 makes the way
shorter, so tune `L` per size. It is still a Twisty-class cost (a depth-first walk in the VM, ~1,100
frames on Hard today), so it improves the opt-in mode, not the default. The waypoints can also be
used inside §3.1's blocks.

### 3.3 Exits that are close but far apart

Today the far exits sit apart (Doubles exit in the lower half, Timberdrake in the right half), so a
direct line already crosses the forest. With a coarse route (§3.1), the exits can be **near each
other**: part 1's exit in the upper half of the east column, a wall between it and the entrance, and
the way around the whole forest. Stretch is then the real measure. 💡 Owner's call: it changes what
vanilla players expect, since the exit is in sight on the map but not by the way.

### 3.4 Loops that do not shortcut the way

A loop (Loops on) between two cells on opposite sides of the way's fold can cut a 50-cell way to 15.
Rule (🟡): add a loop only where the two cells' tree distance is short (≤ 6, say), or where both are
off the way. Then a loop is an alternative, not a shortcut. Cheap: walk both pointers up a few steps
and stop.

### 3.5 Pick the best of several (baked mazes only)

The baked generator (`maze.ts` `generate`) already makes 40–80 candidates and keeps the best by
route length. Adding **reach** and **away** to its score costs nothing at run time. The in-game
generator cannot afford several candidates: the first cell has to show within the baked maze's
frames.

### 3.6 Dead ends worth exploring

A long way with no choices is a corridor, not a maze. Keep the junction count (dark-forest.md §6) and
make the wrong branches **3–6 cells deep**: long enough to cost something, short enough not to
annoy. In §3.1 this comes from the blocks off the route. The extras (sniff spots, the vendor) placed
at the ends of dead ends would make the detour pay. Today they are placed by template on entry; a
dead end is any 1-side template.

## 4. Plan

| # | Step | Check |
|---|---|---|
| F1 | 🟡 The measures of §2 in the model (`stats` for both modes) and in the tab's counts | unit test: today's means as in §2 ± noise |
| F2 | 🟡 §3.5 baked score with reach + away | the tab's preview; baked walk unchanged |
| F3 | ✅ v0.513.0 §3.1 in the model (`model/wander.ts`): Hard part 1 reach 92 %, stretch 3.9 | `dark-forest-shifting.test.mts` (wandering tests) |
| F4 | ✅ v0.513.0 the same in `dark-forest.evs`: first cell 127-133 frames, game 100 %, compile ~6.5 s | `walk.mts --dynamic`, `dark-forest-walk.test.mts` (hard-wandering, both parts) |
| F5 | 🟡 §3.2 for Twisty (run length, same-sense, waypoints) | `dark-forest-shifting.test.mts`: run ≥ 2, same-sense ≥ 50 % |
| F4b | ✅ v0.514.0 a random tree per block (hunt and kill, `WBRANCH` 32-112 by level; staircase as fallback): Hard part 1 reach 95 %, stretch 4.7, 17 junctions on the way; walked Hard + Insane, both parts | `dark-forest-shifting.test.mts` (wandering blocks), `walk.mts --dynamic` |
| F6 | ✅ block-bound shifting (v0.513.0, Wandering); 💡 loop rule (§3.4), close exits (§3.3), an occasional coarse change (swap two doors) | walk with shifting on; owner's call on §3.3 |

Judge every step by cover / reach / stretch / run, not turns. The existing test "turns and junctions
rise with difficulty" should then become "reach and stretch rise with difficulty".
