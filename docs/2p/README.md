# 2+ player mode for Secret of Evermore

Research of 2026-12-10: what exists, why it breaks, what a stable version should look like. **Two players are built since v0.554.0**,
as the Party tab's ROM: [two-player-mode.md](two-player-mode.md).
The plan with phases is [`plans/multiplayer-mod.md`](../plans/multiplayer-mod.md); these pages answer the design
questions it left open and correct it where the game disagreed. Addresses are for the US ROM.

| Page | What it answers |
|---|---|
| [two-player-mode.md](two-player-mode.md) | The built mode: how it plays, the loot and ring rules, every hook, limits |
| [plan.md](plan.md) | **The plan to finish it** (2026-12-22): goal, values, work packages, the matrix of what must be played |
| [progress.md](progress.md) | What is proven, what is open, what to do next |
| [prior-work.md](prior-work.md) | How others did it and which problems they have |
| [why-soe102-crashes.md](why-soe102-crashes.md) | The proven crash in FuSoYa's patch, what was ruled out, what is still unexplained |
| [features.md](features.md) | Which characters, Start and Select, camera, who may loot and talk |
| [one-character-scenes.md](one-character-scenes.md) | Every scene with only the Boy or only the Dog, what was played, the pyramid's rules |
| [two-boys.md](two-boys.md) | Two independent boys: inventory, alchemy per boy, saving |
| [per-boy-data.md](per-boy-data.md) | Each per-boy word: readers, writers, the hooks left, formula offers, screens, save blocks |
| [casting-and-targeting.md](casting-and-targeting.md) | Several casters at once, targeting, rings |
| [ram-and-sa1.md](ram-and-sa1.md) | How much memory it needs, and whether SA-1 is needed |
| [free-memory-test.md](free-memory-test.md) | The test that the 20 KB are free, and the rules for using them |

## Short answers

| Question | Answer |
|---|---|
| Why does the original patch crash? | It overwrites a running script when more than 16 run at once (vanilla has room for 20). When that script ends, the CPU stops. Proven in MesenCE. Whether players ever reached that is open: normal play peaks at 6. |
| Boy + dog, boy + boy, anything + anything? | Boy + dog first. Then player 2 may be a second boy **in the dog's place**. A real third character comes after that, enemies and guests last. |
| Start to switch boy/dog? | No (v0.576.0, owner): Select toggles a pad's character between the player and the AI; Start does nothing. (Earlier: Start joined, a tap swapped, holding left.) |
| Who may loot and talk? | Vanilla rules by default: any boy may, the dog may not. "Everyone" is an option. The scripts decide this, not the engine, so it is one switch in one place. |
| Two independent boys with their own inventory? | Possible. About 0.5 KB per extra boy. The scripts that name "the boy" and "the dog" are the hard part, not the memory. |
| Can several boys cast at once? | Yes: up to 8 effects already run side by side. Only *choosing* a spell is one at a time, because the ring pauses the game. |
| Different alchemy per boy, like Mana? | Possible: about 220 bytes per boy, swapped in when that boy's ring opens or that boy learns a formula. |
| Is SA-1 needed for more RAM? | No. The mode needs an estimated 1–2 KB; 20.5 KB are free in [every test so far](free-memory-test.md). SA-1 can't even see that memory. |

## Recommendation

1. **Stable base first.** A script allocator that never overwrites a running script, one trigger per tick, and a ROM that
   behaves exactly like vanilla until a second pad joins.
2. **Boy + dog** with join, leave, camera hand-over and a dialog that belongs to whoever started it.
3. **Second boy in the dog's place**, first with the shared bag, then with his own weapon, ring, bag and alchemy.
4. **Players 3 and 4** as extra characters no script knows about; they vanish during cutscenes.

Do not build on FuSoYa's code. Its ideas are good, but it keeps "who is acting" in one global value, which is the source
of most of its wrong-player bugs, and no licence allows reuse.
