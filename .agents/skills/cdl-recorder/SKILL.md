---
name: cdl-recorder
description: "Use when touching the Code/Data Logger: the recorder in the snes9x core, the per-ROM library, xrefs, the Asar/Mesen/recomp exports, the CDL tab, or analysis built on recorded data."
---

# Skill: CDL recorder, library and exports

Read first: `src/platform/cdl/README.md` (file map, invariants, allowed deps).
Usage: `docs/reverse-engineering/cdl-export-build-recomp.md`. Goal and status: `docs/reverse-engineering/asm-to-c-port.md` §10–11.
Design history: `docs/reverse-engineering/cdl-design-history.md` §9 (§1–8 are the original
proposal and differ from what was built).

**Goal of everything here:** collect what a static recompilation (snesrecomp), a later
decompilation (readable C) and an even later SA-1 port need, which static analysis alone
cannot know: real entry/exit widths, jump-table targets, data bank / direct page, which
bytes are tables, how WRAM is laid out, and what each function touches.

## 1. Pipeline

```text
core (WASM, per instruction / access)        webview (every 5 s)         host (Node)
  cdl.c        rom.cdl/ext, edges, xrefs, ─► cdl-view.ts drains only ──► library.ts + library-ext.ts merge
               pcstats, wvals, DMA/HDMA/$2180    changed chunks /           (memory) write at most once a minute
  cdl-wram.c   wflags, script-xrefs, WRAM code   new table entries          (pause too), at once on stop/close/quit
  cdl-count.c  hit counters (deltas)                                        ▼
  cdl-flow.c   shadow call stack -> rets       asar-export ─► banks/, tables/ (assets), ram/enums/structs.asm,
  cdl-regs.c   DB / D, pointer bases + Y                      functions.json, recomp/cfg (snesrecomp), spc/aram.cdl
  cdl-spc.c    SPC700 ARAM coverage
```

## 2. Hard rules

- **Off by default** and **paused = idle** (no tick, no drain, no write).
- **Never touch the disk per instruction.** Record into WASM memory; drain only dirty data.
- **Never lose a session silently.** A flush that fails puts `CDL NOT SAVED` over the screen (`emuAlert`) and
  retries; the page drains (to host memory) on blur / pagehide / Ctrl+W; deactivate flushes. Disk writes stay at
  one a minute (owner: spare the SSD; never write per drain or per pause); a page cut off from its host
  pauses itself (`session-watch.ts`, `page/05-host-watch.js`). A webview outlives its extension host and a
  restarted host never takes it back: v0.353.5 kept 1 h of a 5 h Windows session. A flush of a big library
  (2.2 M script xrefs, ~650 MB heap) blocks the host ~0.4 s on a Mac: keep flushes off the hot path.
- **A drained delta is kept until it is on disk.** The page cannot write files; it numbers each delta
  (session, seq), keeps it until the host's `cdlSaved` (sent only after the write that holds it), parks
  the kept ones in its IndexedDB when the host goes quiet (VS Code keeps one webview origin per extension
  view type: checked in its workbench code) and the next page hands them over (`cdlRescue`,
  `cdl/rescue.ts`, `page/06-cdl-rescue.js`). Deltas run ~2 MB per 5 s (changed 64 KB chunks resent
  whole), so a disk journal of them would write more than the minute's flush (~12 MB): park only on failure.
- **Every field merges commutatively and idempotently** (OR, min, max, set union), so libraries
  from different sessions or players merge to the same result in any order. A new field needs
  a merge rule before it ships. Exception: the hit and cycle counters (`romHits`, `wramHits`, `romCycles`)
  are summed, so a delta must be merged exactly once: `manifest.json` `delivered` holds each page
  session's last merged delta, written with it, and a rescued delta at or below it is skipped.
- **Hit counts are the one exception: they are summed** (user decision, v0.173.0: having counts
  matters more than idempotence). Correct only because the core drains them as **deltas**
  (`cdl-count.c` zeroes what it hands out). Never seed counts back, never merge library files into each other
  directly: go through a **recording bundle** (`cdl/bundle.ts`). There the summed streams (`rom-hits.bin`,
  `wram-hits.bin`, `rom-cycles.bin`) are one counter per install, max-merged per key; the import takes the
  importer's own install id (`importBundle(..., selfId)`), so own exports, restores and forwarded bundles are
  counted once. A new summed stream must join `SUMMED` there.
- **`wram-code.bin` keeps the first bytes seen**; a later session with different bytes only sets
  `CHANGED` in `wram-code.state`. Never emit a `ram_routine` for a CHANGED byte range.
- **New library files are optional.** Old libraries must load unchanged; bump nothing, add a file.
- **Export must rebuild byte-identically** (`asar --fix-checksum=off`). Known regions win over
  the CDL for their bytes. Branches always use a label. Table assets are known regions that
  `incsrc` their file, so an asset that is wrong only misnames bytes, never changes them.
- **`src/platform/snes/opcodes-65816.ts` is the single source for the opcode tables** (`CDL_OpInfo`, `CDL_OpFlow`,
  `CDL_OpPtr`). After editing it run `node tools/gen-cdl-optable.js`, then rebuild the core.
- **Every C hook sits behind `#if EVS_CDL`** (`-DEVS_CDL=0` strips them; `CDL_SPC_*` macros
  compile to nothing). CPU hooks check `cdl.active` (true only inside `S9xMainLoop`, so debugger
  reads are never recorded). SPC hooks check `cdl.enabled`: the APU catches up outside it.
- **The active APU is `spc700.c` + `apumem.h`**, not `apu_blargg.c` (`USE_BLARGG_APU` is not
  defined). Hooks in `apu_blargg.c` would be dead code.
- `rom.cdl` keeps the **Mesen-S / BizHawk bit layout** (CODE 01, DATA 02, JUMP 04, SUB 08,
  IDX8 10, ACC8 20). Everything else goes in `rom.ext` or a new file. `rom.ext` and `wram.flags`
  have no free bits left (0x80 = HDMA / DMA since v0.174.0).
- **snesrecomp directives must match its parser** (`recompiler/v2/cfg_loader.py`): `rtsstack` is
  only valid on a `PEI` site; `exit_mx` widths use 1 = 8-bit; `indirect_dispatch` counts are
  entries, not bytes. When there is no directive for a pattern, write a `#` comment instead.
- **`idx:X` counts are statically extended** (`staticTableCount`): the CDL only sees taken entries,
  and an under-counted table broke SoE's title sprites (`$8F:9F46`, 16 entries, 8 observed); only targets
  that ran count (a guessed one kept `$90:80D2` interpreted). Pointer forms (`ptrcall`, `ptrtail`, `rtsstack`) with observed-only targets make snesrecomp
  **skip** unknown handlers: treat them as risky. Recomp debugging: `SecretOfEvermoreRecomp docs/debugging.md` and `SecretOfEvermoreRecomp docs/bugs-and-todos.md`.

## 3. What is recorded

Every stream, its file, caps and merge notes, the shadow call stack, what is *not* recorded, and the overhead: [references/recorded-streams.md](references/recorded-streams.md). Read it before adding a stream or trusting an absence.

## 4. Changing the recorder: checklist

1. C: constant/prototype in `cdl.h`, code in the owning `cdl-*.c` (new stream → new file), a dirty
   bit or dirty list, a drain export (`EMSCRIPTEN_KEEPALIVE`, records into `CDL_Out`), alloc/free
   wired into `cdlEnable` / `cdlDisable`.
2. `debugger-post.js` `cdlDrain` (guard with `typeof Module._x === 'function'` so older cores
   still work), then **rebuild the core** (`sh tools/build_snes_core.sh custom`) — the glue is
   part of the build output.
3. `cdl-view.ts` posts it, `host.ts` decodes it, `library.ts` / `library-ext.ts` merge and store it.
4. Consumers read through `xref-index.ts` / `library-ext.ts` helpers (`retsList`, `regsByPc`, `basesByPc`).
5. Tests: `tests/debugger/cdl.test.js` (core streams, export) and `tests/debugger/cdl-recomp.test.js`
   (new streams, directives, assets, structs, enums, functions). Check `-DEVS_CDL=0` still compiles.
6. Headless check: boot `../everscript/out/Secret of Evermore (U) [!].smc` (skips the intro), run a
   few thousand frames with scripted input, drain into a scratch `CdlLibrary`, export, `build.sh`.

## 5. Export products and how they are derived

Which module makes each file (`functions.json`, `structs.asm`, `tables/`, `recomp/cfg`, `bus.md`, Mesen labels) and from what: [references/exports.md](references/exports.md). Read it before changing or relying on an export.

## 5b. Building a library from a movie

`node tools/cdl/replay.js <movie> <rom> --cdl <root>` (governed); states, resuming, desync checks: [references/movies.md](references/movies.md).

## 6. What each goal still needs

Recomp, decompilation, SA-1, ExHiROM: [references/goals.md](references/goals.md).
