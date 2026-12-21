# Door randomizer: open work

Back to [README.md](README.md). Code: [src/games/evermore/door-randomizer/](../../src/games/evermore/door-randomizer/README.md)
(the randomizer), [world-tab/](../../src/games/evermore/world-tab/README.md) (seeds in the UI),
[tools/door-randomizer/](../../tools/door-randomizer/README.md) (CLI, door walk). Every known game problem,
its status and its fix: [open-problems.md](../door-randomizer/open-problems.md) (P-numbers below).

## Shipped

- ✅ v0.516.0 door walk: every exit walked headless, exit × entrance matrix ([door-walk.md](../door-randomizer/door-walk.md))
- ✅ v0.517.0 door contract: exit part / entrance part per connection, Doors lens ([door-contract.md](../door-randomizer/door-contract.md))
- ✅ v0.518.0 door fixes: all 437 trigger doors extracted, a fix or vanilla per arrival, the fix test ([door-fixes.md](../door-randomizer/door-fixes.md))
- ✅ v0.519.0 Dog-only doors and boss rooms kept vanilla by default
- ✅ v0.520.0 seeds in the World tab: Generate, the seed on the Map Atlas, workarounds and proof per connection, ▶ Play ([world-tab-seeds.md](../door-randomizer/world-tab-seeds.md))
- ✅ v0.521.0 the raptors branch shuffled, detour rooms follow; same-song doors keep the music (P4)
- ✅ v0.522.0 door walk with cheats: 87 of the 108 exits a fresh save cannot reach
- ✅ v0.523.0–v0.524.0 pseudo rooms (castle sides, act 1 fire pits, waterfall halves) drawn and shuffled as rooms ([pseudo-rooms.md](../door-randomizer/pseudo-rooms.md))
- ✅ v0.525.0–v0.526.0 Doors lens checked (`door:compat`), readable door contract
- ✅ v0.527.0 flights, scene rooms, landing pads, the pyramid switch and each act's dog form and currency read from the scripts ([world-from-scripts.md](../door-randomizer/world-from-scripts.md))
- ✅ v0.604.0 Evermizer: spoiler-log parser, ROM header check, `door:rando` refuses an Evermizer ROM (E0, E1 part 1; [evermizer-logic.md](../door-randomizer/evermizer-logic.md))
- ✅ v0.605.0 `tools/evermizer-logic`: every log row placed in a room, per-entrance needs (`cut`, `levitate`) for every room with a check (E2/E3 part; [evermizer-checks.md](../door-randomizer/evermizer-checks.md))

## Open

| | Task | Why |
|---|---|---|
| 🔴 | **Seed walk**: drive each seed's own connections (exit X into arrival A) in the headless emulator, keyed by seed, and show the result in the World tab | "Proven" is by departure class today, not this exit into this arrival; the goal is every connection proven |
| 🟡 | Walk the 73 never-walked connections (seed 42): mid-game saves per act for gated exits and rooms with no control on a fresh save | P14; most unproven connections are exits a fresh save cannot reach |
| 🟡 | Run `npm run door:test-fixes` on the untested plans (6 in seed 42) | a fix counts only once its exact plan was walked |
| 🟡 | Seed on the split Dark Forest graph | P3; a seed is drawn on the raw graph (0x22 is one room) |
| 🟡 | Music for rooms with no single song (hubs, boss rooms): pick it by the arrival's selector | P4 |
| 🟡 | Pseudo rooms for the hubs (`0x35`, `0x3e`, `0x48`, `0x51`, `0x63`, `0x74`, `0x7d`); the specs' split cell and palettes from the enter scripts | P2, [world-from-scripts.md](../door-randomizer/world-from-scripts.md) S1, S3 |
| 🟡 | Replace the remaining hand room lists with script derivations: hubs and selector cells, cutscene chains, Dark Forest areas, acts, boss rooms | [world-from-scripts.md](../door-randomizer/world-from-scripts.md) S1–S6 |
| 🟡 | Logic on top of an Evermizer ROM: everything from the spoiler log (placement, settings) + per-version Evermizer profiles, room matrices, sphere solver, doors inside an act; needs the owner's v051 spoiler log | [evermizer-logic.md](../door-randomizer/evermizer-logic.md) E1–E6 |
| 🔴 | Reachability check, retry the seed until every region reaches the next goal | P9, P10 |
| 🔴 | Logic (assumed fill over items, formulas, gates) | P12, P13, P15 |
| 💡 | Export the seed graph / spoiler from the World tab; an in-game tracker | P21 |
| 💡 | Soft-lock escape (button combination back to the last 2-way door) | P22 |
