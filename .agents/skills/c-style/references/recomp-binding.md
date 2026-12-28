# What the recomp's binding needs

Part of the `c-style` skill.

The recomp runs this C on the host and charges it by walking the ROM's bytes between marks
(the SecretOfEvermoreRecomp repository: soe_cost.c, and game-rtl.md §4b of its docs). G1 runs the ROM build, where all of
this is a no-op, so a mistake here shows only as a replay desync:
- **Marks.** Literal only: `SOE_AT(0x9101)`, never `SOE_AT(target)` or `SOE_AT(c ? a : b)` (the manifest and
  check-marks read the source; write `if (big) SOE_AT(0x927A); else SOE_AT(0x919B);`). `SOE_AT` at the entry, at every branch target the C takes (a loop head on every pass), and on the
  fall-through of a branch when a later branch has the same target. An unmarked taken branch is walked as
  not taken; a mark the not-taken path also reaches (by falling in) makes the walk take the branch: put it on
  the taken path only. No mark after a path's RTL/RTS: the walk takes the code past it as the code it returns to. The last mark stays wanted: after a loop whose back branch targets it, mark the exit block before
  the next `soe_io_*` or `soe_call_*`, or the walk takes the loop again. A mark lives in one file only (the
  callee's, a shared helper's or a header's; the tools follow `_bind(`, helper calls and local headers); a second
  copy aborts the walk. A mark inside an expression keeps the ROM build identical: `c ? (SOE_AT(0x943A), v) : d`.
  Two traps that cost replays (2026-12-07): a join (`SBC; BPL j; DEC; EOR; j:` with one mark at `j` "either way"
  makes the walk take the BPL every time: mark the DEC when it runs), and a loop head the entry falls into, marked
  at the end of the body (the fall-in uses that mark up, the walk charges one pass too few: mark it at the top).
  `node tools/c-to-rom/walk-check.mts [name]` proves the marks: it replays the walk over the ROM's own path from G1's
  real and fuzzed entry states and names the first branch it takes differently (run it after G1).
  `check-marks.mts [name]` lists unmarked targets and joins statically, as questions, not verdicts.
- **A marks-only edit** needs no G1 when the host object code without `SOE_COST` is unchanged (clang -O2,
  objdump); anything else (I/O, restructuring) needs G1. Ratings: `rate-files.mts --update <one name>`.
- **Flags of a pull.** `PHB; PHK; PLB` written as `r->db = 0x80` must also set N and Z (`soe_nz8(r, r->db)`) when a
  call or `PHP` follows: the callee's `PHP` pushes them into the dead stack, which G1 does not compare and the replays
  do (format_32bit_integer_to_decimal_ascii, replay 05, 2026-12-09). The same for `PLA`/`PLX`/`PLY` into a register.
- **Pushes.** The walk writes what PHA/PHX/PHY/PHP leave below S (the replays hash it) when it knows the
  value; for a register the asm loaded or computed, say it: `SOE_PUSH(0xD57B, a)` before the next mark.
  **Loads.** An 8-bit index loaded from memory stops the walk at its next indexed read (the page cross needs the
  value): name it with `SOE_LOAD(0x916C, r->y)`, the load's PC and what it read, before the next mark
  (`80/809033_direct_sprite_draw_oam.c`, the tile cache's `LDY $7D51,x; SEP #$30; LDX $96A5,y`). An index computed
  by an ALU instruction (`ADC $97D5,x; TAY; LDA $0000,y`, Y in ROM) is lost too, and the read is priced at the base's
  region: `SOE_LOAD(0x95D3, r->y)` at the ADC names A after it (`90/909561_entity_screen_tile_projection.c`).
- **Long loops.** A loop that can outlast a frame (a wait on the APU, a DMA a row, a checksum over a save slot):
  `SOE_AT_LOOP(0xPC, r)` at its head, with A (both bytes), X, Y and P exactly the asm's there; the recomp may hand
  the loop to the ROM at that head. **DB gates.** A row the manifest gates on DB (`wdb`) may declare
  `SOE_DB_GATE(name) { ... }`: from the entry registers, whether every DB-relative access stays in WRAM, ROM or
  save RAM (`sram_compute_checksum` under DB `$30`, `sub_9099CE`'s ring under DB `$8E`). It only reads.
- **I/O.** `soe_io_read8/16` and `soe_io_write8/16`, not `IO8`/`IO16` or `ABS16(r, 0x4202)` (an lvalue cannot
  tell a read from a write on the host; the recomp times each at the asm's instruction), in the asm's order. A C
  using them for a DB-relative register (`STA $2116`) runs only with DB in a system bank (manifest `sdb`).
  The same holds through the direct page: after `LDA #$2100; TCD`, `STA $1B` is `soe_io_write8(0x211B, v)`, never
  `DP8(r, 0x1B)`, which reaches only memory and stops the game (8FC905, 2026-12-28; `draft.mts` does not do this).
- **Host-safe memory.** No raw `SOE_FAR` pointers. `ROM8/16` only for ROM: `$8E:000F,x` with X a WRAM
  record is WRAM through a mirror, so `LONG16`. `LDA $3BFF,x` is `ABSI16(r, 0x3BFF, x)`, never
  `ABS16(r, (uint16_t)(0x3BFF + x))`: the CPU carries into the next bank (`$7E:3BFF + $CF79` = `$7F:0B78`); only fuzzed
  states show it (`8F/8F9C24_companion_waypoint_prune_and_steer.c`).
- **Calls.** `soe_call_rtl/rts` with `r` as the asm's registers at the JSL/JSR (A, N Z C, DB too: the RNG rolls C
  in; a routine that sets DB with PLB sets `r->db`), and the C must have done exactly what the asm did before it: the ROM code may finish the routine from behind the call. A tail (JMP,
  BRA, JML or falling into the target) works too: the ROM code then finishes the routine, so nothing may follow
  the call in the C. When the target has bound C, calling its `<name>_bind(r)` is the alternative. A `JMP ($abs,x)`
  tail: call the table's target, `soe_call_rtl(0x8F0000u | LONG16(0x8F0000u | (table + x)), r)`, with the index
  load named by `SOE_LOAD` (`8F/8FCC1E_entity_gravity_and_ground_contact_tick.c`). A register the callee pushes
  (PHY of a loaded Y) needs a `SOE_LOAD` of its load too, or the replay reports an unknown push.
