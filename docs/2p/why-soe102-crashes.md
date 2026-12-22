# Why the 2 Player Edition crashes

## The proven crash: a running script gets overwritten

Evermore runs its event scripts in 20 slots (`$7E:28FC`–`$7E:2F27`, `$4F` bytes each) and keeps the running ones in a
list at `$7E:2F28`. The allocator (`$8C:CF18`) takes the first free slot and never checks whether there is one.

The patch adds a limit to it, at `$F0:0780`: if the 17th slot or a later one would be used, it takes the 16th instead,
**even when a script is running there**. Then:

1. The running script in slot 16 is replaced by the new one. Whatever it was doing never finishes.
2. Slot 16 now stands twice in the run list.
3. The new script ends. `end` (`$8C:D2E1`) marks the slot free and removes **one** of the two list entries.
4. The other entry still runs. A free slot dispatches to a handler that is a single `STP` (`$8C:E8BC`), and the CPU stops.
   The sound chip is separate, so the music plays on.

### Test

Brian's room, N scripts that only sleep, then one more 30-frame script started by a button press. Run in MesenCE:

| Scripts already running | Vanilla | 2 Player Edition 1.02 |
|---|---|---|
| 10, 15 | runs on | runs on |
| 16 | runs on | **CPU stopped** 18 frames after the double entry, at `$8C:E8BC` |
| 19 | runs on | **CPU stopped**, same place |
| 20 | no crash in 200 frames, but it writes past the last slot | not tested |

Casual Run 2.5 still contains the same limit, unchanged.

Our two-player ROM and vanilla in the same kind of room (`tests/debugger/party/stability-slots.test.mts`, MesenCE, both pads in,
1,000 frames). The one more is started in the game's three ways: a script starts another (opcode `$07`), calls one (`$29`), an
event script goes off (`$3F`, the launcher of B, doors, talks and hits):

| Scripts already running | Vanilla | Two players |
|---|---|---|
| 15, 16, 19 | each runs and ends | the same |
| 20 | runs in a "slot" past the last one, for its 30 frames on the run list's own memory | the same, kept on purpose: [the glitch](../cheats.md#the-21st-script-lands-on-the-alchemy-levels) |

### Does it happen in real play?

**Not shown.** Vanilla recordings peak at 6 scripts at once (room `$5C`), and the swamp boss fight with two attackers at
3. Sixteen needs something unusual. Two players do raise the number: each hit on a character with a damage script starts
a script, and two attackers hit about twice as often. Vanilla's own missing check is already a suspect in the Mungola
fight ([spell-targeting.md](../disassembly/combat/spell-targeting.md) §4).

## Other ways it can stop

- **Every failed check in the game stops the CPU.** `BRK` and `COP` both lead to an `STP` (`$80:885F`, `$80:885E`). An empty
  character pool does it (`$8F:B2BE`), so does a full trail of the follower (`$8F:9E76`). Extra players use up both faster.
- **Wrong region word in the header:** the patch stops the CPU itself at power-on.

## Not a crash, but a dead game

- **Presses do nothing.** The patch skips looking for something to talk to while the first three script slots are busy.
  Chests and people then don't react.
- **Waiting for a character who can't arrive.** Many cutscenes walk a character and wait for it. A character blocked by a
  wall or an exit would hold the scene. Plausible, not reproduced.

## Likely, not proven

- With two humans, both characters take place 0 in the follower trail, because the marker the patch writes (`+$98`) is also
  that index. The trail is not reset when a player leaves, as vanilla's own switch does (`$8F:9937`).
- The pad numbers in the status bar are written to video memory directly from the frame interrupt.

## Ruled out or unsupported

The [older analysis](../soe-2player-patch-analysis.md) §4 named these as causes:

| Claim | Finding |
|---|---|
| The patch's variables in the direct page corrupt the game's maths | Vanilla never reads `$E6`–`$FF` |
| Clearing buttons can lock the ring menu | 80,000 frames of random input on two pads in Brian's room and 100,000 in the swamp boss fight, with rings, Select, joins and leaves: no stop, no stuck ring |
| Invisible exits cause an endless reload | Only the camera character can trigger exits. The other one is trapped, the game runs on |

The random-input runs used our snes9x core with breakpoints on the stop instructions, not MesenCE. They cover two rooms.

## The swamp boss report

The freeze with music playing looks like a stopped CPU, but three scripts are far from sixteen, so the cause above does not explain it.
It was reported for the old patch; we treat it as that patch's (owner, 2026-12-22) and do not look further. The cause is not known.

## A trap for anyone testing this

**Our snes9x core does not stop at `STP`.** It treats it as a jump and runs on, so every crash of this kind looks like
odd behaviour or like nothing. Set execute breakpoints on `$8C:E8BC`, `$80:885E` and `$80:885F`, or use MesenCE.

## Rules for our version

1. With no free slot, refuse the new script or queue it. Never reuse a running one.
2. Handle at most one trigger per tick. All triggers share one place for their position (`$7E:2421`–`$7E:2427`).
3. Store who started a script **with that script**, not in one global value.
4. Check the character pool before creating a player.
5. Change nothing while nobody has joined, so vanilla recordings must replay identically.
