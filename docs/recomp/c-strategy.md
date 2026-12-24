# Strategy: every routine as C in the recomp

How the SecretOfEvermoreRecomp gets from 323 routines running as reconstructed C to all 1,448 routines the game was recorded
running, or as close as the engine allows. The recomp repository's `docs/c-port.md` is the architecture: levels L1-L3,
admission, interrupts and owner questions Q1-Q5. This page is the plan of attack written after the binding machinery was
finished. It covers what is left, in what order, and how fast. The C is written here, so this page is here too.

Written 2026-12-08 (v0.539.0), census numbers of v0.548.0. The numbers come from `node tools/c-to-rom/census.mts`. Run it again before acting on
them.

---

## 1. What "100 %" means

Three numbers, kept apart (c-port §8):

| | Metric | Today | Target |
|---|---|---|---|
| **M1** | routines bound and run as C on a replay in sync / the 1,448 recorded | every one of the 1,448 is in C (§2); 707 of the 1,128 generic rows ran as C on a replay, 1,094 were compared with the ROM's code by themselves, 20 neither | **100 %** of the routines a replay or a headless script reaches; the rest listed with a reason (§6) |
| **M2** | recorded cycles in bound routines and the pieces their C runs, the two NMI waits excluded | **100 %** of the census (2026-12-24; 87.2 % in v0.548.0); on the replays C runs 80.9 % of 01's instructions and 77.6 % of 02's: the rest is ROM code that takes over where an interrupt or a slice ends inside a C's call | **≥ 95 %**; then 100 % less the §6 exceptions |
| **M4** | C → ROM call sites left (rows that hand over at a call) | calls into code that is itself bound, plus the jumps through RAM (`$80:84BE`, the IRQ vector) | 0 at the end of wave 5 |

"Close to it" is M1 at 100 % of the reachable routines and M2 at 95 % or more. Whatever is left is a short, named list of
routines that need a framework change (interrupt delivery inside C, c-port §4.5), never one that just has no C yet.

## 2. Where we are (census, 2026-12-24, branch `c-bindings`)

| C | Routines | Instructions | Recorded cycles | Without the NMI waits |
|---|---:|---:|---:|---:|
| bound (manifest rows + the recomp's helpers) | 1,143 | 41,837 | 71.7 % | 63.1 % |
| inside | 300 | 7,884 | 28.3 % | 36.9 % |
| none | 5 | 72 | 0.01 % | 0.02 % |

The last five are C as well, only not where the census looks: straight pieces inside bound C, without a mark of their own
(`script_thread_resume`, `sub_8F9ADC`, `dog_companion_entity_slot_init`, `entity_spawn_bind_stand_animation`,
`hud_portraits_init`). What stays ROM code is the start of `reset_handler`: five instructions in emulation mode.

This took a decision of the owner (Q6): exact comes before readable. 707 files are generator output as it comes
([../reverse-engineering/c-to-rom.md](../reverse-engineering/c-to-rom.md) §10a), and 121 hand-written bodies (105 files) gave way
to a generated one: the check of the recomp (`<recomp>/tools/compare/probes/bind-check.mts`) found them off in some state, mostly
one no replay had reached, or they could run only with DB in WRAM where the game calls them with another. Waves 1-5 below are the plan as it was before that; what is left of them is the reading: names,
structs, folded conditions, routine by routine, each proven by the same check.

### Before the generator (census, 2026-12-24)

| C | Routines | Instructions | Recorded cycles | Without the NMI waits |
|---|---:|---:|---:|---:|
| bound (manifest rows + the recomp's helpers) | 439 | 10,966 | 57.1 % | 44.0 % |
| inside | 188 | 2,819 | 33.4 % | 43.5 % |
| sketch | 267 | 10,141 | 3.2 % | 4.2 % |
| none | 554 | 25,867 | 6.3 % | 8.3 % |

M2 = 87.5 %. The cycles are not comparable with the table below: this library was rebuilt from the committed census and one
no-input recording, not from the owner's recordings. 821 routines (36,008 instructions) are open: 211 under 10 instructions,
282 with 10-29, 210 with 30-79, 87 with 80-199, 31 with 200 or more; 460 are in layer 1. The two batches of 2026-12-23
(83 routines: the scripted Mode 7 flight, the text and LZSS decoders, and small routines of the menus, the script VM, the
effects and the palettes): [../todo/c-bindings-manifest.md](../todo/c-bindings-manifest.md).

### Before that (census, 2026-12-09, v0.548.0)

The bound row counts `$80:D934` (`mode7_flight_heading_yaw_rotation_matrix_calc`): it has `SOE_BIND` but no G1
state and no recomp row, because no run reaches the Mode 7 flight (wave 4).

| C | Routines | Instructions | Recorded cycles | Without the NMI waits |
|---|---:|---:|---:|---:|
| bound (manifest rows + the recomp's helpers) | 340 | 8,631 | 62.3 % | 49.7 % |
| inside (a piece a bound C runs: a mark in its span, or it follows a C piece) | 147 | 2,316 | 28.1 % | 37.5 % |
| sketch (a file names it, no `SOE_BIND`) | 293 | 10,777 | 4.1 % | 5.5 % |
| none | 668 | 28,069 | 5.5 % | 7.3 % |

**Inside.** The CDL library splits a routine at every return address and jump-table target, and the knowledge base
names the pieces, so one routine can be many census rows. A piece is C when the bound C runs it: a literal `SOE_AT`
of a bound file lies in its span (a mark right before `return 0x<it>` is a hand-over and does not count), or the piece
before it is C and falls or returns into it. Until v0.541.0 the census counted entries only, so 40.4 % hid the
raycast's 56 direction handlers (bound since the stepped raycast) and it named them the biggest target. They were
not: the census rows below are what is left.

- **Heat is concentrated.** 12 routines hold 50 % of the recorded cycles, 104 hold 90 % and 289 hold 99 %.
  About 590 open routines are cold (under 1 ppm of the cycles each).
- **Not bound, by size:** 321 under 10 instructions, 365 with 10-29, 233 with 30-79, 96 with 80-199, 32 with 200 or more.
- **Bottom-up is open.** Layer 1 (every named callee C, or no calls) holds 639 open routines, 14.9 % of the cycles.
  Layer 2 holds 173 (2.6 %), layers 3-6 hold 193 (1.5 %). 42 routines sit in call cycles (1.2 %).
- **Shapes that need more than C:** 226 loops, 86 with I/O operands, 52 with indirect jumps, 13 with stack tricks
  (`TCS`/`TSC`/`PER`/`PEI`). 183 are still unnamed `sub_`.
- **Done in v0.541.0:** the sprite assembler `$80:9033-$9478` (`direct_sprite_draw_oam` and
  `oam_meta_sprite_assembler_with_clipping`, one C for both entries and their 6 pieces): about 10.4 % of the cycles.

The census is static: it counts all recordings in the CDL library, not one replay. Only the recomp's
`run-stats.mts --stats` on a replay that stays in sync counts as proof (c-port §2.1). The census decides the order. The
recomp decides what counts.

## 3. What changed: the C is now the cost

Before 2026-12-05 each binding needed glue written by hand. Today a binding is one line in the recomp's
`recomp/bindings.txt`. The manifest admits all 321 files, and `SOE_AT_LOOP`, `SOE_DB_GATE`, `soe_io_*`, `soe_call_*` and
`soe_tcs` cover loops, foreign DBs, I/O, calls into ROM code and stack moves. What limits progress now is three things,
all here:

1. **Writing register-exact C with marks**: 1,125 routines, 42,000 instructions, 5x what is bound.
2. **Reaching the routine in a recording.** G1's states come from no-input runs, so 591 cold routines need a route.
3. **Proof throughput.** One regen and build per batch takes 10-20 minutes under `npm run govern`. Then bisect and
   mutate run on 01, 02 and the local 05-07, at most `--jobs 4` (skill `test-discipline`).

So the strategy has three parts: write C in the cheapest order (§4), make each C cheaper (§5), and prove in batches (§7).

## 4. Waves

Each wave's exit is measured with the census (M2) and the recomp's stats (M1). Waves overlap: wave 4's recordings can
start on day one.

### Wave 1: the hot frontier (target M2 ≥ 80 %: 87.2 % in v0.548.0; next ≥ 90 %)

Layer-1 and layer-2 routines in heat order (`census.mts --ready 50`), plus the clusters that a single file closes:

| Target | Routines | Cycles | How |
|---|---:|---:|---|
| ~~Raycast continuation `$8F:9F43-$A47E`~~ | 56 | 9.6 % | already C: `raycast_step` (census artefact, §2) |
| ~~Sprite emit and OAM~~ (`$80:9033-$9478`) | 8 | 10.4 % | done v0.541.0: one file, two `SOE_BIND`s, `SOE_AT_LOOP` per chunk, `SOE_LOAD` for the tile cache's 8-bit index |
| ~~`companion_breadcrumb_advance_step`, `dog_foraging_ingredient_node_spawn_dice_roll`, `entity_gravity_and_ground_contact_tick`~~ | 3 | 2.8 % | done v0.544.0, with the entity pass `$8F:AFAE` and the follower's step task `$8F:9AC6`; the respawner stays the recomp's widescreen hook |
| Physics, gravity, stamina: ~~`entity_gravity_and_ground_contact_tick`, `gravity`, `entity_physics_and_gravity_tick`, `recharge_entity_stamina`~~ (done v0.544.0; "gravity" was a label in the entity pass, the tick has none), `hud_stamina_meter_recharge_step` | 1 | 0.45 % | sketch: rewrite from the asm (§5.2) |
| ~~`entity_screen_tile_projection`, `projectile_pool_update`, `hud_compass_needle_update`, `entity_shadow_oam_sprite_render`, `camera_viewport_overworld_scroll_and_clamp` (with `$9F21`), `companion_waypoint_prune_and_steer`, `companion_neighbor_cell_collision_test`, `companion_dog_ingredient_dig_find_trigger`, `field_cutscene_dialogue_sound_cleanup`~~ | 9 | 2.4 % | done v0.548.0 |
| `hud_stamina_meter_recharge_step` is the body of `$8F:8A72` (the charge gauge, ~1,600 bytes, much of it never recorded); `$9F21`-style pieces that end in the caller's PLB are bound through their caller (a binding has no S) | 1 | 0.45 % | bind `$8F:8A72` whole |
| APU streaming (`spc700_stream_block_bytes`, `spc700_ipl_bootloader_handshake_block`) | 2 | 2.4 % | like `spc700_ipl_stream_uploader`: `SOE_AT_LOOP` at each port wait; G1-UNTESTABLE, the replays are the proof |
| `nmi_sprite_tile_dma_upload` | 1 | 1.6 % | 56 I/O operands through `soe_io_*`; it runs inside the NMI, so check admission there first (its helper must not stretch the NMI) |

### Wave 2: bottom-up, layer by layer

All remaining layer-1 routines, then layer 2, then layer 3 and up, each layer in heat order, in batches of 20-30
(§7). Leaves come first because a leaf has no `soe_call_*`, its G1 is complete, and it closes its callers' hand-overs
(M4). Exit: layers 1-3 bound and M2 ≥ 90 %.

### Wave 3: dispatchers, clusters, cycles

- **The 54 routines with indirect jumps:** a `switch` built from the ROM's table at run time. The CDL library's
  `edges.bin` lists the targets each one reached. Bind a dispatcher after its targets.
- **The 43 routines in call cycles** (recursion such as `map_tilemap_decompress_markov_node_recursive`): bind the
  whole cycle as one batch, one C call graph.
- **The script VM and the animation VM** (c-port P3): opcode handlers in wave 2, their dispatchers here.

Exit: no open routine with an indirect jump outside the engine core.

### Wave 4: cold code

591 open routines run less than 1 ppm of the cycles, and the 3 never-entered rows (`sub_90D342`, `sub_8E9B16`,
`anim_select_attack_tier3`) belong here too. They cost little runtime but most of M1.

- **Routes, not guesses.** A headless script per area (`tools/recomp/room-nav.js`, a room's triggers as script lines),
  or a local MesenCE recording such as 05-07 (CRCs only, never committed). Group the cold routines by the room, menu or
  fight that runs them, and make one recording reach a group.
- **G1 states from those runs.** `g1.mts --movie` captures entry states along the new route, so the cold C gets real
  states and not only fuzzed ones.
- **Proof rule:** a binding proven only on a local recording counts in M1 with the recording named in its row. This is
  c-port Q5 and needs the owner's answer.

Exit: every routine the CDL library recorded is reached by a replay or a headless script.

### Wave 5: engine core and hand-overs

The NMI handler, the main loop, the field tick, the scheduler and the boot path (c-port P4). The ~75 rows that hand over
at a ROM call finish in C once their callees are C. M4 falls with every wave. Whatever still hands over at a refresh
stop is a frame-driver decision, recorded in the recomp. A C-only build (c-port P5, L2) comes after this wave.

## 5. Make each C cheaper

### 5.1 A draft generator

Built 2026-12-24: `tools/c-to-rom/draft.mts` ([../reverse-engineering/c-to-rom.md](../reverse-engineering/c-to-rom.md) §10a). What
follows is the proposal it came from. It differs in one point: drafts are committed as they come (owner, 2026-12-24).


Most open routines are short (747 under 30 instructions). A tool, `tools/c-to-rom/draft.mts`, could write the
mechanical part from `soe://rom/code/<name>/lines.json`:

- `SOE_BIND` on the entry;
- the register reads;
- a `SOE_AT` at every branch target and join;
- `SOE_AT_LOOP` at loop heads;
- `soe_io_*` for I/O, `soe_call_*` for unbound callees and direct calls for bound ones;
- every register and flag the asm leaves (`soe_nz16`, `soe_carry`).

What stays human (or agent) work is what makes it C and not a transcript: names from the knowledge entries and
`soe_ram.h`, structs and enums, conditions folded into `if`/loops (skill `c-style`). A draft is never committed as it
comes out. It is a start that passes `check-marks.mts` and G1 before the naming pass. Measure: the time per routine of the
first batch with drafts, against the last batch without.

### 5.2 Sketches: rewrite from the asm

The 314 sketches carry names and intent, but they have been wrong before. `window_tilemap_buffer_init` dropped a carry
and ran 0 rows where the ROM runs 65,536, and the old `spc700_ipl_stream_uploader` sent the wrong widths. Read them for
names and write the C from the asm. 135 files still use `soe_regs`: convert one when its routine is bound, never as a
pass of its own.

### 5.3 Names before C

235 open routines are `sub_`. A `re-curator` pass over a batch before the C is written gives the C its names and the
knowledge entries their facts (AGENTS.md rule 2). Naming is cheaper than renaming bound C.

### 5.4 Parallel authors, serial proof

Writing C and running G1 can proceed in parallel: one agent per subsystem (persona `decomp-curator`), each in its own
worktree, at most 4 jobs on the machine. The recomp proof is serial: one batch per regen, all authors' files together,
bisected on a desync.

## 6. What may stay ROM code

Every exception has a reason in the recomp's bug table, not here:

- **Interrupt landings in a C-only build** (c-port §4.5): L1 does not need them, since generated code is the fallback.
- **The first five instructions of `reset_handler`** (`$80:8000`): emulation mode, which the C model has no word for.
- **Jumps through RAM** (the `$80:84BE` hook, the IRQ vector): the C hands over at the jump and the target is C again.
- **Code never recorded.** The CDL library is a lower bound: banks `$93`, `$96`, `$9A` and about 80 named entries were
  never seen running. They enter the census when a recording runs them.

## 7. The batch, step by step

| Step | Where | Command |
|---|---|---|
| Pick 20-30 | here | `node tools/c-to-rom/census.mts --ready 50` (or `--top`), one subsystem per batch where possible |
| Name | here | knowledge entries for the `sub_` routines (skill `game-knowledge`) |
| Write | here | `reconstructed-c/<bank>/<addr>_<name>.c` (skills `c-style`, `code-vfs` §4) |
| Static | here | `node tools/c-to-rom/manifest.mts --summary` (0 blockers), `check-marks.mts <names>` |
| G1 + walk | here | `npm run c-to-rom:g1 -- <names>`, `node tools/c-to-rom/walk-check.mts <names>` |
| Commit | here | the release ritual, with the census numbers in the message |
| Bind | recomp | names into `recomp/bindings.txt`, `node tools/import.mts --from <this checkout>`, regen, build |
| Prove | recomp | `bindings-proof.mts bisect` on 01, 02, 05-07 (`--jobs 3`), then `mutate` per new row |
| Record | recomp | rows in `docs/progress-internal.md` "Bound C", shares in `docs/progress.md` |

A batch that does not sync is bisected. The wrong row goes back to G1 and walk-check with the replay's entry state, and
the rest of the batch is bound. The fault and its fix go into the tracker table ([../todo/c-bindings-manifest.md](../todo/c-bindings-manifest.md)).

## 8. Risks

| Risk | Guard |
|---|---|
| Speed pressure turns C into transcripts | it did, on purpose (Q6): a draft says so in its header, and `c-style` applies when one is rewritten |
| A wrong row that no replay reaches stays wrong | G1 states from the route that reaches it (wave 4); a binding unproven on a replay is marked so |
| Marks the walk misreads | `walk-check.mts --explain` before every batch (skill `c-style`, "Marks") |
| Preserve-not-improve slips in the rewrite | AGENTS.md rule 11; the asm, not the sketch, is the source |
| Heat and shared machine | `npm run govern`, `--jobs 3-4`, one regen per batch, never replay 03 |
| Counting the wrong thing | census for order only; M1 and M2 from the recomp's runs |

## 9. Questions for the owner

Beside c-port Q1-Q5 (Q5, local-replay proof, decides wave 4):

- **Q6:** may a draft generator (§5.1) write the mechanical part of the C, with the naming pass mandatory before commit?
  Answered 2026-12-24: yes, and without the naming pass ("exact, not pretty").
- **Q7:** for M2, does the census (all recordings) stand in for the replays' share until a recording reaches the code?
