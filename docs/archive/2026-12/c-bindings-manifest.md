> Archived 2026-12-25. Live version: docs/recomp/c-strategy.md. Reason: finished; every binding is bindable and bound.

# C bindings to 100 %: every SOE_BIND bindable by the recomp

Goal (owner, 2026-12-05): every binding in `reconstructed-c/` has no blocker in the bindings manifest
(`node tools/c-to-rom/manifest.mts --summary`), so the SecretOfEvermoreRecomp can bind it from one line in its
`recomp/bindings.txt`. Binding and proving there (regen, replay 01, `bindings-proof.mts bisect|mutate`) is the next
step, not part of this goal.

## State (2026-12-06, v0.501.0): done, 321 / 321

| | Bindable | Blocked |
|---|---|---|
| v0.499.0 | 129 / 321 | 192 |
| v0.500.0 | 206 / 321 | 115 |
| v0.501.0 | **321 / 321** | 0 |

How each file was checked:
- **Marks only** (the host object code without `SOE_COST` is identical to before: clang -O2, objdump): no G1 needed.
- **Code changed** (I/O through `soe_io_*`, restructured branches, calls to a callee's `_bind`): G1, 80 bindings, all
  pass except `combat_weapon_charge_attack_hit_detection` (below).
- **Ratings** updated for every touched file (`rate-files.mts --update <name>`, one name per run).

**What is not proven yet:** the marks themselves. G1 runs the ROM build, where marks are no-ops; only a recomp replay
shows a wrong mark (a mark not reached aborts; a branch taken wrongly is a desync). `check-marks.mts` only proves each
target has a mark somewhere.

## Known problems

- **`combat_weapon_charge_attack_hit_detection` fails G1** (A at return: `$8813` vs `$0090`), as it did before this
  work: its C does not leave A and X as the asm does on any path, and its ADCs of `$4216` ignore the carry. Fix before
  the recomp binds it.
- **`spc700_ipl_stream_uploader` was rewritten from the asm** (the old C sent the wrong counter and port widths). G1
  cannot run it: it waits on the SPC700, which the G1 harness does not emulate (even the vanilla routine never
  returns there). Marked `G1-UNTESTABLE` in the file; rate-files then claims no parity. Prove it in a replay (it runs
  at boot): admitted in the recomp (2026-12-06) it parts replay 01 at key 360, so it is parked again.

## What changed in the tools (everscript)

- `manifest.mts` / `check-marks.mts`: marks count from the file, its local headers and every file whose C it calls
  (`<name>_bind`, shared helpers); the walk stops at BRK, COP and STP and at code the C hands to the ROM through
  `soe_call_*`; `soe_call_rom` and `0x...UL` targets are read; a `soe_call_*` target the asm neither calls, jumps
  to nor runs into is a blocker. 8-bit X and STP are no longer blockers.
- **`sdb`**, a new manifest field: the asm names I/O registers DB-relative (`STA $2116`) and the C reaches them through
  `soe_io_*`, so it runs only with DB in a system bank. With DB $7E those operands are WRAM, which the old `wdb` gate
  (DB $7E/$7F only) would have given the C. A C that keeps `ABS16` for them stays under `wdb`.
- `g1.mts`: I/O writes compare by register, not by bank ($80:4202 and $00:4202 are one register).
- `rate-files.mts`: `G1-UNTESTABLE: <why>` in a file makes the rating say so instead of claiming parity.

## What changed in the recomp glue (local commits on its develop, not pushed)

- The generic helper takes `x8` (entry X width) and `sdb` (DB must be a system bank) columns.
- `soe_stp`: charges the walk to the asm's STP and hands over to the ROM there (the CPU stops as on hardware).
- A `soe_call_*` the asm reaches by JMP, JML, BRA, BRL or by falling into it is a tail: charged, then the ROM code at
  the target finishes the routine (`soe_cost_call` frame 0).
- `soe_multiply` inside the generic helper is the asm's two timed I/O accesses; the hand-written raycast helper keeps
  the old path.
- Built; **no replay run**. The 117 rows bound today keep their behaviour until the next import.

## State in the recomp (2026-12-08, v0.528.0): 288 of 302 generic rows run as C, replays in sync

All 321 rows are bound (19 hand-written helpers, 302 generic rows). With all of them on, replays 01 and 02 stay in sync
with their references. Per generic row (`run-stats.mts --stats` on 01 and 02):

| | Rows |
|---|---|
| ran whole in C | 213 |
| started in C, handed over to compiled ROM code at a call (the callee met the slice's refresh-stop deadline) | 75 |
| declined by the DB gate: SRAM checksums with DB `$30` (`sram_compute_checksum`, `sram_verify_all_save_slots`, `sub_8DB481`), `sub_9099CE` (DB `$8E`, Y stepped in a loop) | 4 |
| longer than a frame: `spc700_ipl_stream_uploader`, `apu_wait_ready_timeout` (APU waits), `window_tilemap_buffer_init` | 3 |
| never entered on 01 or 02: `sub_90D342`, `sub_80B151`, `format_32bit_integer_to_decimal_ascii`, `sub_8E9B16`, `ring_close`, `mode7_flight_sprite_render`, `anim_select_attack_tier3` | 7 |

What it took (2026-12-07/08; bugs: recomp `docs/bugs-and-todos.md`, 2026-12-07):
- The 12 parked rows: bounds measured on the master clock (the old "longest" counted only the walk after the last I/O or
  call), refreshes paid before each I/O and call (`soe_frame_driver_settle_refresh`), marks fixed where the walk misread
  them (joins, a fall-in loop head, a stale mark) and `SOE_PUSH` for the raycast's `PHX; PHY`.
- G1w, `tools/c-to-rom/walk-check.mts`: replays the recomp's walk over the ROM's path on G1's states; 266 marked rows pass
  (`--fuzz 2`). Fuzzed states G1 skips, and those whose random index reaches I/O no real state reaches, are skipped.
- The DB gate (`manifest.mts`): `abs,X`/`abs,Y` on a base below `$2000` is the same memory under every system bank; a
  callee that sets its own DB, and ROM code the called C hands over (`soe_call_*`), no longer gate the caller; the
  called C's `soe_io_*` counts; `y_ptr_span`: a Y pointer nothing changes is gated at run time (Y + span ≤ `$2000`); a
  fixed unmapped address reached through `soe_io_*` makes the row system-bank only (`screen_shake_init_*`, whose
  `STZ $2417` under DB `$90` is a dead write). `db_risky` lists what keeps a row gated.
- The recomp's walk charges an 8-bit index's page cross from the known index instead of stopping.

## Local replays find wrong rows (2026-12-08, v0.530.0)

The committed replays 01 and 02 never open a ring menu, cast alchemy or fight raptors, and G1's states come from the
same no-input run, so a row they do not reach was never checked at all. The recomp's local recordings (`05`-`07`,
MesenCE references recorded beside them, CRCs only, not committed) do reach them. `bindings-proof.mts bisect` on them
named four wrong rows; all four are fixed, and 05, 06 and 07 now stay identical to MesenCE with all 302 rows on:

| Row | Fault | Fix |
|---|---|---|
| `ring_close` | the asm's `LDA $0B1F; TCS; PLY` (back onto the stack the ring menu saved) was a plain `Y = $0B1F`; A at the RTL `$4000`, not 0 | `soe_tcs` (soe.h, runtime.s): the recomp's walk moves S, the ROM build hands the rest to the ROM bytes |
| `alchemy_all_slots_frame_tick` | DB left at `$7E` after a slot ran; the asm's `PLB` restores the caller's | restore the entry DB |
| `combat_attacker_attribution_bind` | the `PHA` of a loaded value had no `SOE_PUSH`: the stack byte below S stayed stale | `SOE_PUSH(0xC197, ...)` |
| `entity_anim_set_walk` | the C is right; its `RTL` returns from `ai_wander` (`ai_keep_going` drops its own JSR frame), and the recomp's helper returned to the host caller | recomp glue: a return whose frame is not provably the host call's goes to the ROM's own `RTL` |

Also: `apu_wait_ready_timeout` always set the carry; on the timeout path it is the last `CMP $2142`'s (fixed, row still
parked). Coverage with the local replays: 290 of 302 rows run as C (288 on 01+02 alone).

## Loops bound per pass (2026-12-08, v0.532.0-v0.533.0)

`SOE_AT_LOOP(pc, r)` (soe.h) marks a loop head where the recomp may stop the C and hand the loop to the ROM, so a row's
bound is per pass, not per run. The C at that head must hold the asm's registers exactly. Rewritten for it:
`apu_wait_ready_timeout` (`$81E4`, X counts down from 0), `spc700_ipl_stream_uploader` (its five APU waits: `$8087`,
`$80E8`, `$80FF` and, inside the block streamer, `$81B9`, `$81C6`; parked since 2026-12-06: replay 01 differed) and
`window_tilemap_buffer_init` (`$AF45`; the C was also wrong:
it kept only the low bytes of the multiplier factors, dropped the carry from `$02` into `$04`, and ran no rows for a
count of 0 where the ROM runs 65,536). The latter waits for the NMI between chunks, so G1 cannot run it
(`G1-UNTESTABLE`); its proof is the replays (01, 02, 05, 06, 07 identical to MesenCE). The knowledge entry and the ROM
map no longer split it into a padding block at `$AF81` and CDL subroutines at `$AF96` and `$AFBD`.
Neither the uploader nor the window routine can run in G1 (APU, NMI): the replays are their proof.
`manifest.mts` and `walk-check.mts` read `SOE_AT_LOOP` as a mark. Coverage: 294 of 302 rows run as C.

## DB gates in the C (2026-12-08, v0.534.0)

`SOE_DB_GATE(name) { ... }` (soe.h) is a row's own proof that a DB outside `$7E/$7F` keeps its DB-relative accesses in
WRAM, ROM or save RAM; the manifest flags it (`db_gate`) and the recomp asks it at the entry before declining on DB
(its `soe_bus` now serves save RAM, `$20-$3F/$A0-$BF:$6000-$7FFF`). Four rows use it: `sram_compute_checksum` and
`sub_8DB481` (X .. X + Y in WRAM or save RAM), `sram_verify_all_save_slots` (its reads run under the DB `$30` it sets)
and `sub_9099CE` (a ring buffer `[$2E, $30)` below `$2000`). The checksum loop is register-exact with `SOE_AT_LOOP` at
`$B481` (one verify was 439,374 clocks). G1 and walk-check give the C 64x the ROM's instructions on a fuzzed state (a
long byte loop with exact flags ran out of the fixed 4M). Coverage: **298 of 302** rows run as C on 01, 02, 05, 06, 07.
`sub_80B151` (strcpy's copy loop, entered at `$B151` by the ROM's `BNE`) followed in v0.536.0: register-exact with
`SOE_AT_LOOP` at `$B150`, bound 200 a character; it runs on 07. **299 of 302**; left: the 3 rows no replay enters.

## The entity pass and the follower (2026-12-08, v0.544.0)

Five routines from the asm, all G1 (real and fuzzed states) and walk-check: `companion_breadcrumb_advance_step`
(`$8F:9967-$9AC5`, `SOE_AT_LOOP` per pass), `companion_follow_step_task` (`$8F:9AC6-$9C14`, was `sub_8F9AC6`),
`entity_gravity_and_ground_contact_tick` (`$8F:CC1E-$CD4C`: the tick front, its AI dispatch a tail through
`JMP ($CBE0,x)`), `entity_physics_and_gravity_tick` (`$8F:AFAE-$B08F`, the field's entity pass, `SOE_AT_LOOP` per
entity) and `dog_foraging_ingredient_node_spawn_dice_roll` (`$8F:DDBB`, the respawner). Census M2 73.2 % → 82.5 %.

| Found | Fix |
|---|---|
| The recomp's walk had no `JMP (abs,x)` tail (`soe_cost_call`: "call not reached") | recomp `src/soe_cost.c`: as `JSR (abs,x)`, the C names the entry; `SOE_LOAD` for the index's load |
| `$8F:9E49` pushes Y (`PHY`); a Y the caller loaded is unknown to the walk ("UNKNOWN PUSH") | `SOE_LOAD(0x9979, a)` in the caller, whose `TAY` makes it known |
| A pass with node deletes took 47,686 clocks | `SOE_AT_LOOP` at the loop head: 4,556 a pass |
| The respawner `$8F:DDBB` is the recomp's widescreen hook (`HleSpawner`) | not in `bindings.txt`; the entity pass calls it through the ROM (`soe_call_rtl`), so the hook still runs |
| G1's marks image no longer fitted in banks `$F8-$FB` | `build.mts`: banks `$F8-$FF` |
| G1 fuzz: a junk behaviour sent the ROM through an `RTI` | G1 and walk-check skip fuzzed runs that execute an `RTI` (no interrupts in the harness) |
| G1's mutation picked code the routine tails into (`$8F:9AC6` → `$9937`) | mutations take the routine's own code (from the entry on) first |

Recomp: 01 and 02 in sync, C share on 01 59.77 % → 61.90 %; mutations caught for the breadcrumb and the tick (key
420); the entity pass hands over at a ROM call on every run (no whole-run proof). `anim_vm_tick` bound 400 → 660 (434 on
01). `companion_follow_step_task` is bound C here, not yet listed in the recomp (needs a regen).

## The follower, the camera, the projectiles, the HUD (2026-12-09, v0.548.0)

Ten routines from the asm, all G1 (real and fuzzed states) and walk-check:

- `companion_neighbor_cell_collision_test` (`$8F:9EC3`): the map edge, then one line-stepper step from `$9F14`.
- `companion_waypoint_prune_and_steer` (`$8F:9C24-$9D8B`, with ROM tails `$9DA6` and `$AB92`).
- `entity_screen_tile_projection` (`$90:9561`): really a point-against-solid-shape probe.
- `projectile_pool_update` (`$90:DE5E`).
- `entity_shadow_oam_sprite_render` (`$90:DB9E`): really the projectile sprite pass.
- `hud_compass_needle_update` (`$90:98FA`): really the BG tilemap streamer.
- `camera_viewport_overworld_scroll_and_clamp` (`$90:9E93`, running on through `$9F21`).
- `companion_dog_ingredient_dig_find_trigger` (`$8F:DCD0`): really the Dog's roam target.
- `field_cutscene_dialogue_sound_cleanup` (`$8F:89A3`): really the HUD's frame step.
- `companion_follow_step_task` (`$8F:9AC6`), now listed in the recomp.

Three wrong sketches were removed: `8F9EA3_companion_steering.c`, `909E93_camera_viewport_scroll.c` and
`909F21_camera_smooth_tracking.c`. Census M2 went from 82.5 % to 87.0 %.

| Found | Fix |
|---|---|
| G1's trampoline check found no return behind `JMP ($A3E8,x)` | `build.mts`: the return check (only that one) follows a `JMP (abs,x)` table while its words point at recorded code (`walk(..., tables)`); following tables everywhere made the manifest want marks in other routines |
| A loop head inside the 4-byte trampoline (`$90:DE61`) | `build.mts`: allowed when the branch is the routine's own and its C hands nothing back into its body (`soe_call_*` into its own code); the C runs the whole loop |
| walk-check fuzzed entries a file's `SOE_FUZZ_A` excludes | walk-check applies `SOE_FUZZ_A` as G1 does |
| A tail into bound C (`JMP $99FB`) reached I/O the manifest counted against the caller | `manifest.mts`: `soe_io_*` counted over the C the file calls too |
| `LDA $3BFF,x` with X = `$CF79` reads `$7F:0B78`; `ABS16(r, (uint16_t)(base + x))` wrapped in the bank | `ABSI16(r, base, x)` (c-style skill); only fuzzed states showed it |
| A real state whose ROM never returns in the harness (`$80:8650` waits on the NMI) failed G1 | G1 skips such real states and reports them ("+1 the ROM waits on the NMI"); walk-check already did |
| `$9F21` and `$8F:8AE4` end with a PLB of their caller's PHB; a binding has no S | bound through their caller (`$90:9E93`; `$8F:8A72` next) |
| `$90:9561` desynced replay 01 at key 3900 with G1 and walk-check clean: `ADC $97D5,x; TAY; LDA $0000,y` reads ROM, but the walk had lost A, so it priced the read at `$90:0000` (WRAM mirror), 8 clocks a call | the recomp's walk takes `SOE_LOAD` at an ALU instruction as A after it; the C names its four ADCs (`soe.h`, c-style skill) |

In the recomp (local commit, not pushed): all ten listed, bounds from replay 01 x1.5; 01 and 02 in sync; C share
61.90 → 75.35 % on 01, native 99.91 %. Mutation caught for seven (`projectile_pool_update` only on 02);
`entity_shadow_oam_sprite_render` and `field_cutscene_dialogue_sound_cleanup` are not caught on either replay (no
projectile on screen; the HUD step rewrites the same values), and `companion_follow_step_task` always hands over at a
ROM call.

`mode7_flight_heading_yaw_rotation_matrix_calc` (`$80:D934`) is written but not checked: no run reaches the Mode 7
flight under snes9x (G1 has no state from the reference or the local 7-hour .evsmv), and the recomp's
`i08-mode7-from-state` desyncs with no binding. It needs a headless route to the flight (c-strategy wave 4).

## 83 more routines, and the tools for rows no no-input run reaches (2026-12-24, branch `c-bindings`)

437 bindings in the manifest, none with a blocker; all but one (`$80:D934`) are bound in the recomp, 416 as generic rows. In sync
there on replays 01 and 02 against MesenCE, and on 03 and 04 against the recomp's own run without C (its
progress-internal.md, "Two batches on real states").

- **States.** G1's no-input run enters none of the menus, fights or effects. The recomp now writes real entry states of any
  routine from a replay in sync (`tools/compare/probes/capture-states.mts`), in G1's format: 74 of the 83 routines ran on 04.
- **`SOE_FUZZ_WRAM(0xADDR, bytes)`** in a file's comment: the random states of G1 and walk-check also vary that WRAM. The flight's
  routines have no register inputs; without it every fuzzed state took the same path.
- **`LDA #x; PHA; RTS`** (`$8C:98C9`, the LZSS decoder): `disasm.mts` and `walk-check.mts` take it as the jump to x + 1 it is.
- **A tail in `JML`** (`build.mts`): the routine returns the way its target does.
- **A marked jump target** (`walk-check.mts`): `SOE_AT(x); soe_call_*(x)` is a tail at once, as the recomp's walk now takes it.
- G1's step limit for real states is 64x the ROM's, at least 3 million: the compiled C of a decompressor is that much slower.

Left out: 1- to 4-byte routines (G1's trampoline needs 4 bytes, and a C for one instruction gains nothing: count them as pieces of
their callers), `$8C:F121` and `$8F:D6CE` (they return for their caller), `$90:8115`. `freeze_dog` (`$8C:DB20`) has no state on any
replay; the scripted flight's moving leg (`$80:C308`, `$80:DB36`, `$80:DB8D`) has no recording and is checked on random states only.

Seven knowledge entries said something else than the code does and are corrected: `$80:C308`, `$80:C35E`, `$80:D113` (its end),
`$80:DB36`, `$80:DBB3`, `$80:DEC4`, `$90:8C75`. The names stay.

## Everything recorded is in C (2026-12-24, branch `c-bindings`)

1,144 bindings in the manifest, none with a blocker, all bound in the recomp: 1,128 generic rows and 16 bound by hand. With the pieces inside them
that is every one of the 1,448 recorded routines (the first five instructions of `reset_handler` excepted). How, and what it costs in
readability: [../recomp/c-strategy.md](../../recomp/c-strategy.md) §2.

- **Generated.** 707 files by `draft.mts`, and 121 bodies in 105 files that were written by hand before. None of them went through G1, walk-check or
  the ratings: the C of a draft follows the asm's stack, which the ROM image has not. The recomp's `bind-check.mts` is their proof.
- **`any_db`, `any_mx`** (manifest): a draft follows DB in every operand and needs no gate; a routine that begins with `REP #$30` takes any
  widths. Before, 49 rows were bound and never ran, because the menus call them with DB `$80`.
- **`Drafter.HOOKED`** (`draft.mts`): seven entries where a mod of the recomp decides (sleep, aggro and spawn of the widescreen mode, the
  field tick, the run step). C calls them through the recomp, never directly, or the mod would not be asked.
- **`drafted`** (manifest): the recomp and `rate-files.mts` can tell the two kinds apart.

## Next

1. Make drafts readable, one at a time (`docs/reverse-engineering/c-to-rom.md` §10a); each proven again by `bind-check.mts`.
2. A replay that reaches what only the check has run (`<recomp>/docs/progress-internal.md`, "Every recorded routine in C").
3. `bindings-proof.mts mutate` on 01 and 02 for every row that runs.
