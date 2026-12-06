# The Dark Forest maze (room 0x22)

How Gothica's Dark Forest is stored: a maze of 140 cells that is really **one room** whose
scripts keep drawing the same five pictures with different walls. Addresses are the US ROM.
Everything here was read from the room's scripts and checked in the running game (see
[Evidence](#evidence)).

Code: `src/games/evermore/dark-forest/` (the **🌲 Forest** tab: the maze drawn from the ROM, the
generator, Play). Rooms around it: 0x21 (the entrance with the save point), 0x1F (the Doubles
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
| `$99:C2CA` | **Enter.** Loot table (Nectar / 100 Talons / Feather), then the arrival cell from `CUTSCENE_TRIGGER_INDEX_F7` (`$7E:24F7`), which the previous room wrote: `-6` from room 0x21, `119` / `169` from the Doubles clearing's west / east side, `146` from Timberdrake's clearing. It spawns the owl, picks the Wings hook (`temp[1] < 140`: first part or second), then calls the step script that walks into the first real cell. |
| `$99:AA89` | Step **south**: `temp[3] = temp[1]; temp[1] += 10`, freeze, walk 2 tiles, call `$99:BC6D`. Trigger id `$048C` (5 rectangles). |
| `$99:AA70` | Step **west** (`-1`, id `$048F`); `$99:AAA2` step **east** (`+1`, id `$0492`); `$99:AA57` step **north** (`-10`, id `$0495`). |
| `$99:BC6D` | **Room change.** Fade out (`$99:AA3D`), clean up (`$99:B69B`: destroy the last cell's NPC and enemy, hide the owl). Then the exits: `temp[1]` = `-6` → room 0x21, `119` → 0x1F (west side), `169` → 0x1F (east side), `146` → 0x20. Otherwise the **template chain** (`$99:BCD3`–`$99:C192`): 14 blocks `if temp[1] in {…}: temp[5] = k`. It ends at `$99:C193`, which calls subs 4, 5, 6 and 7, starts the fade-in (`$99:AA23`) and walks the party in (`$99:B36E`). |
| `$99:AF97` | Sub 4, **camera**: the area's bounds (`MAP_X/Y_START/END`) for the template, then the canopy (sub 10). |
| `$99:AABB` | Sub 10, **canopy**: `FOREGROUND_OFFSET_X/Y` per cell, i.e. which branches hang over the screen. 12 choices: 6 for the wide areas 1–2, 6 for the narrow areas 3–5. Purely cosmetic. |
| `$99:B3BF` | Sub 5, **objects**: per template the states of objects 0–8 and 19 (the walls), and per special cell a sniff spot or sign object shown until its flag is set. |
| `$99:B7DF` | Sub 6, **people**: the vendor (cell 95), the Oglin (cell 155, story flags), the owl's perch per cell (lists of cells), then the enemies: `arg[0] = random() & 3`; 0 means none, else one or two from `$99:B6BF`. That picks hedgehog / green spider / drake, with other odds in the second part. |
| `$99:B0BB` | Sub 7, **landing**: the direction you came from (`temp[1] - temp[3]`: 10 from the north, 1 from the west, −1 from the east, else from the south) gives `temp[7]`. With the template's area that picks where the party is put and where the camera pans from. An impossible pair (arriving from a side the area has no opening on) shows a debug text when `DEBUG` is set. |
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

The **🌲 Forest** tab generates mazes with a new footprint and the same four exits. Every cell
gets 1 to 3 open sides, so it is always one of the 14 templates.

- **Footprint.** Per part, the cells may go anywhere in the rows that part spans in vanilla
  (part 1 rows 0–13, part 2 rows 15–18, all ten columns), except the numbers the exits lead to
  (`119`, `169`; `-6` and `146` are outside those rows anyway): the room-change script tests
  `temp[1]` against them before the chain, so a cell there would be an exit. Row 14 stays empty,
  so `temp[1] < 140` still tells the parts apart. The exit cells (4, 118, 170, 156) are joined by
  a wandering path, then the part grows at random edges to a size by difficulty: easy 55–75 %,
  medium 85–100 %, hard 100–115 % of the part's vanilla cells. Nothing else in the game is keyed by
  cell number except the per-cell extras, which simply never fire for a cell the maze leaves out.
- Growing-tree carving from each part's entrance, with a cap of 3 open sides (counting the exit).
  Easy: random growth, 8 loops added, the shortest routes of 40 candidates. Medium: route length
  closest to vanilla's 45, 3 loops. Hard: depth-first growth, no loops, the longest routes of 60.
  Each candidate grows its own footprint.
- Seeded (mulberry32): the same seed and difficulty give the same maze.
- A candidate scores a little for every sniff spot, sign or NPC cell that is in it with its
  vanilla template.
- `generate(…, { footprint: 'same' })` keeps vanilla's 140 cells (only the walls change).

**Play** builds an extended (4 MB) copy of the user's ROM:

1. A new template chain goes in the extension at `$BC:C000` (`if temp[1] in {…}: temp[5] = k;
   end`, at most 16 cells per test). The vanilla chain's first 7 bytes become
   `call $BC:C000; goto $99:C193`. It reads `temp[1]`, not `arg[0]`: a `call` gets its own
   locals.
2. A new canopy chain follows it. A cell keeps its own canopy while its area keeps its width,
   otherwise it takes one used by its kind of area. Sub 10's first bytes become `call …; end`.
3. Sniff spots, signs, NPCs and the owl on cells whose template changed are switched off: the
   compare's constant becomes −1 or 255, which no cell has. Otherwise the loot for cell 12 could
   be sniffed out of whatever area cell 12 now shows. Only `temp[1]` compares count: sub 6 also
   tests `arg[0] == 0` and `arg[0] == 3`, but that is the enemy roll. Until v0.505.0 the reader
   took them for cells 0 and 3. Once a maze changed cell 0 (only a new footprint has one), the
   "no enemies" test became `arg[0] == -1`, so with enemies off every cell spawned them, and the
   walk test died at a random cell.
4. Enemies off (the default): sub 6's `random() & 3` becomes `0`, so no cell spawns any. A Boy
   fresh from the intro dies to the forest's drakes in a few cells.
5. The intro's first script code (`$92:E0CA`) becomes `load_map(14, 33, 0x21); end`: the game
   starts in front of the way into the forest.

The result is read back with the same reader (`readForest`) and must give the same maze.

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
- Not yet checked in the game: route 2 (it starts behind the Doubles fight), and the sniff loot
  on a kept cell.
