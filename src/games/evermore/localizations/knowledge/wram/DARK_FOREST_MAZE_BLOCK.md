---
addr: 7E2843
end: 7E2890
size: 78
kind: region
name: DARK_FOREST_MAZE_BLOCK
title: The maze of a Dark Forest the game generates (Forest tab's in-game builds only)
lifetime: room
confidence: confirmed
tags: [dark-forest, room, scratch, script-vm, custom]
evidence: ["evs: src/games/evermore/dark-forest/evs/dark-forest.evs writes it (enum MAZE, generated from model/shifting.ts BLOCK)", "emulator: tools/dark-forest/walk.mts --dynamic read it at every cell of Medium, Easy (loops, shifting) and part-2 builds and found it equal to the model byte for byte (v0.509.0); again with the way-first growth for Medium, Easy, Hard and Insane part 2 (v0.510.0)", "census: room 0x22's own scripts use temp bytes 0-14 only; Everscript's CUSTOM_MEMORY starts at $7E:2891"]
see: [knowledge/wram/TEMP_COMPILER_ARENA.md]
---
[CUSTOM] Only in ROMs the Forest tab builds with "In the game" or "Shifting"; vanilla never writes here.
Room 0x22's enter script fills it when it is empty, and any room load clears it (it is temp bytes 15-92), so each visit gets a new forest.

| Offset | Size | Name | Meaning |
|---|---|---|---|
| 0 | 1 | STATE | 0 empty, 1 / 2 the part (first, second) |
| 1, 2 | 1+1 | W, H | size in cells |
| 3 | 2 | BASE | 0 or 150: `temp[1]` = BASE + row × 10 + column |
| 5 | 2 | ORIGIN | the cell every pointer leads to (kept on the exit) |
| 7, 9 | 2+2 | ENTRY, EXIT | the part's two exit cells |
| 11, 13 | 2+2 | RNG, SEED | since v0.512.0 the room change's request: cell + 1 it waits for the generator to settle, 0 none (the game's own generator draws, `$80:859B`); Wandering (v0.513.0): the coarse route the enter script picked, until the generator reads it and clears it; then (v0.515.0) a bit per block grown, which the room change reads to show a cell before the maze is done; the seed varies only the canopy (a random word at entry) |
| 15 | 2 | EXTRA | the vanilla cell whose sniff spot / vendor / Oglin this cell shows (`-2` none); room 0x22's `temp[1] == cell` tests read this word instead |
| 17 | 8 | LOOPS | 4 words: `(cell + 1) \| direction << 8`, 0 none |
| 25 | 17 | HOSTS | the cell each extra moved to, `$FF` none |
| 17 | 18 | (bitmap) | only while PHASE has bit 16: bit = cell number, set when the cell is in the growing tree; spans LOOPS and HOSTS bytes 0-9 |
| 42 | 35 | TREE | 2 bits a cell: the direction it points (0 N, 1 E, 2 S, 3 W) |
| 77 | 1 | PHASE | 1 the arrival cell has its sides (fast: its row grown; twisty: the first step), 2 done, 4 came in by the exit side, 8 first cell looked up, 16 growing (LOOPS/HOSTS are the bitmap), 32 the twisty way grown (tree rooted at the far exit), 64 a room change waits (the generator hurries), 128 re-rooting (no cell is shown) |
