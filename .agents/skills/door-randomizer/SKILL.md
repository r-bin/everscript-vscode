---
name: door-randomizer
description: Use when working on Secret of Evermore door randomization: world graph classification, exit-vs-arrival splitting, 4th-MB relocation, symmetric 2-way pairing, and cross-act invariants.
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

When crossing acts in Chaos Mode (`buildCrossActHygiene` in `door-randomizer/chaos.ts`):
- **`$7E:2348` (`CURRENCY_CURRENT` / `AMMO_RESERVED_2348`) is `u8` (1 byte)!** Adjacent `$7E:2349` is `AMMO_SELECTED_TYPE`. Always emit `0x10` (`write_byte`), never `0x17` (`write_word_const`). Values: `0` Talons, `3` Jewels, `6` Gold, `9` Credits.
- **`u16` state:** `$7E:2443` `DOG_FORM_REQUEST` (`2` Wolf, `6` Greyhound, `8` Poodle, `10` Podunk, `12` Toaster), `$7E:238D` `CHANGE_MUSIC` (`1` + `0x59 music_fade_out`), `$7E:238F` `TRANSITION_ENTER_DIRECTION` (`0` when none), `$7E:2437` `MAP_PALETTE_INDEX` (`0`), `$7E:23BF` `PACIFIED` (`0`), plus `0x86 music_volume(0xFF)`.
- **Shared `0x22` safety:** Never relocate a `0x22` reachable from an enter/excluded script or shared by conflicting destinations (`shared_with_excluded`, `shared_load_map_subroutine`). Never NOP a prep line used by multiple branches or after a branch merge.
- **Wide doorways:** One `WorldEdge` can represent multiple adjacent trigger rects in `triggerIndices`; patch every rect's `0x22` site atomically.
- **Walk-in direction is the arrival's:** door globals write `$238F` during the departure, so hygiene writes the edge's own `enterDirection` (0 strands the player on the return trigger; `docs/door-randomizer/door-walk.md` §4.1).
- **Pool decisions come from the walk, not a room list:** `tools/door-randomizer/walk-classify.mts` → `out/door-randomizer/pool.json`; rules and lists in `docs/door-randomizer/pool-decisions.md`.
- **The door contract owns the arrival's rules** (`script-model/door-contract.ts`, `docs/door-randomizer/door-contract.md`): `arrivalHygieneOps` is the hygiene list `chaos.ts` only encodes; `buildDoorContract` splits exit part / entrance part and lists missing (`IN_ANIMATION`, character) and stale (hub selectors) reads. The World tab's Debug **Doors** lens reads the walk from `script-model/door-walk.json` (US only; regenerate with `walk-classify.mts --verdicts`). Edge ids differ between the raw and the split-forest graph: key by `doorKey`, never by id.
- **Chaos fixes live in `script-model/door-fixes.ts`** (`docs/door-randomizer/door-fixes.md`): one plan per arrival (IN_ANIMATION, carried and reset cells, `player_control`, landing cascade, or kept vanilla), encoded after the prep by `arrivalScript` (`door-randomizer/extract.ts`) for both the randomizer and the walk harness. Vanilla extraction adds none. A fix counts only once `npm run door:test-fixes` ran its exact plan; a failed plan moves to the next strategy, then to vanilla.
- **Dog-only doors and boss rooms stay vanilla by default** (`script-model/door-exclusions.ts`, door-fixes.md §4.7): both directions of a Dog-only door (the Boy can leave a vent he cannot enter). The host sets `edge.randoExclusions`; the World tab's Door Rando toggles and the CLI (`--shuffle-dog-doors`, `--shuffle-boss-rooms`) read the same rule. Known problems and fixes: `docs/door-randomizer/open-problems.md`.
- **Fresh-save verdicts lie about gated branches and first visits.** The walk sets each exit's gate (`EdgePrecondition.set`) and the jungle-landing flag (`$22AB` bit `$40`) before judging; a "branch of a multi-target trigger" or "scene" verdict from an older walk may be this artifact (`0x38`: #156/#219). Re-walk with `--edges … --merge-into`.
- **Music is decided per connection** (`script-model/door-music.ts`, P4): same `roomSong` on both sides and no fade in the departure → the arrival keeps the song (`CHANGE_MUSIC = 0` after the prep); else hygiene restarts it. A kept exit of a detour room (raptors `0x5c`) follows the shuffled branch it ends on (`detourFollowers`).
- **Check the lens's colours in the CLI** (`npm run door:compat -- --split`, door-fixes.md §4.4–4.5). A yellow is not a failure until checked: a wrong song is one that **depends on the departure**, not one that differs from the vanilla exit's; a follower (another trigger or state branch on one `load_map`) shares its primary's verdict, but counts as walked only if one of them fired; a split edge drawn elsewhere (Dark Forest cells) keeps the raw edge's `walkKey`. Dark Forest exits need the maze cell (`temp[1]`) set before firing.
- **Prove connections with the door walk** (`tools/door-randomizer/walk-doors.mts`, README "Door walk"): Dog-only / Boy-only entrances, camera trips (`0x43` machines) and multi-target triggers are not plain doors.
- **Seeds in the World tab** (`docs/door-randomizer/world-tab-seeds.md`): the bar's Generate / ▶ Play run `runDoorRandomizer` + `seedView` on the host; a connection is *proven* only by the walk (exit walked, arrival walked after every departure class with exactly its workarounds). The seed graph is the randomizer's: requests from the page pass `seed: true` while a seed is shown.
- **Pseudo rooms are rooms** (`script-model/pseudo-rooms.ts`, `docs/door-randomizer/pseudo-rooms.md`): the randomizer runs on `splitPseudoRooms` (castle sides, fire pits, waterfall halves; not the Dark Forest). Edges carry pseudo ids (`0x7C02`): use `realMapOf` for anything read from the ROM and `worldRoom`, never `graph.rooms[id]`. A load_map left from several selector places is one exit per place (same `siteGroup`); the site calls a dispatcher on the selector, and a chaos arrival writes its place's selector (`pseudoRoomPlaceOps`). The walk harness stays on real maps (`pseudoRooms: false`). Never import an `.mts` with no main guard to smoke-test it (`audit-entrances`, `walk-doors` start their runs).
