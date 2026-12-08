# Seeds in the World tab (2026-12-07)

Back to [README.md](README.md). The World tab can generate door randomizer seeds, draw them on the Map
Atlas, and play them in the emulator, as the Forest tab does with mazes. The randomizer itself moved
from `tools/door-randomizer/` into `src/games/evermore/door-randomizer/` so the extension runs it; the
CLI (`npm run door:rando`) and the walk tools use the same code through thin wrappers, and give the
same bytes as before (checked against seed 42 and the vanilla extraction).

## The bar

| Control | What it does |
|---|---|
| **Vanilla** / **Chaos** | Vanilla: the graph as the ROM wires it. Chaos: the shown seed (generated on first click). |
| **Seed** | Same seed, same wiring. Changing it generates that seed. |
| **Generate** | A new random seed, drawn at once (~3-5 s on the host). |
| **▶ Play ▾** | Builds the 4 MB ROM for what is shown and opens it in the emulator. Vanilla builds the vanilla extraction (every door through the 4th MB, wired as in vanilla). The ▾ menu switches the button to export instead (picking builds nothing; the button then does): an IPS patch against the user's ROM or the ROM itself, written to `exports/` in the extension's global storage, that folder opened (the shared Export button, `src/core/webview/ui/export-button.*`). |

The rail's *Exclude Dog-only doors* / *Exclude boss rooms* chips are the CLI's `--shuffle-dog-doors` /
`--shuffle-boss-rooms`; they show while a seed is shown, and changing one generates the seed again.

Chaos uses the pre-defined rules only (no logic yet, [open-problems.md](open-problems.md) P12): paired
doors are shuffled 2-way, drops among drops, scenes, fights, failed fixes, Dog-only doors and boss rooms
stay vanilla ([door-fixes.md](door-fixes.md)).

## What a seed shows

The host runs `runDoorRandomizer` and `seedView` (`door-randomizer/seed.ts`): a copy of the raw graph
(not the Dark Forest split, open-problems P3) with every shuffled exit pointed where it now leads, and
one connection per extracted exit. The Atlas lays the rewired graph out again; the result is tangled,
and that is the seed.

- **Edge colour = proof** (below). Grey dotted: not a door the randomizer extracts.
- **Room selectors follow the arrival.** A rewired exit shows the selectors of the arrival it now runs
  (`rewire`): the hut door that now leads into the bug shows none, the exit that now lands on the bug
  legs shows `ON_BUG_LEGS = 1`.
- **Overview** (nothing selected): pairs, one-way, kept vanilla, the proof counts, then every
  connection that is not proven, worst first, each with its workarounds. Click one to select it.
- **Connection panel** (an edge selected): mode (2-way with its way back, one-way, follower: another trigger of the same `load_map`, or the way out of a
  kept detour room such as the raptors fight, which follows the branch it sits on), from,
  the vanilla target, the target now and whose arrival it runs, the proof with its reasons, the
  workarounds (the chaos fix: notes and the commands) and the hygiene every chaos arrival carries.

## Proven

A connection is exit X running the arrival of edge A. The door walk drives every exit once and walks
every arrival after each of the 9 departure classes ([door-walk.md](door-walk.md)), so X → A is:

| Proof | When |
|---|---|
| **proven** | X's exit was walked (it fires and leaves) and A's arrival worked after every departure class: bare when it needs no workaround, else the fix test ran exactly these workarounds (`npm run door:test-fixes`). |
| **untested** | A carries workarounds the fix test has not run as they are (a new plan, or never tested). |
| **failed** | The walk saw the exit or the arrival fail (with these workarounds). |
| **unmeasured** | Nobody walked the exit or the arrival: mostly exits a fresh save cannot reach (gated, no control), or a ROM other than the US one (the walk ran on US only). |

Proven is "by departure class": the walk did not drive X into A itself. Driving each seed's own
connections in the emulator (a seed walk) is the next step to make every connection proven.

Seed 42 (US ROM, v0.521.0): 109 2-way pairs, 48 one-way, 20 followers (the raptors exit #406 follows
#219); of the shuffled connections 212 proven, 0 untested, 0 failed, 74 not walked; 208 kept vanilla (70
by the fix plan, 138 by choice). 34 arrivals keep the song (door-music.ts). Was (v0.520.0): 107 pairs,
202 proven, 6 untested, 73 not walked. The 74 not walked are exits a fresh save cannot reach (story
gates, rooms with no control): they need a walk from a mid-game save (open-problems P14).
