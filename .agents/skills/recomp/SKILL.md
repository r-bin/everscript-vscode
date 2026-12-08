---
name: recomp
description: Use when making snesrecomp seeds (npm run recomp) or touching the recomp's inputs here; the recomp itself (glue, build, debugging) lives in the SecretOfEvermoreRecomp repository.
applyTo: "tools/recomp/**,src/platform/cdl/recomp-*.ts,docs/recomp/**"
---

# Skill: seeds for the SoE recomp

The recomp is its own repository: `../SecretOfEvermoreRecomp`
(https://github.com/r-bin/SecretOfEvermoreRecomp). Its glue, docs, bug history, debugging tools and
its own skills (`recomp`, `recomp-debugging`) are there; read its `AGENTS.md` before working on
the game itself, and commit there (branch `develop`).

## What lives here
- `npm run recomp` (`tools/recomp/build.js`, `repo.mts`): CDL library + names + asset regions →
  byte-identical Asar project, Mesen2 files, seeds and `annotations.tsv`, all in `out/recomp/`. It never
  writes into the recomp repo: that repo's import tool (`node tools/import.mts --from <this checkout>` there) copies seeds, annotations and the bound C
  over (it must build with no other checkout). `--no-recomp` skips reading the recomp repo, `--repo` /
  `SOE_RECOMP` pick another checkout.
- The seed generator: `src/platform/cdl/recomp-seeds.ts`, `recomp-analysis.ts`. Exclusions are not
  here: they are lines in the recomp repo's `recomp/seed-exclusions.txt` (`func` / `dispatch`
  `<pc24> <reason>`), parsed by `parseExclusions`.
- Names: `func` seeds carry ROM-map names; entries snesrecomp found itself get `symbol` lines (read from
  the program manifest of the recomp's last generation, `readNodes` in `repo.mts`). `symbol` adds no roots,
  but names break ties in snesrecomp's resume table (recomp repo bugs-and-todos §3.6): an A/B of names
  compares its dispatch_v2.c too. `out/recomp/asar/recomp/annotations.tsv` (asm + WRAM names) becomes comments
  in the generated C through the recomp repo's `annotate.mts`.
- C bindings (raise the file to skill `c-style` as you bind it): an `hle <pc24> <c_function> [body=<pc24>] <reason>` line in the recomp's exclusions file becomes `hle_func` (`body=`: the second instruction as a compiled root, for calls the C cannot take); the
  recomp's glue compiles its imported copy `src/bound-c/` (its `import.mts`) and runs it only where unobservable (its
  game-rtl doc §4b). A broken `reconstructed-c/include/soe_ram.h` breaks that build: keep bound names in it. Its `ENTITY_RECORD_*_OFF` come from `EntityRecord` in `data/types.json`; only 3 routines compile there, so after a WRAM map change run `npm run c-to-rom:g1`, which builds all of them.
  The recomp's compare probe `run-stats.mts` measures speed per mode, banks that run and how often each binding's C ran.
- **Toward every routine as C:** the plan of attack is `docs/recomp/c-strategy.md` (waves, batch steps, M1/M2/M4);
  `node tools/c-to-rom/census.mts [--top N] [--ready N]` ranks the 1,448 recorded routines by heat, C state, call
  layer and shape. Pick a batch from it; only the recomp's replays decide what counts as C.
- Tools that need this repository: `tools/recomp/room-nav.js` (a room's triggers and spawns as
  headless script lines), `s9x-run.js` (the same script on snes9x). The compare tool is in the recomp repository.
- Trap: the runner's headless script spends frames of its own (a `poke` 2, a `press` of n frames
  n + 1), and its frame f is MesenCE's f + 1. The recomp's compare tool compensates both
  when it turns a replay into a script; a hand-written script must too, or every press lands late.

## Finishing
Game facts found while debugging the recomp go to knowledge entries here (`game-knowledge` skill);
the bug and its lesson go to the recomp repo's bug table (its docs folder, bugs-and-todos).
