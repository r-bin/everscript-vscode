# Memory, and whether SA-1 is needed

**No SA-1 needed.** The mode needs an estimated 1–2 KB; 20.5 KB are free in every test so far
([free-memory-test.md](free-memory-test.md)).

## Need

| What | Per extra player | 4 players |
|---|---|---|
| Pad state, owner, options | ~16 B | 64 B |
| Ring state | ~16 B | 64 B |
| Stats record | 74 B | 150–300 B |
| Bag | ~100–250 B | up to 750 B |
| Alchemy | ~215 B | ~650 B |
| **Total** | **~0.5 KB** | **1–2 KB** |

Players 3 and 4 also need a character on the map. Those come from the enemy pool (57 places, boy and dog included), so
busy rooms can hold two enemies fewer.

## Supply

| Place | Size | Confidence |
|---|---|---|
| `$7E:ADFE`–`$7E:FFFD` | 20.5 KB | High: passed the [guard-pattern test](free-memory-test.md). Cleared at boot; keep `$7E:FFFE` at 0 |
| Save memory behind the four slots | ~4.9 KB | High for vanilla; other patches use it too. Slower, and it survives power-off |
| `$7E:00E6`–`$7E:00FF` | 26 B | Vanilla never reads it. FuSoYa's patch lives here, so avoid it |

Nothing else in the first 8 KB is free. Just above it, `$7E:2559`–`$7E:2833` (731 B) is. All free ranges and how to reach
them: [unused-wram.md](../unused-wram.md). `$7E:28D0`–`$7E:28FF`, suggested by the old analysis, is in use.

## What SA-1 would change

| | Effect on this mode |
|---|---|
| More RAM | 2 KB fast internal memory and bigger save memory. Not needed |
| More speed | Vanilla's early game misses 0.1–3 % of frames. Four players in a full room could be worse; not measured |
| Cost | The SA-1 chip can't read the console's own RAM, where all characters live, so data must be copied over. The result no longer combines with ordinary patches, and needs a different cartridge |

Decide again if four players slow a full room down **and** the profile shows work that can move, or if players want far more save
data. The SA-1 work so far: [`docs/sa1/`](../sa1/uses.md).

## Other limits, before RAM runs out

- **Palettes:** 8 for all sprites; boy and dog hold two. Two boys can share one, but then look alike. An own colour costs
  nothing in the Dog's place, otherwise the enemies one palette. Measure how many rooms use all five first.
- **Sprites per line:** four players next to each other plus enemies will flicker.
- **Pads:** more than two need a multitap. MesenCE supports it, our snes9x core does not.
- **ROM space:** 2.5 KB was enough for FuSoYa. Any 4 MB ROM has plenty. Place the code through Open Evermore, not at a
  fixed bank, so it combines with the other hacks.
