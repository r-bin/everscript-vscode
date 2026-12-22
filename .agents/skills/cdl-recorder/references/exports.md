# CDL export products and how they are derived

Part of the `cdl-recorder` skill.

The CDL tab's Exports run in workers (Asar/WRAM: `games/evermore/cdl/export-job.ts`; Bundle zip: `core/emulator/bundle-worker.ts`): seconds
and >1 GB froze the host. They read the library from disk (flushed first); every outcome answers the page (`cdlStatus`).

| File | Module | Derived from |
|---|---|---|
| `recomp/cfg/bankXX.cfg` | `recomp-seeds.ts`, `recomp-analysis.ts` | `func … entry_mx exit_mx`, `exit_mx_variant` / `exit_mx_set` from rets; `indirect_dispatch … idx:X` for `jmp/jsr (abs,X)` (count = highest table entry that is an observed target); `ptrtail` / `ptrcall` (PEA before) for `jmp (abs)` / `jml [abs]`; `rtsstack` for `pei ; rts`; `ram_routine` for unchanged WRAM code; comments for PHA/PEA+RTS dispatch, adjusted returns, never-returning callees |
| `tables.md`, `tables/tbl_*.asm`, `tables.json`, `tables.h` | `tables.ts`, `table-assets.ts` | indexed ROM reads. Asset only when dense (≥1 recorded index per 8 entries), no executed byte inside, no overlap, one bank; else comment only. Code operands into an asset become `tbl_X+$n` |
| `enums.asm`, `enums.json` | `enums.ts` | ram.asm classification; a state that feeds `asl / tax / jsr (abs,X)` maps each value to its handler |
| `structs.asm`, `structs.h`, `structs.json` | `structs.ts` | indexed absolute accesses, pointer bases + Y, D ≠ 0. Sets merge when they share ≥ half the smaller one and sit on the larger one's stride; byte-stride groups that overlap are dropped |
| `functions.json` | `functions.ts` | per function: entries, callers/callees, widths, DB/D, WRAM ranges, I/O by class, ROM data, pointer bases, SA-1 blockers (direct + through callees), `cycles`, `execForms` / `readForms` (mirrors used) |
| `bus.md`, `bus.json` | `bus-report.ts` | ExHiROM audit (bytes/instructions/edges through `$00-$3F`, `$40-$7D`), SA-1 audit (every form but `$C0-$FF`), bytes per file bank and form, top functions by cycles |
| `ram.asm` | `wram-export.ts` | every WRAM address, accessors, values, hit counts |
| `spc/aram.cdl` | `asar-export.ts` | ARAM coverage |
| `mesen/labels.mlb`, `mesen/rom.cdl` | `mesen-export.ts` | export comments + curated names (option `names`, `wramNames`), asset ranges (`assets`); formats in docs/reverse-engineering/formats.md §3 |

**Curated names** reach the export only through options (`exportAsar(lib, rom, dir, { names, wramNames, assets })`): the cdl domain may not import `src/games/evermore/localizations`. `tools/recomp/` (`npm run recomp`) collects them and runs export → asar → snesrecomp → `out/recomp/REPORT.md`. A name must be a valid Asar/C identifier; `buildIndex(lib, map, { names })` makes `labelName()` return it.

On SoE (headless, 6000 frames): 347 of 354 functions with exit widths, 32 indexed dispatch tables,
4 never-returning callees, 12 PHA/PEA+RTS dispatch sites (e.g. `8C:CB9C` with 12 targets; `8F:9821`
reached by "returns" from 8 places, a yield-like pattern), 26 table assets, 49 structs. Entity
records: `struct_7E3DE5`, stride `$8E`, 30+ slots seen through pointer bases; `$7E4E89` / `$7E4F37`
are two further records `$AE` apart (larger records, not on the `$8E` lattice).
