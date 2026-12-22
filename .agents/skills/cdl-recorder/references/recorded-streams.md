# What the CDL records

Part of the `cdl-recorder` skill.

| Recorded | Where | Notes |
|---|---|---|
| code/data per ROM byte, opcode head, M/X seen (both widths → conflict) | `rom.cdl`, `rom.ext` | |
| edges: call, jump, taken branch, indirect, interrupt, **FLOW_RETURN** (0x20) | `edges.bin` | FLOW_RETURN = return to an address the code pushed or adjusted |
| (PC, effective address, R/W, width, pointer, DMA) | `xrefs.bin` | capped at 128 addresses per (PC, space), then a bulk range in `pcstats` |
| HDMA table starts | `xrefs.bin` from PC 0 | labelled `hdma_*`; table bytes get `EXT_HDMA` |
| values written per WRAM byte | `wram-values.bin` | includes `$2180` writes and DMA into WRAM |
| WRAM R/W/width/exec/script/pointer/DMA per byte | `wram.flags` | `WF_POINTER` also for pointer fetches of `(dp),Y` etc. |
| script instruction → WRAM it touched | `script-xrefs.bin` | SoE interpreter fetch found by byte pattern |
| hit counts | `rom-hits.bin`, `wram-hits.bin` | summed deltas |
| return outcomes per (entry, return instr, entry M/X, exit M/X) | `rets.bin` | NORMAL / MODIFIED (adjusted return address) / DROPPED (call site never returned to) / INTERRUPT |
| DB and D per instruction, Y at pointer sites | `regs.bin` | change-filtered per ROM byte; ≤32 values per (PC, kind) |
| pointer behind `(dp)`, `(dp,X)`, `(dp),Y`, `[dp]`, `[dp],Y`, `(sr,S),Y` | `bases.bin` | read before the instruction runs; ≤32 per PC |
| code executed from WRAM: bytes + seen/changed | `wram-code.bin`, `wram-code.state` | |
| SPC700: exec / operand / read / write per ARAM byte | `aram.cdl` | operands = bytes between two sequential opcode fetches |
| **bus form** per ROM byte: low nibble = forms it was executed through, high nibble = read through (1 `$C0-$FF`, 2 `$80-$BF`, 4 `$00-$3F`, 8 `$40-$7D`) | `bus.cdl` (`cdl-bus.c`) | `rom.cdl`/xrefs keep only the ROM offset, so the mirror used is lost without this. OR-merged |
| instruction → lowest/highest bus address it read per form (data reads, DMA sources) | `bus-sites.bin` | CPU vector fetches (`$00:FFE0-FFFF` when an interrupt is taken) are recorded under pc 0, not under the interrupted instruction |
| values the CPU wrote to I/O registers (`$2100-$21FF` incl. SPC ports `$2140-$2143`, `$4200-$437F` incl. DMA channels): 256-bit bitmap per register | `io-values.bin` (`cdl-values.c`, `library-values.ts`) | not DMA-driven writes; the SPC upload makes `$2140` show all 256 values |
| SRAM bytes read / written (byte or word) | `sram-flags.bin` | what an SA-1 port must map to BW-RAM; the boot reads ~3300 bytes |
| 16-bit WRAM stores: min, max, and the sorted value list while there are at most 16 distinct values (else "more"), in two sets: 0 natural, 1 within 600 frames after a movie memory write (cheat, menu toggle) | `word-ranges.bin` (10.5 MB, fixed) | merge is commutative/associative/idempotent; headless replay picks the set (`cdlSetValueSet`), the live recorder always records set 0; byte values stay in `wram-values.bin` |
| master cycles per opcode head (gap to the next instruction, incl. DMA/interrupt stalls) | `rom-cycles.bin` (`cdl-count.c`) | summed deltas like hit counts; the scanline wrap is corrected with `H_Max`; idle loops (wait for NMI) dominate, leave them out of any analysis |

**Shadow call stack** (`cdl-flow.c`): calls and interrupts push (entry, expected return, call
site, S after the push). A return is matched **by S**: top frame → normal (or MODIFIED if the
target differs); deeper frame → the frames above are DROPPED; below every frame → a return
through a pushed address (FLOW_RETURN edge, target marked JUMP_TARGET). TCS/TXS do not reset it;
an RTS with S above every frame does (stack switch).

**Still not recorded:** per-value counts, read values,
SPC700 DSP / BRR sample origins, SA-1 / coprocessor buses (snes9x2005's SA-1 core is separate and
unhooked). Cycles are per instruction and not split by caller; `functions.json` sums them per function. HDMA hooks are not exercised on SoE (it uses general DMA
in every sampled frame); they are verified only by code review.

**Recording overhead** (headless, 3000 SoE frames): 900 ms off, 1260 ms with the v0.172 recorder,
1410 ms with everything above. The SPC fast path is inline in `cdl.h`; keep new per-instruction
work behind a "seen lately" or "already marked" check.
