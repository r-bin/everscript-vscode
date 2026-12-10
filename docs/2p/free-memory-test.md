# Is there really room? The memory test

Test of 2026-12-10 for the claim "the mode takes 1–2 KB, and about 20 KB look unused". US ROM.

**Answer: yes, SA-1 is not needed for memory.** `$7E:ADFE`–`$7E:FFFD` (20,992 bytes) is free in everything tested. The
1–2 KB is still an estimate, because the mode is not built; even a generous ceiling of 4 KB uses a fifth of the range.

## The free range

**Method:** fill the range with a non-zero pattern while the game runs. If the game writes there, the pattern breaks. If
it reads there, the rest of the memory ends up different from a run without the pattern.

| Test | Covers | Result |
|---|---|---|
| Replay 01 (no input: logo, intro, demo loop) in MesenCE, watching every read and write | 8,591 frames, 9 rooms | No read. No write except the boot code. All 15 memory hashes equal with and without the pattern |
| Start of the complete-run movie in MesenCE, same watch | first 23,400 frames, 8 rooms | No read, no write, pattern intact. No run without the pattern to compare |
| The 7-hour playthrough recording: every save state in it | 394 states, 108 rooms | The range is all zeros in each one |
| The same recording, played with the pattern from 40 points spread over it (our snes9x core) | 22,594 frames, 39 rooms | Pattern intact; all memory hashes equal to the run without it |
| Coverage log of all recorded play (updated to 2026-11-08) | every byte of the range | Never touched |
| Recorded code: instructions with a full `$7E` address | 49,848 instructions | None points into the range |

In the 40-point test, 377 of 379 recorded checksums matched. The other two fail in the same way without the pattern, so
they come from resuming at a save state, not from the test.

The watch itself was checked: it caught the 20,992 writes with which the boot code clears the range. On our core, changing
one byte on purpose was reported.

### What this does not prove

- The 7-hour recording was not played through with the pattern, and the MesenCE complete run was stopped early. Both
  were too slow on the shared machine.
- Rooms, bosses and spells that nobody recorded are not covered. Other releases (PAL, prototype) are not either.

## Rules for using it

The short version; addressing, scripts and a suggested split are in [unused-wram.md](../unused-wram.md).

1. **The boot code clears the range**, at power-on and each time the demo loops back to the logo (`$80:8020`). Set the
   mode's data up after that, and expect zeros there.
2. **Stay below `$7E:FFFE`.** The game reads that word all the time (`$8F:A162`: the word before the first cell of
   `$7F:0000`). It must stay 0.
3. **Use full 24-bit addresses** or set the data bank to `$7E`. The range is not mirrored into the first 8 KB.
4. **Other hacks may want it too**; the door randomizer's plan already names it. Reserve a fixed part through Open Evermore.

## The need

Per extra player, from the sizes of the game's own data:

| What | Bytes |
|---|---|
| Stats record | 74 |
| Equipment, purses, weapon skill (`$7E:0ABA`–`$7E:0B1E`) | 101 |
| Ingredients, items, armour, ammo (`$7E:22FF`–`$7E:235A`) | 92 |
| Known formulas | 5 |
| Formula experience, levels, cast counts | 210 |
| Pad and ring state (estimate) | 32 |
| **Total** | **514** |

| Case | Memory |
|---|---|
| 2 players | 0.5 KB |
| 4 players, three stored sets | 1.5 KB |
| 4 players, all four sets stored (simpler to swap) | 2.0 KB |
| Ceiling: a whole save slot (817 bytes) plus pad and ring for each of four, and two own character records | 3.7 KB |

## Repeating it

Fill the range once the boot code has cleared it, fill it again after every later clear, and compare memory outside the
range. Two traps:

- The recordings' checksums include the range. Count it as zeros when comparing.
- In our snes9x core, write the pattern directly into the core's memory. `writeMemory` shifts the game's timing even when
  it writes the value that is already there, which looks like the game reading the range.
