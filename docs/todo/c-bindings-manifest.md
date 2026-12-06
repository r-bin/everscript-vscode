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

## State in the recomp (2026-12-06, v0.502.1): all bound, 248 run as C, replays in sync

All 321 rows are bound in the recomp (19 hand-written helpers, 302 generic rows). With all of them on: ctest 9/9
(replays 01 and 02, plain and widescreen), replay 01 in sync with MesenCE itself, no row past its bound. Not run:
`bindings-proof.mts mutate` for the new rows. Per row (`run-stats.mts --stats` on 01 and 02):

| | Rows |
|---|---|
| C ran on 01 or 02 | 248 |
| parked again (`bound=999999`): breaks 01 or 02 when admitted, to diagnose (the key is in `recomp/bindings.txt`) | 12 |
| parked: a loop 01 and 02 never run to the end in C (no measured bound) | 26 |
| declined on every entry by the DB gate (`wdb`, entered with DB `$80`) | 12 |
| never entered on 01 or 02 | 4 |

The 12 to diagnose: `companion_dog_sniff_and_forage_timer_tick`, `spc700_ipl_stream_uploader`, `apu_wait_ready_timeout`,
`memory_block_copy_indirect_words`, `load_up_to_7_tile_families_from_map_palette`, `entity_collision_check`,
`entity_linked_list_validate_entity`, `sub_8FAB0B`, `calc_visible_tilemap_bounds_from_scroll`,
`room_tilemap_camera_scroll_seam_update`, `dialogue_window_arrow_cursor_draw`, `companion_waypoint_raycast_probe`.

Fixed here (v0.502.1; bugs: recomp `docs/bugs-and-todos.md` §2, 2026-12-06), all G1-passing:
- marks: `projectile_entity_slot_allocate_and_init` (`$DC45` only on the taken BCC; `$06` read again after each call as
  the asm does), `enemy_attack_reach_test` (`$DA0C`: two BCS share `$DA48`), `companion_waypoint_raycast_probe` (no mark
  after the `$9EC0` RTL), `entity_linked_list_validate_entity` (marks in loop order, the trap is BRK).
- registers at a call: `ai_wander_step` (the carry of `CMP #5` / `CMP $0B19` reaches the RNG's ROL; A and N Z of
  `LDA #4/#5`; `ABS16` for DB-relative operands), `script_spawn_room_enter_script` (DB `$7E` and A at the JSL, as the
  asm's own `PLB` sets them).
- `manifest.mts`: `ownDb`: a routine that sets DB itself at the entry (`PHB; PEA; PLB; PLB` or `PHB; PHK; PLB`) and gives
  it back only right before its return needs no DB gate, when its C switches `r->db` too (or reads nothing through DB).
  7 rows lost the gate. Unit test: `tests/tools/c-to-rom-manifest.test.mts`.
- G1 gap (docs/reverse-engineering/c-to-rom.md, G1): it fuzzes no routine that calls ROM code.

Fixed in the recomp glue (`soe_cost.c`): loads from memory leave a guess for indexed operands whose base is a system
bank's low half; `[dp],y` adds Y; `JSR (abs,x)` as a call site; BRK and COP hand over like STP.

## Next

1. Diagnose the 12 parked rows: `SOE_HLE_ONLY=<row>` on the replay that breaks, compare against MesenCE for the bytes,
   `SOE_HLE_LOG=1`, then the asm's paths against the C's marks and registers at each call.
2. The 12 DB-declined rows: their C must follow `r->db` through every DB-relative operand (`ABS*`, a callee's DB) before
   a gate for DB `$80` can admit them.
3. A replay that reaches the 26 unmeasured loops and the 4 never-entered rows (shops, menus, saves, Mode 7).
4. `bindings-proof.mts mutate` on 01 and 02 for every row that runs.
5. Measure mode (`SOE_HLE_MEASURE=1`, all rows) runs replay 01 into data at `$90:BB80` after key ~7600, from rows of
   both halves of the parked set together; exact runs never do.
