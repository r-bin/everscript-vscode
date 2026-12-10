# Progress

**Status 2026-12-10: research done, nothing built.**

## Proven

| Finding | How |
|---|---|
| FuSoYa's 1.02 overwrites a running script when a 17th starts, then the CPU stops | MesenCE, patched against vanilla, 4–5 script counts each |
| Casual Run 2.5 carries the same code | Read in its patched ROM |
| Vanilla stays at 6 scripts or fewer in the recordings checked | Counted per frame until each recording lost sync |
| Random two-pad input does not stop the game in Brian's room or the swamp boss fight | 180,000 frames, our snes9x core with breakpoints |
| The second camera target does not frame both characters | Measured at six distances |
| Our snes9x core runs past `STP` | Same test on both emulators |
| `$7E:ADFE`–`$7E:FFFD` (20.5 KB) is free in all tested play | [Guard pattern](free-memory-test.md): replay 01 in MesenCE, 40 points of a 7-hour playthrough |

## Read from the code or scripts, not tested in play

Ring requests queue by themselves; effects overlap; looting is decided by scripts; the sizes in
[two-boys.md](two-boys.md) and [ram-and-sa1.md](ram-and-sa1.md).

## Open

- [ ] Cause of the reported freeze at the swamp boss
- [ ] Guard pattern through a whole playthrough in one go ([free-memory-test.md](free-memory-test.md); started, too slow that day)
- [ ] Which scripts check whether a formula is already known?
- [ ] How many rooms use all five enemy palettes, and what owns palette 3?
- [ ] Frame time of a full room with 3–4 players
- [ ] Highest number of scripts over a whole playthrough (no long recording stayed in sync)

## Next steps

1. [ ] **Script allocator with a limit.** With 20 running, refuse or queue. Test: the overflow table in
   [why-soe102-crashes.md](why-soe102-crashes.md) with N = 16, 19, 20 in MesenCE. Useful for every hack, not only this one.
2. [ ] **Nobody joined = vanilla.** Pad 2 hook only; vanilla recordings replay identically.
3. [ ] **Boy + dog**: join, leave, Select, dialog owner, one trigger per tick, placement on room entry.
4. [ ] **Trouble spots** as short tests: the inns and pyramid entrance, colosseum, pyramid switches, desert spin, skeleton
   boat, space-station question, swamp boss.
5. [ ] **Second boy in the dog's place**, steps A–D of [two-boys.md](two-boys.md).
6. [ ] **Players 3 and 4.**

## Decisions for the owner

| Question | Recommendation |
|---|---|
| Tap Start swaps boy/dog, hold Start leaves? | Yes, for pads 2 and up |
| Who loots by default? | Every boy, not the dog |
| Alchemy with two boys? | Each learns on their own |
| What stays shared? | Money, key items, trade goods, charms |
| Enemy HP with two players? | ×1 by default, ×1.5 and ×2 as options |

## How to test without the intro

Patch a local ROM so the first intro script loads Brian's room (`$15`) and give that room an enter script that unfreezes
both characters and fades in. Both are controllable at about frame 420, with vanilla and the patched ROM alike.
Steps: [debugging-a-rom.md](../reverse-engineering/debugging-a-rom.md) §2. For the swamp boss, load room `$01` and hold Up.

- One fresh emulator process per case; reloading states in one process broke the Select detection.
- Crashes: MesenCE, or our core with breakpoints on the stop instructions.
