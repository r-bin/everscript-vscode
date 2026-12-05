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
  at boot).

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

## State in the recomp (2026-12-06, v0.501.1): all bound, replay 01 not in sync yet

Recomp branch `c-binding` (commit 2c5c708, WIP, not on its `develop`): `recomp/bindings.txt` names **302 generic rows**
(all 321 minus the 19 a hand-written helper already binds; its `tools/bindings.mts` now refuses those). 70 new loops
are parked at `bound=999999`. Regen and build pass; **replay 01 differs at key 1500** (last good 1440). The bisect was
stopped before it named a culprit. Progress and the open steps: recomp `docs/progress-internal.md`, "All 321 manifest
rows"; bugs: its `docs/bugs-and-todos.md` §2 (2026-12-06).

Fixed here on the way (v0.501.1):
- `recomp-seeds.ts`: no `func <x>_body` seed where a func is seeded already (`anim_vm_tick`'s body is the entry of
  `entity_anim_frame_advance_step`; the duplicate stopped the regen).
- `wram_game_state_dma_zero_fill`: its `STZ $2F28` runs under DB `$80` (unmapped, so `$7E:2F28` is never cleared:
  knowledge entry); the C writes it through `soe_io_write16`, G1 passes. The manifest now blocks any `sdb` row with a
  fixed DB-relative operand in `$2000-$7FFF` that the C does not reach through `soe_io_*`.
- `soe.h`: `soe_block_move` tells the recomp's cost walk A/X/Y (`soe_cost_move`, SOE_COST only; the ROM build is
  unchanged).

To continue: in the recomp's `c-binding/` worktree, import from this checkout, `tools/regen.sh`, build, then
`bindings-proof.mts bisect <rom> --jobs 4` (the main worktree is back on `develop`, but its `build/` and `src/gen`
are still the WIP build: regen there before ctest on `develop`).

## Next: bind and prove in the recomp

1. `npm run recomp` (writes the manifest), recomp `tools/import.mts`. **The import changes some of the 117 bound
   rows**: bounds shrink where tail code is now the ROM's, BRK ends a path, and DMA-style rows move from `wdb` to
   `sdb`. Replay 01 again before adding anything.
2. Add names to `recomp/bindings.txt` in small groups, regen, build, replay 01, `tools/compare/bindings-proof.mts
   bisect|mutate`. Loops need `bound=` from `SOE_HLE_MEASURE=1`.
3. Prove first what is new in the glue: `entity_linked_list_validate_entity`, `companion_breadcrumb_fifo_delete_node`
   (STP), `sub_90D6FB` (8-bit X), a tail such as `sub_8FAEEA`, an `sdb` row such as
   `calc_visible_tilemap_bounds_from_scroll`, and `spc700_ipl_stream_uploader`.
