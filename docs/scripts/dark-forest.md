# The Dark Forest maze (room 0x22)

How Gothica's Dark Forest is stored: a maze of 140 cells that is really **one room** whose
scripts keep drawing the same five pictures with different walls. Addresses are the US ROM.
Everything here was read from the room's scripts and checked in the running game (see
[Evidence](#evidence)).

Code: `src/games/evermore/dark-forest/` (the **🌲 Forest** tab: the maze drawn from the ROM, the
generator, Play, and the forest the game generates itself, §6). Rooms around it: 0x21 (the entrance with the save point), 0x1F (the Doubles
clearing), 0x20 (Timberdrake's clearing).

## 1. The idea

Room 0x22 is 75×79 tiles. Five rectangles of it are **areas**, each one screen-sized piece of
forest path. Room objects close some of an area's openings. An area plus a set of object states
is a **template**, and each template is one cell shape: the 14 non-empty sets of sides except the
four-way cross.

The maze is a grid **10 cells wide**. A cell's number is `row × 10 + column`, kept in `temp[1]`
(`$7E:2835`). Walking off a cell through an opening runs a step trigger that adds ±1 or ±10 to
`temp[1]`. The room-change script then looks the new number up in a list, which decides the
template (`temp[5]`, `$7E:2839`). It moves the camera to that template's area, sets the objects
and puts the party at the opening it came through. The room is never reloaded: the screen fades
and you stand in "another" piece of forest.

So the layout is **not** in the map data. It is the lists in one script, `$99:BC6D`.

## 2. The scripts

| Address | What it does |
|---|---|
| `$99:C2CA` | **Enter.** Loot table (Nectar / 100 Talons / Feather), then the arrival cell from `CUTSCENE_TRIGGER_INDEX_F7` (`$7E:24F7`), which the previous room wrote: `-6` from room 0x21, `119` / `169` from the Doubles clearing's west / east side, `146` from Timberdrake's clearing. It spawns the owl, sets `WINGS_HOOK` (`$7E:0EB4` via `temp[1] < 140`: `0x179a` → `$92:D4B3` `load_map(0x09, 0x15, 0x21)` Waterfall when `< 140`, `0x179d` → `$92:D4BB` `load_map(0x05, 0x20, 0x1f)` Doubles west otherwise), then calls the step script that walks into the first real cell. Note: per-room reset `$90:8E90` (`$90:8F30`: `sta $0EB4` with `$FFFF`) clears `WINGS_HOOK` on every `load_map` transition, and rooms `0x21`, `0x1F`, and `0x20` attach no Wings hook in their enter scripts (`$99:A7FA`, `$99:CCDB`, `$99:CDDC`). Inside room `0x22`, normal or OOB trigger jumps only call `$99:BC6D` without re-running `$99:C38A`, so Wings keep the anchor from whichever part of the forest you last entered until you leave room `0x22` or cast Wings. Room `0x1F` (Doubles clearing) has west step-on trigger `(2..4, 15..22)` and east step-on trigger `(50..52, 12..23)` (`46 tiles = 736 px` walk across the clearing). |
| `$99:AA89` | Step **south**: `temp[3] = temp[1]; temp[1] += 10`, freeze, walk 2 tiles, call `$99:BC6D`. Trigger id `$048C` (5 rectangles). |
| `$99:AA70` | Step **west** (`-1`, id `$048F`); `$99:AAA2` step **east** (`+1`, id `$0492`); `$99:AA57` step **north** (`-10`, id `$0495`). |
| `$99:BC6D` | **Room change.** Fade out (`$99:AA3D`), clean up (`$99:B69B`: destroy the last cell's NPC and enemy, hide the owl). Then the exits: `temp[1]` = `-6` → room 0x21, `119` → 0x1F (west side), `169` → 0x1F (east side), `146` → 0x20. Otherwise the **template chain** (`$99:BCD3`–`$99:C192`): 14 blocks `if temp[1] in {…}: temp[5] = k`. It ends at `$99:C193`, which calls subs 4, 5, 6 and 7, starts the fade-in (`$99:AA23`) and walks the party in (`$99:B36E`). |
| `$99:AF97` | Sub 4, **camera**: the area's bounds (`MAP_X/Y_START/END`) for the template, then the canopy (sub 10). |
| `$99:AABB` | Sub 10, **canopy**: `FOREGROUND_OFFSET_X/Y` per cell, i.e. which branches hang over the screen. 12 choices: 6 for the wide areas 1–2, 6 for the narrow areas 3–5. Purely cosmetic. |
| `$99:B3BF` | Sub 5, **objects**: per template the states of objects 0–8 and 19 (the walls), and per special cell a sniff spot or sign object shown until its flag is set. |
| `$99:B7DF` | Sub 6, **people**: the vendor (cell 95), the Oglin (cell 155, story flags), the owl's perch per cell (lists of cells), then the enemies: `arg[0] = random() & 3`; 0 means none, else one or two from `$99:B6BF`. That picks hedgehog / green spider / drake, with other odds in the second part. |
| `$99:B0BB` | Sub 7, **landing**: the direction you came from (`temp[1] - temp[3]`: 10 from the north, 1 from the west, −1 from the east, else from the south) gives `temp[7]`. With the template's area that picks where the party is put and where the camera pans from. When arriving from an impossible side (Area 1/2 from north, Area 4 from south, Area 5 from east), `$99:B0BB` branches past `(PATH_VECTOR_ORIGIN_X, PATH_VECTOR_ORIGIN_Y) = ...`, so `teleport()` places the Boy at the previous cell's `PATH_VECTOR_ORIGIN` before `$99:B36E` walks him `±3` tiles (`±48 px`). Likewise in `$99:BC6D`, if `temp[1]` matches no template list (void cell), `temp[5]` keeps its previous value. |
| `$99:BB9D` | B trigger, **sniff**: `if temp[1] == 12: loot …` for 15 cells, each with its own flag. |
| `$99:C1E4` | B trigger, **signs**: the text of the sign in cells 15, 20, 42, 46, 64, 66, 106, 124, 153 and 176. |

Every per-cell extra (sniff, sign, NPC, owl) is a test of `temp[1]`, so it belongs to a cell
number, not to a place in the room.

## 3. The 14 templates

| Template | Area | Open | Objects (index: state) | Vanilla cells |
|---|---|---|---|---|
| 1 | 1 | E W | 0:0 1:0 | 11 |
| 6 | 1 | E S W | 0:1 1:0 | 4 |
| 7 | 1 | W | 0:0 1:1 | 11 |
| 2 | 2 | E S | 3:0 2:1 | 19 |
| 8 | 2 | S W | 2:3 3:1 | 12 |
| 9 | 2 | E | 2:2 3:0 | 4 |
| 3 | 3 | N S | 4:0 5:0 | 14 |
| 10 | 3 | N E S | 4:0 5:1 | 8 |
| 11 | 3 | N S W | 4:1 5:0 | 12 |
| 4 | 4 | N E | 6:0 7:0 | 14 |
| 12 | 4 | N E W | 6:0 7:1 | 10 |
| 5 | 5 | N W | 8:0 19:0 | 10 |
| 13 | 5 | S | 8:1 19:1 | 4 |
| 14 | 5 | N | 8:2 19:0 | 7 |

Areas (16px tiles, inclusive, from sub 4): 1 = x 0–26, y 0–15; 2 = x 28–55, y 0–15; 3 = x 0–17,
y 18–42; 4 = x 19–36, y 18–42; 5 = x 38–55, y 18–42. In state 0 each area shows its first
template (1–5). The open sides were not written anywhere: they were **inferred**. Every pair of
neighbouring cells must agree on the side between them, and with the step triggers each area has,
that gives one answer with no conflict over all 140 cells. The renders confirm it
(`src/games/evermore/dark-forest/render.ts`).

Areas 1 and 2 have no north triggers, area 4 no south one and area 5 no east one, so no template
can be a cross.

## 4. The vanilla maze

`═` joins cells east–west; each glyph shows the cell's open sides (`╹╺╻╸`: a dead end towards
its opening). Row numbers are `temp[1] / 10`.

```
            ║   ▲ entrance
 0      ╔═╗ ║   ╻
 1      ║ ╚═╩═══╣ ╔═╸
 2  ╔═══╩═══╗ ╔═╩═╣
 3  ╠═╦═╸ ╔═╣ ╠═══╩═╸
 4  ╠═╝ ╔═╝ ║ ╚═╦═╗
 5  ║ ╔═╣ ╔═╩═╸ ╹ ║
 6  ╚═╣ ║ ╹ ╔═╗ ╔═╩═╸
 7  ╔═╝ ╚═╗ ║ ╹ ╠═╗ ╻
 8  ╠═╸ ╔═╩═╩═╸ ║ ╚═╝
 9  ║   ╠═══╗ ╺═╝ ╔═╗
10  ╚═╸ ╚═╗ ║ ╔═══╣ ╹
11    ╔═╗ ║ ╚═╝ ╻ ╠═══   ► doubles
12    ║ ╚═╣ ╔═══╣ ╚═╗
13    ╹   ╚═╝   ╹ ╺═╝

                ║   ▲ boss
15      ╔═══╦═╸ ║ ╻
16  ╺═╦═╩═╗ ║ ╺═╩═╣
17 ═══╣ ╔═╣ ╠═╸ ╔═╣   ◄ bridge
18    ╚═╝ ╹ ╚═══╝ ╚═╸
```

- **Part 1**, cells 2–138 (110 cells, 112 links: 3 loops). Enter at cell 4 from room 0x21,
  leave at cell 118 east into the Doubles clearing. The shortest way takes 29 steps.
- **Part 2**, cells 152–188 (30 cells, 30 links: 1 loop). Enter at cell 170 from the Doubles
  clearing's east side (the bridge), leave at cell 156 north to Timberdrake. 16 steps.
- Row 14 is empty, so the parts never touch. `temp[1] < 140` tells them apart (Wings hook,
  enemy odds).

Cell lists by template (as the chain tests them, first match wins):

| Template | Cells |
|---|---|
| 1 | 15 21 23 36 93 106 118 125 153 170 185 |
| 2 | 2 17 20 25 33 42 51 53 64 66 70 82 97 105 111 124 152 172 176 |
| 3 | 4 12 44 50 57 62 74 86 90 104 113 121 156 164 |
| 4 | 13 45 60 72 87 100 102 114 122 127 133 181 184 187 |
| 5 | 41 43 71 88 96 115 134 138 182 186 (45 is listed too, but 4 wins) |
| 6 | 31 46 154 161 |
| 7 | 18 32 38 55 68 81 85 101 155 175 188 |
| 8 | 3 24 47 65 73 77 94 98 103 112 128 163 |
| 9 | 95 137 160 165 |
| 10 | 30 35 40 76 80 92 117 174 |
| 11 | 16 27 34 52 61 107 123 126 167 171 173 177 |
| 12 | 14 22 26 37 54 67 83 84 162 166 |
| 13 | 6 78 116 157 |
| 14 | 56 63 75 108 131 136 183 |

Oddities, all harmless: cell 45 is in two lists (template 4 wins). The canopy chain lists 64, 61,
72 and 45 twice. One canopy test joins two compares with a bitwise `|` instead of `||`
(`== 101 | == 137`), which works because `==` gives 0 or 1.

## 5. A new maze

The **🌲 Forest** tab generates mazes at four difficulties (Easy, Medium, Hard, Insane) with a
new footprint and the four exits moved along their sides. Every cell gets 1 to 3 open sides, so
it is always one of the 14 templates.

- **Exits.** Each exit keeps its side and moves along it: the entrance anywhere in part 1's first
  row (columns 1–8), the Doubles exit in column 8 of any of part 1's rows, the bridge in column 0
  of any of part 2's rows, Timberdrake's in part 2's first row (columns 1–8). Its number (`temp[1]`
  one step beyond the cell) is never a cell: east exits leave column 9 of their row free (as
  118 → 119), west exits use the row above's column 9 (as 170 → 169). Columns 0 and 9 are kept off
  the north exits: −1 is the constant of a switched-off extra.
- **Footprint.** Per part, the exit cells are joined by a wandering path, then the part grows at
  random edges to a share of its vanilla cells: Easy 55–75 %, Medium 85–100 % (part 2 90–110 %),
  Hard 100–115 % (part 2 130–160 %), Insane 115–125 % (part 2 190–230 %), never past 92 % of the
  room it has. Part 1 stays in rows 0–13. Part 2 starts at row 15 and grows downwards as far as it
  needs, to row 24 at most: cells stay below 250, because 255 is the other "no cell" constant.
  Row 14 stays empty, so `temp[1] < 140` still tells the parts apart. Nothing else in the game is
  keyed by cell number except the per-cell extras, which never fire for a cell the maze leaves out.
- **Walls.** Growing-tree carving from each part's entrance, with a cap of 3 open sides (counting
  the exit). Easy: random growth, total route length closest to 22 steps (half of vanilla's 45).
  Medium: closest to 45. Hard and Insane: depth-first, the longest routes found, part 2's counted
  double. Each candidate grows its own footprint and exits.
- **Loops** (off by default): off gives a perfect maze, one way between any two cells. On adds
  8 / 4 / 3 / 2 joins (Easy … Insane) between cells that have room for another side.
- Seeded (mulberry32): the same seed, difficulty and Loops setting give the same maze.
- A candidate scores a little for every sniff spot, sign or NPC cell that is in it with its
  vanilla template.
- `generate(…, { footprint: 'same' })` keeps vanilla's 140 cells and exits (only the walls change).

**The owl** is the game's own hint. Room 0x22's enter script spawns it once (`temp[13]`). Sub 6
then teleports it (`teleport_tile(temp[13], (x, y))`) to one of 11 spots when the cell is in that
spot's list. Otherwise it hides it (`animate(temp[13], $10, 4)` at `$99:BA57`). In vanilla the
lists hold exactly the 47 cells of the two routes, and each spot goes with a canopy choice: the
owl perches in the branches hanging over the screen. With **Owls** enabled (default **By difficulty**:
Easy 100%, Medium 75%, Hard 50%, Insane 25%; or explicit 100%, Junctions only, 75%, 50%, 25%, Off),
Play puts it on the matching route cells. A cell that keeps its vanilla canopy keeps its vanilla spot.
Otherwise the cell gets the spot vanilla uses most with its canopy (all 12 canopy choices have
one). Off, it is hidden everywhere.

**Play** builds an extended (4 MB) copy of the user's ROM (the Export button's ▾ writes the same ROM, or an IPS
patch of it, to `exports/` in the extension's global storage instead of playing it):

1. A new template chain goes in the extension at `$BC:C000` (`if temp[1] in {…}: temp[5] = k;
   end`, at most 16 cells per test). The vanilla chain's first 7 bytes become
   `call $BC:C000; goto $99:C193`. It reads `temp[1]`, not `arg[0]`: a `call` gets its own
   locals.
2. A new canopy chain follows it. A cell keeps its own canopy while its area keeps its width,
   otherwise it takes one used by its kind of area. Sub 10's first bytes become `call …; end`.
3. A new owl chain follows (`if temp[1] in {…}: teleport_tile(…); end`, then the hide and `end`).
   Sub 6's first owl test (`$99:B84B`) becomes `call …; goto $99:BA5E` (on to the enemies).
4. The exits: the room-change script's four tests (`arg[0] == -6 / 119 / 169 / 146`, each read
   with the `load_map` after it, which names the exit: 0x21, 0x1F west, 0x1F east, 0x20) and the
   enter script's five `temp[1] = …` arrivals (`$99:C2FF`, `$99:C318`, `$99:C333`, `$99:C350`,
   `$99:C36D`) get the new numbers, in place, at their size. The other rooms still write the old
   values to `$7E:24F7`. The enter script still compares against those and only starts from the
   new number, and its step in (`arg[0]`, unchanged) lands on the new exit cell.
5. Sniff spots, signs and NPCs on cells whose template changed are switched off: the compare's
   constant becomes −1 or 255, which no cell has. Otherwise the loot for cell 12 could be sniffed
   out of whatever area cell 12 now shows. Only `temp[1]` compares count: sub 6 also tests
   `arg[0] == 0` and `arg[0] == 3`, but that is the enemy roll. Until v0.505.0 the reader took
   them for cells 0 and 3. Once a maze changed cell 0 (only a new footprint has one), the
   "no enemies" test became `arg[0] == -1`, so with enemies off every cell spawned them, and the
   walk test died at a random cell.
6. Enemies & invincibility: by default the tab leaves enemies active and injects
   `attribute_bit(boy(), 0x14); attribute_bit(dog(), 0x14);` (`INVINCIBLE`, `+$10` bit `$0002`) into
   the template lookup so a Boy fresh from the intro survives without disabling enemy spawns.
   Direct `buildForestRom(..., { enemies: false })` still supports writing sub 6's `random() & 3` as `0`.
7. The intro's first script code (`$92:E0CA`) becomes `load_map(14, 33, 0x21); end`: the game
   starts in front of the way into the forest.

The result is read back with the same reader (`readForest`): the same cells, exits and owl cells.

A maze the game generates itself on every visit (no maze in the ROM, optional shifting): §6.

## 6. The forest the game generates

The tab's left sidebar lists the algorithms with credits and sub-variants: Vanilla (`Square USA, 1995`),
**Growing Tree** (`Jamis Buck`: Pre-baked custom shape §5, Pre-baked vanilla shape, In-Game way-first),
**Binary Tree** (`Classic`: In-Game fast), and **Wandering** (`Block Hunt-and-Kill`: In-Game blocks).
**Origin Shift** (`CaptainLuma, 2023`; *Shifting* below) is a timing setting for the three in-game
algorithms: Never, On enter (pre-stirred after generation), On room transition (every step), or
After time (periodic `forest_shifter` async thread). Room 0x22's enter
script generates one on every visit, in **Everscript**
(`src/games/evermore/dark-forest/evs/dark-forest.evs`), into a block of the temp area. The room
change looks every cell up in that block. Leaving loads another room, and the room load clears the
temp area, so the next visit gets a new forest. The design and the reasons behind it:
[../todo/dark-forest-dynamic.md](../todo/dark-forest-dynamic.md).

**The maze** is a tree: every cell points at one neighbour (2 bits), and all pointers lead to one cell,
the origin. Two cells are joined when one points at the other, so there is one way between any two
cells. No cell may get a fourth side (room 0x22 has no cross template), counting an exit cell's exit.
Sides → template is one 16-entry table. Re-rooting at the exit turns the pointers on the way round
without changing a passage. After it, following the pointers from any cell is the way out, and the owl
perches on the way from the entrance.

**Three ways to grow it**: Fast (the **Binary Tree** algorithm) and Twisty (the **Growing Tree**
algorithm; v0.511.0; `cfg.twisty`), and Wandering (v0.513.0, after this list). The owner's rule:
performance comes before a twistier way, so Fast is the cheap one and Twisty costs seconds.

**Fast** (`growFast` in `model/grow.ts`): one pass, one random number a cell. Every cell points south
or toward the corner opposite both exits' sides (part 1, exits north and east: the bottom-left corner,
south or west; part 2, exits west and north: the bottom-right, south or east), the bottom row and the
corner's column straight on; the corner is the origin. A cell gets sides only from its north
neighbour and the one on the side away from the corner, so never a fourth, exits included. The two
corridors lie along the sides without exits, and the way is a staircase from each exit until they
meet. Rows go top down with every pointer starting south (none points at a cell above), so the
arrival cell has its sides once its row is done (PHASE bit 1). Means over 1,000 seeds, part 1 / part 2:
way 12.4 / 6.8, 20.4 / 10.3, 25.9 / 14.3, 28.4 / 22.3 cells; turns 4.3 / 2.5, 6.4 / 3.1, 8.0 / 4.2,
8.5 / 6.2; junctions 5.6 / 2.8, 9.7 / 4.6, 12.4 / 6.7, 13.6 / 10.7 (Easy, Medium, Hard, Insane). About the
old binary tree with moves, without its border L in part 2. A variant that also turned on a roll
(rows bottom up, looking at the next cell's pointer) gained ~2 turns but made the first cell wait for
the whole pass (+45 frames of black screen), so it was dropped.

**Twisty, way first** (v0.510.0; `growTree` in `model/grow.ts`). The tree is rooted at the cell
you came into, which takes one side into the forest only:
1. **The first step** from that cell. Its sides are now final, so it can be shown (PHASE bit 1).
2. **The way**: a walk from there that backs up at dead ends (depth first) until the far exit joins.
   At each step, going straight on is left out on a roll below *straight* (more turns), and the
   directions nearer the far exit are kept on a roll below *toward* (a shorter, more direct way).
3. **Re-root at the far exit** (v0.512.0; PHASE bit 32 WAY): the pointers now lead from your cell
   along the way, so the next steps go from your end, and the owl's way is known.
4. **Side passages**: walking the way from your end, each cell gets one on a roll below *branch*: a
   junction where you must choose.
5. **The rest** is grown depth first from each cell of the way, your end first, its side passages
   first. A cell the walk backed out of had no free neighbour, so every cell still out is next to the
   way or a side passage. A last sweep grows from any cell with a free neighbour (cells settled early,
   below, can leave some). If a cell ends up with every neighbour at three sides, the growth starts
   over after step 1. Over all 65,535 seeds, every difficulty, both parts and both arrivals, that
   happened at most twice in a row (Easy part 2, 4 × 3: 0.3-0.5 % of seeds), 0-2 seeds on the others.

**Shown as soon as settled** (v0.512.0). A cell's sides are final once no cell can join it any more:
it is in the tree and every neighbour is too, or it is full (three sides; the cell you came into: two).
A room change shows such a cell at once instead of waiting for the whole maze. If its cell is not
settled yet, it asks the generator (the block's RNG word = cell + 1; the game draws from its own
generator, so the word is free) and sets PHASE bit 64 HURRY. At its next safe point (between two
steps) the generator `serve`s it: side passages into its free neighbours until it is full or has none.
While the tree is re-rooted (bit 128 ROOTING) no cell is shown (pointers half turned). Before the way is
grown the owl shows only at the two ends. With Loops on, room changes wait for the finished maze (the
loops come last). Since v0.512.0 the game draws every choice from its own generator (`$80:859B`
through the VM's `randrange`: one operand, against four statements for the script's xorshift); the
model keeps xorshift16 for previews, so a game's forest is one the model could make, and the walk
checks consistency instead of bytes.

The chances (out of 256) by difficulty: Easy straight 128, toward 128, branch 128; Medium 166, 77, 192;
Hard 192, 38, 256; Insane 218, 0, 256. Means over 1,000 seeds × both arrivals (the model), part 1 /
part 2, against the binary tree with Origin Shift moves this replaced:

| | way (cells) | turns on it | junctions on it | was: way, turns, junctions |
|---|---|---|---|---|
| Easy | 11.5 / 6.0 | 7.6 / 3.3 | 4.4 / 2.4 | 11 / 5, 5 / 1.4, 5.5 / 2.4 |
| Medium | 25.7 / 11.6 | 20.2 / 8.1 | 10.5 / 4.7 | 19 / 9, 9 / 3, 9.5 / 3.9 |
| Hard | 40.5 / 18.7 | 34.0 / 14.6 | 16.6 / 7.8 | 24 / 12, 12 / 4, 12 / 5.5 |
| Insane | 54.9 / 40.5 | 48.2 / 35.0 | 19.0 / 14.4 | 27 / 17, 13 / 6, 14 / 8.6 |

A side passage holds ~3-5 cells (the cost of a wrong turn). The old start leaned to the top-left
corner: part 2's bridge (west) and boss exit (north) were joined along the left column and top row,
with Origin Shift moves too few to break that up. Even fully stirred, Origin Shift only reaches a
uniformly random tree (way ~1.5-1.8× the distance between the exits, measured), so it stays the
shifting step only.

**Wandering** (v0.513.0; `model/wander.ts`; the design: [../todo/dark-forest-fun-mazes.md](../todo/dark-forest-fun-mazes.md) §3.1).
Fast and Twisty give a way that is an L or a diagonal. Wandering decides the big shape first:
1. **Blocks.** The part is cut into blocks of 2-3 cells a side (`ceil(n / 3)` along each side: Hard part 1,
   9 × 12, is 3 × 4 blocks; at most 15).
2. **A coarse route over the blocks, made by the tab.** A randomized depth-first search finds paths from a
   block on the entrance's side to one on the exit's side, as long as the difficulty asks (a share of the
   blocks: Easy 50-100 %, Medium 70-100 %, Hard 90-100 %, Insane all). For each path, every block gets a
   corner K on the side toward the next block, away from the side it is entered by. A block off the route
   hangs on a neighbour by one door: a dead-end region. Up to 16 routes a part go into the header
   (`wroute_load`: 5 bits a block, corner | door; `wroute_ends`: the entrance cells and the exit, the last
   block's corner). The game picks one by a random number: no search at run time, no temp bytes.
3. **The game grows it.** K points through its door into the next block (the last block's K is the
   origin, on the exit). The corners are set first, then your block (PHASE bit 1), then the rest nearest
   first (`growOrder`, v0.515.0: by rows + columns of blocks from yours), paced (`spend`). Each block is a
   **random tree rooted at K** (`growBlock`, v0.514.0): hunt and kill. A walk
   from K steps into a random neighbour not in the tree yet and points it back, until it has none, or
   sooner on a roll below `WBRANCH` (`BLOCK_BRANCH`: Easy 48, Medium 112, Hard 176, Insane 224 of 256;
   until v0.515.0 32 / 64 / 96 / 112). Then it hunts: random cells of the block until one not in the tree
   has a neighbour in it with room; that one joins there and the walk goes on from it. On a roll below
   `WJOIN` (`BLOCK_JOIN`: 64 / 128 / 192 / 256, v0.515.0) the hunt joins a *corridor* cell when it can
   (one cell points at it already, so it becomes a junction, a T) rather than the first neighbour from a
   random direction, which is often a dead end's tip and only lengthens a corridor. At most 64 hunts a
   block, then the staircase below (2 of 20,100 blocks in the model).
4. **A cell is shown once it is final**, not once the maze is done (v0.515.0; no loops): its block and
   the blocks of its 4 neighbours are grown (`readyCell`; the game keeps a bit per grown block in
   MAZE.RNG). A pointer inside a grown block is final and the doors were set first; a cell of a block not
   grown yet holds the placeholder pointer, which may point at the cell, hence the neighbours' blocks.
   With the nearest blocks grown first, a player never catches up with the generator (walked at 20
   frames a cell: every room change 26-27 frames, Hard with shifting 44).
   Until v0.514.0 every block was that staircase: a cell on K's row or column points along it, any
   other one of K's two directions at random. The owner found it boring: each block's row and column
   lined up with the next block's into long straight corridors, and the cells left over became rows of
   identical one-cell dead ends.

Why no cell gets a fourth side. The tree counts: the cells that take a side from outside the block
(`outsideSides`: the entrance, and a neighbour's door when it leads into the block; a door goes from a
block's corner across the side it lies on, so it lands at an end of the shared border and only the 4
neighbours can have one) keep 2 sides inside it, any other 3; K has no pointer in the block, its 2
neighbours both may join it, plus its door out or the exit. The staircase needs no count: a cell takes
sides only from its neighbours on the far side of K's two directions, so pointer + 2, and a cell on the
block's two sides away from K has one of those outside the block (pointer + 1): there, and only there, a
door, the entrance or a hanging block's door may land, one each. `routeOf` still places every door that
way, so either growth fits; the unit test checks every cell over all levels, both parts and arrivals.

**Shifting inside the blocks** (with Origin Shift on). A move is refused unless the passage it removes (new origin to its old
target) ends in the old origin's block. The move then stays in one block or slides a door along the same
border, so the blocks touch as before (each block stays connected inside: the count of passages between
blocks is the same, so the count of pieces inside them is too), and the coarse route keeps its shape while
the inside of each block is stirred. The moves start from a random cell (re-rooted there; back on the exit
after them), so over time every block shifts, not only the exit's.

**More crossings** (v0.515.0, the owner: "more crossings, more with higher difficulty"). No template is a
cross, so a crossing is a T: a cell with 3 sides. The model, 400 seeds (way, reach, stretch as below):

| part 1 | way | reach | stretch | junctions on the way | junction cells (v0.514.0) | dead ends: count, mean length, one cell |
|---|---|---|---|---|---|---|
| Easy | 13.7 | 79 % | 2.47 | 4.0 | 16 % (16 %) | 4.8, 3.0, 33 % |
| Medium | 36.2 | 89 % | 3.18 | 11.4 | 20 % (17 %) | 14.1, 2.0, 54 % |
| Hard | 57.5 | 95 % | 4.50 | 23.1 | 24 % (18 %) | 26.2, 1.8, 53 % |
| Insane | 69.1 | 97 % | 4.68 | 32.9 | 29 % (18 %) | 36.1, 1.5, 64 % |

Part 2: Hard 24 %, Insane 28 % junction cells (were 18 %, 19 %). The price: in blocks of 3 × 3 more
junctions means shorter side passages (Insane: two thirds of the dead ends are one cell) and a slightly
shorter way (Hard stretch 4.73 → 4.50). The join preference alone barely counts (+1 point): the lever
is branching; always branching with the preference gives 32 %, with 66-72 % one-cell dead ends.

Measured in v0.514.0 (the model, means over 400 seeds, part 1; reach: cells within one step, 8 ways, of the way;
stretch: way length over the exits' distance; run: mean straight stretch on the way):

| | way | reach | stretch | run | junctions on the way | staircase blocks (v0.513.0): way, reach, stretch, run | was (Fast / Twisty): reach, stretch, run |
|---|---|---|---|---|---|---|---|
| Easy | 13.9 | 79 % | 2.34 | 1.8 | 3.9 | 10.5, 72 %, 1.72, 2.2 | 83 % / 71 %, 1.98 / 1.67, 2.3 / 1.3 |
| Medium | 37.3 | 89 % | 3.19 | 1.7 | 10.2 | 29.5, 87 %, 2.57, 2.2 | 64 % / 61 %, 2.05 / 2.27, 2.9 / 1.2 |
| Hard | 61.3 | 95 % | 4.73 | 1.8 | 17.4 | 50.4, 92 %, 3.91, 2.0 | 55 % / 61 %, 2.15 / 3.01, 3.1 / 1.1 |
| Insane | 76.0 | 98 % | 5.09 | 1.7 | 22.6 | 65.0, 95 %, 4.30, 1.9 | 51 % / 70 %, 2.09 / 3.85, 3.3 / 1.1 |

Part 2: Hard 22.9 cells, reach 92 %, stretch 2.7; Insane 55.6, 98 %, 4.0. Medium part 1's dead ends: 12
of which 6 one cell long (staircase: 21, 12). Easy is small (2 × 2 blocks, part 2 2 × 1): little room for
a coarse route. Bigger forests would not fix the staircase's look (the width is capped at 9 columns and
part 1 already has 12 blocks on Medium); the block's inside did. In the game (`walk.mts --dynamic`,
v0.514.0): Hard with Origin Shift and Insane without, both parts, walked to their exits; first cell
146-155 frames after the room load (staircases: 127-133), the game at 100 % while you stand in a cell,
room changes 27 frames (no shifting) and 38-44 (shifting) on average. The Everscript compiles in ~6.7 s.

**Shifting** is Origin Shift: a move points the origin at a random neighbour, which becomes the new
origin. The result is again a tree, so the exit stays reachable after any number of moves. A move is
refused when it would give a cell a fourth side, double a loop, or change a frozen cell. Each move
wears the grown shape down a little.

**The block** (`$7E:2843`-`$2890`, temp bytes 15-92; layout in
`localizations/knowledge/wram/DARK_FOREST_MAZE_BLOCK.md`, source of truth `model/shifting.ts` `BLOCK`).
Room 0x22's own scripts use temp bytes 0-14. A census of every script reachable from the room's enter
script and triggers (calls followed) found the flag byte 0 and the words at 1, 3, 5, 7, 9, 11 and 13,
and no indirect writes. Everscript's `CUSTOM_MEMORY` starts at `$7E:2891`. The generator's own
variables are its threads' locals (`arg[]`), not temp.

**Hooks** (each an `@inject`: a 4-byte `call` over vanilla code; sites found from the room's scripts by
`model/dynamic-rom.ts` `forestSites`):

| Site (US) | Replaced | Now |
|---|---|---|
| `$99:C37C` | `temp[13] = last_entity()`, where the arrivals join | `forest_enter`: that instruction again; if STATE is 0, place the exits and start `forest_generate` as its own thread (`@async`); turn the arrival (−6, 119, 169, 146) into the part's own exit number |
| `$99:AA6B` `$99:AA84` `$99:AA9D` `$99:AAB6` | each step script's `call $99:BC6D` | `forest_step`: an exit number back to vanilla's, then the room change |
| `$99:BCD3` | the template chain | `forest_lookup` (+ `end`): wait for the maze, shift (when on), `temp[5]` and EXTRA, then `call $99:C193` (the subs) |
| `$99:AABB` | sub 10, the canopy chain | `forest_canopy`: a canopy by area width, `cell × 7 + seed` round vanilla's choices |
| `$99:B84B` | sub 6's owl chain | `forest_owl`: the owl on the way out, at the spot that goes with the canopy, else hidden; then `call $99:BA5E` (the enemies) |

**Asynchronous generation** (the owner's tip). The enter script only places the exits (they decide the
arrival cell) and starts the generator. The generator gets the arrival cell its sides first (PHASE bit
1: the first cell can be shown; Fast: its row done, Twisty: the first step), grows the rest (Fast: a row
a frame, Twisty: paced, see Cost), adds the loops (never on the arrival cell) and re-roots at the exit.
That sets bit 2. The first room change waits for bit 1 (with PHASE.HURRY set since v0.515.0: the screen
is black, the generator need not pause), every later one for bit 2 or (Twisty) for its cell to settle or
(Wandering) for its cell to be ready (its block and its neighbours' grown).
The generator ends itself when STATE is 0, i.e. when a room load cleared the block. Shifting starts
with the second room change, because the first one runs while the generator still draws random
numbers.

While it grows (PHASE bit 16), LOOPS and HOSTS are a bitmap of the cells already in the tree (bit = cell
number, 18 bytes from LOOPS), so `sides` reads no loops and the room change places no extras then (the
arrival cell is an exit cell and hosts none anyway). No extra is placed before bit 2 at all (as the
model's `lookup`; until v0.515.0 the script could place one on a cell shown early, Twisty settled,
writing into that bitmap). Cells not yet in the tree point away from the
arrival cell's exit side, so none seems to point at it while it is shown. At the end LOOPS is cleared,
HOSTS set back to `$FF`, and bit 16 cleared.

**Per-cell extras.** Sniff spots, the vendor and the Oglin are tests `temp[1] == cell` in sub 5, sub 6 and
the B triggers. Their `temp[1]` read now reads EXTRA (a byte patch, the same size). An extra lands
when you first enter a cell of its template that hosts nothing (never the two exit cells), on a roll of
1 in 2. It shows there while the cell has that template. Sub 5 places these objects per template, so a
same-template cell puts them in the right spot. The signs stay off: their texts were written for the
vanilla layout.

**Sizes** (cells): Easy 5 × 6 / 4 × 3; Medium 7 × 10 / 6 × 4; Hard 9 × 12 / 8 × 5; Insane 9 × 14 /
9 × 10. Loops (4 / 2 / 2 / 1) only with Loops on. Shifting: a quarter of the part's cells in moves per
room change, at most 8. The far exits sit apart (the Doubles exit and the bridge in the lower half,
Timberdrake's exit in the right half).

**Cost** (`walk.mts --dynamic` prints these; "the game ran" = field ticks `$7E:0B19` per emulated frame;
`WALK_WINDOWS=1` prints the ticks per 30 frames). The script VM is slow, and a script thread runs until it
yields, so the generator **paces itself** (v0.511.1): its work goes through `spend(n)` (units of about one
neighbour checked), which pauses a frame at FCFG.BUDGET (`VM_BUDGET` = 3 in `dynamic-rom.ts`). Shared
helpers (`sides`, `is_loop`) spend only when called with `paced` (the generator). Budget measured on Twisty
Hard: 1 → done in 1556 frames, game 100 %; 3 → 1134, slowest second 95 %; 4 → 999, 95 %; 5 and more → the
slowest second fell to 50 % (slices add up past a frame). Before pacing: 354 frames at 36 %.

| | first cell after the room load | done after that | slowest second after the fade | room change (cell shown) |
|---|---|---|---|---|
| baked, vanilla maze (`walk.mts`) | 122 frames | — | — | — |
| Fast, Medium / Hard / Insane | 127 | 27 / 40 / 46 | 100 % | 18-24 frames |
| Fast, part 2 Medium / Insane | 133 / 140 | 5 / 73 | 100 % | 19-20 |
| Fast, Easy, Loops + Shifting | 126 | 260 (the loops) | 98 % | 37 |
| Shifting, Hard (8 moves) | 127 | 40 | 100 % | 36 (27 moves: 61) |
| Twisty, Hard / Insane | 133 | 1134 / 1141 (~19 s) | 95 % / 98 % | 26-27 |
| Twisty, Medium part 2, Loops | 133 | 304 | 98 % | 21 |
| Wandering v0.514.0, Medium / Hard | 147 / 155 | ~90 / ~240 | 50-57 % (Hard ~7 s) | 27 |
| Wandering, Medium / Hard (+ shifting) / Insane | 137-156 | ~120 / ~450 / over 660 | 97-100 % | 27 / 44 / 27, never waits |

The first second after the first cell is the fade-in (the game does not tick then). A room change
before the maze is done waits, on a black screen, for the rest: with Twisty that can be ~19 s.
Shifting is capped at 8 moves a room change (`SHIFT_MOVES`, ~1.5 frames each).
Wandering (v0.515.0): the block's walk divided by 10 for every neighbour it checked, about 2 frames of VM
work a step, so the game ran at ~55 % for seconds after you walked in. Now a cell is a bit (row * 3 +
column in its block) and its neighbours are the bit shifted by 3 or 1, tested against the block's masks
(no division; walk and hunt unrolled). A step is two slices, a hunt that finds a cell three, the block's
setup two: slices of about a frame ran the game at 100 % in a quiet cell and ~80 % in a busy one (the
enemies' frame plus a slice no longer fit). Growing takes longer (Insane ~10 s), which the per-block
readiness hides (frames after the first cell, `WALK_WINDOWS=1`).
What made Twisty affordable at all: the bitmap indexed by cell number (no
division), a cell's sides counted only when it has a free neighbour and was not just joined, and the
four neighbours checked unrolled (Hard: 624 → 354 frames). Placing the extras when the part was made
(every candidate cell's sides) took ~400 frames, which is why they are placed on entry. A native
variant (`model/forest.asm`, custom opcode way A) is kept but not built; it still makes the old binary
tree with moves.

**The VM quirk this hit:** a shift by a count of 0 gives 0 ([vm.md](vm.md)), so the generator shifts by
`s + 2` and back by 2.

**Building.** The tab writes a header per ROM (enum MAZE from `BLOCK`, enum FCFG: sizes, TWISTY, the shape
chances (STRAIGHT, TOWARD, BRANCH) and vanilla's exit numbers, enum FSITE: the hook sites, and macros with the canopy and owl instructions read from the
ROM as `eval` bytes), puts `dark-forest.evs` after it, and runs the Everscript compiler of the
configured repository (`everscript.repoPath`, else a sibling `everscript` checkout). It then applies the
IPS to a 4 MB copy that already has the EXTRA reads, enemies off (if asked) and the intro going to
room 0x21.

## Evidence

- Cell lists, subs, exits: decoded from room 0x22's triggers by `readForest`
  (`dark-forest/model/rom.ts`). The step triggers' shared `call` leads to `$99:BC6D`.
- Templates: the side inference above (no conflicts), and the 14 renders.
- In the game: `tools/dark-forest/walk.mts` boots a Play ROM in the debugger core, walks from
  room 0x21 into the forest, then follows the maze's route by walking through each opening with
  the joypad. After every move it checks `temp[1]` and `temp[5]`. A medium maze (seed 1234):
  all 39 moves of route 1 matched; leaving north returns to room 0x21. With enemies on, the
  Boy died at the 13th cell (HP 0), which is why Play turns them off by default.
- Random footprint (v0.505.0): medium seeds 7, 42, 99 and 1234, all of route 1 matched. Seed
  1234's route goes through six cells vanilla does not have (10, 11, 58, 89, 99, 109). It was walked
  with 0, 1, 17 and 33 extra frames before the forest, and every run matched (33 moves).
- Since v0.505.0 the walk holds the Boy and the Dog invincible, as the emulator menu's cheat
  does (attribute bit `+$10` `$02`, every frame). The walk test therefore builds with enemies on:
  seed 1234, 33 moves matched.
- Exits moved, both routes, Loops off, enemies on with the Boy invincible (v0.507.0): Insane
  seed 77 (188 cells, 68 + 37 moves), Hard seed 3 (68 + 28), Medium seed 1234 (31 + 12). Every
  move matched. Leaving through the moved Doubles exit loaded room 0x1F (cells 38, 8, 108), and
  leaving through the moved Timberdrake exit loaded room 0x20 (cells 155, 154, 156). Route 2 is
  reached with `walk.mts --part2`: it holds `$7E:24F7` at the bridge's value (`0xA9`) while
  walking in from room 0x21. It started at the moved bridge cells 170 and 190, and Insane's
  part 2 runs to row 21.
- The owl in the game: `walk.mts --shot` saves the screen 90 frames after each arrival. It shows
  the owl in the canopy in 2 of a Medium maze's first 6 route cells, and in 1 of vanilla's
  (vanilla's cell 2 and ours use the same canopy and spot). The owl is in the branches somewhere
  over the area and comes into view as the camera moves, in vanilla too.
- Not yet checked in the game: route 2 with its real arrival (after the Doubles fight) (it starts behind the Doubles fight), and the sniff loot
  on a kept cell.
- The forest the game generates (v0.509.0), `walk.mts --dynamic`: at every cell the walk reads the
  block from WRAM and compares it with `model/shifting.ts` (generated from the block's seed, one lookup
  per room change), byte for byte, then follows the way out the block gives. It passed for Medium seed
  1234 (21 moves, out to room 0x1F), Easy with loops and shifting seed 99 (out to 0x1F), and Medium
  part 2 from the bridge (out to room 0x20). Clearing the temp area while the generator ran ended
  its thread.
- The way-first growth (v0.510.0), the same walk: Medium seed 1234 (25 moves), Easy with loops and
  shifting seed 99, Medium part 2, Hard seed 777 (58 moves) and Insane part 2 with loops seed 4321
  (13 moves: a short seed, 16 cells in the tree, the loop cuts 2) all matched the model byte for byte
  and left through the right exit (rooms 0x1F / 0x20).
- Fast and the Twisty box (v0.511.0), the same walk: Fast Medium, Easy with loops and shifting, Medium
  part 2, Hard, Hard shifting, Insane, Insane part 2 with loops, and Twisty Hard all matched byte for
  byte and left through the right exit. Timings in Cost above.
- Pacing (v0.511.1), the same walk: Fast Medium, Easy loops + shifting, Medium part 2, Hard, Hard
  shifting, Insane, Insane part 2 with loops; Twisty Hard, Insane, Medium part 2 with loops: all matched
  byte for byte; the game at 95-100 % in every second after the fade.
- Settled cells shown early, the game's RNG (v0.512.0), `walk.mts --dynamic` (now a consistency check;
  `WALK_DELAY` gives another forest, `WALK_STAND` frames per cell): Fast Medium, Hard, Easy loops +
  shifting, Twisty Medium part 2 with loops passed. Twisty Hard and Insane with an impatient player
  (20 frames a cell) over 4-6 forests each: the first room change 26-35 frames (was up to 196), every
  room change at most 35 frames, the game at full speed. **Open:** one Insane Twisty forest
  (`WALK_DELAY=7 WALK_STAND=20`) showed cell 86 with four sides (template 0), the block agreeing: some
  path (likely `serve` settling a cell early, or the final sweep) breaks the three-side cap. Recorded in
  [../todo/dark-forest-dynamic.md](../todo/dark-forest-dynamic.md). Likely fixed in v0.515.0: the room
  change placed extras on settled cells, writing into the growing tree's bitmap (impatient Twisty Hard:
  8 of 8 walks pass, the old script fails 2 of 4).
- Compile time (v0.512.1): Twisty 167 s → 16 s (Fast 6 s), the same steps (`serve` flat, `grow` serves
  through its own `free_dirs`). Every walk of the emulator tier passed; impatient Twisty Hard fails two of
  four walks in v0.512.0 and v0.512.1 alike (the open item above, now seen on Hard too).
- Wandering's block trees (v0.514.0), `walk.mts --dynamic`: Hard with Origin Shift seed 1234 (63 moves,
  out to room 0x1F; part 2 19 moves, out to 0x20) and Insane without seed 777 (81 moves, out to 0x1F;
  part 2 53 moves, out to 0x20): every cell's template matched the block in WRAM, no cell with four sides.
