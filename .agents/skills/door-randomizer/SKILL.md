---
name: door-randomizer
description: "Use when working on Evermore's door randomizer or its CLI (npm run door:*): door pools, exit/arrival split, 4th-MB relocation, chaos pairing, cross-act rules, the door walk."
---

# Door Randomizer Architecture

How Secret of Evermore door randomization works across `src/games/evermore/script-model/` (the rules), `src/games/evermore/door-randomizer/` (the randomizer, a library), `src/games/evermore/world-tab/` and `tools/door-randomizer/` (CLI and walk; its `bytecode/chaos/extract.mts` only re-export the build). Design docs: `docs/door-randomizer/README.md`, `docs/door-randomizer/world-graph.md` (how the graph is built), `docs/plans/door-randomizer.md`, `docs/door-randomizer/world-tab-audit.md`.

## 1. What Counts as a Randomisable Door

`buildWorldGraph` (`src/games/evermore/script-model/world-graph.ts`) classifies every transition into a `shufflePool` (`world-graph-pairing.ts`). Only four pools are eligible for door randomization (`RANDOMISABLE_POOLS`, `script-model/world-graph-types.ts`):

| Pool | Meaning |
|---|---|
| `coupled_door` | Mutual 1:1 bidirectional doors paired by trigger geometry or Metroplex selector |
| `shared_interior` | Doors touching multi-subroom hubs (`0x35`, `0x48`, `0x51`, `0x63`, `0x74`, `0x7D`) |
| `selector_hub` | Portals writing a subroom selector (`HUT_HOUSE_TO_ENTER`, `CAVE_ENTRANCE_ID`, `PIPE_DESTINATION_ID`, `DUCT_ENTRANCE_SECTOR_ID`) |
| `one_way` | Playable trigger exits with no reverse doorway (drops, chutes, one-way doors) |

Excluded pools: `cutscene_excluded` (`enter_redirect`, cutscene chains, scene rooms: no trigger leads in or out), `special_hook` (`0x3F attach_script` Escape/Wings, the pyramid's character switch, boss-death exits), `windwalker` (the way to `load_map` runs opcode `0x99`), and `self_loop`.

**Derive from the scripts, not from room ids.** Flights, scene rooms, landing pads, the pyramid switch and each act's dog form and currency are read from the scripts (`world-graph.ts`). The hand sets still left (hubs, selector cells, boss rooms, pseudo-room specs, acts from names) and what the scripts say about each: `docs/door-randomizer/world-from-scripts.md`. Add no new room-id set without trying a derivation there first; check a replacement with a byte diff of `npm run door:graph -- --json`.

## 2. Departure vs Arrival Split

Evermore door globals (`0x19`–`0x2E`, `0x31` at `$92:9EC0`–`$92:A03B`) mix two independent halves (`docs/door-randomizer/world-tab-audit.md`):
- **Departure (stays with Exit A):** `fade_out`, `walk_by_direct(script_owner(), dx, dy)`, `sleep(16)`, plus door objects, sounds, and story flags.
- **Arrival (moves to Extension for Entrance B):** `IN_ANIMATION = 1` (`$7E:22EB:5`), `TRANSITION_ENTER_DIRECTION` (`$7E:238F`), subroom selectors, and `0x22 load_map(x, y, map)`.

`extractEdgeExitScript` (`src/games/evermore/script-model/exit-block-audit.ts`) unfolds the next-room prep writes out of fused door globals (`from <global>`) while leaving source animations behind.

## 3. In-Place 5-Byte Relocation & 4th-MB Extension

- `0x22 load_map(u8 x, u8 y, u16 map)` is **5 bytes**.
- Replacing it in place with `0x29 <packed u24> 0x00` (`call` + `end`, also **5 bytes**) preserves all script addresses, trigger pointer tables, and relative jumps (`r16`, `rb`, `cb`, `c16`) without moving vanilla scripts.
- **Always end with `0x00` (`end`), never `0x4D` (`nop`):** `0x22` has `flow: 'end'`; putting `0x00` at byte +4 stops both the VM and static `walk()`/`paths()` at the call site.
- Relocated arrival scripts live in the 4th MB upper halves (`$B0..$BF:8000..FFFF`, default file `0x318000` / `$B1:8000`), never crossing a 64 KB bank boundary (`ExtensionAllocator` in `door-randomizer/bytecode.ts`).
- **A 4 MB input is not empty space:** an Evermizer ROM has code at `0x318000` and elsewhere in the 4th MB (zero-filled, not `FF`); `extendRomTo4Mb` keeps it and the allocator would overwrite it, so `runDoorRandomizer` refuses one (`readEvermizerRomHeader`). Its seed information comes only from the user's spoiler log (`parseEvermizerSpoilerLog`), never checked in (`docs/door-randomizer/evermizer-logic.md`). Which room a row is and what each entrance needs: `npm run evermizer:access` (frames and traps: `evermizer-checks.md` §3; cuttable grass is solid in collision).
- **Bank `$B0` OOB hazard (`$80:D113`):** Mode 2 sky projection reads `$B0:E293..$B0:E6D1` (file `0x30E293..0x30E6D1`). `extendRomTo4Mb` mirrors those bytes from the 3 MB ROM and `ExtensionAllocator` always skips `[0x30E293, 0x30E6D2)`.

## 4. Symmetric 2-Way Chaos Pairing

For every extracted bidirectional pair `(a, b)` where `pairedEdgeId` matches mutually:
- `exit(a)` leaves `a.sourceMap`; `arrival(b)` lands in `a.sourceMap` right in front of doorway `a`.
- Shuffling `2N` paired doorways into new pairs `(X, Y)` wires `exit(X) → arrival(vanilla_partner(Y))` and `exit(Y) → arrival(vanilla_partner(X))`.
- Walking through `X` lands at `Y`; immediately walking back through `Y` returns directly to `X`. Unpaired `one_way` doors permute separately among themselves.

## 5. Cross-Act Invariants & Hard Traps

Widths of the state cells (`$7E:2348` is **one byte**), shared `load_map` sites, wide doorways, the door contract, chaos fixes, music, exclusions, walk verdicts that lie, pseudo rooms: [references/cross-act-and-walk.md](references/cross-act-and-walk.md). Read it before changing what an arrival writes, which doors are in the pool, or how a connection is proven.

## 6. Running it

```sh
npm run door:rando                                   # extract every door, vanilla wiring
npm run door:rando -- --chaos --seed 42              # shuffled ROM under out/
npm run door:test-fixes                              # fixes nobody tested yet (minutes, governed)
```

All flags, the graph and script dumps, how to read a report, the tests: [references/cli.md](references/cli.md).
