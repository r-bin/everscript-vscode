# Reconstructed C: where it stands and how to go on

Every routine the game was recorded running has C, and the SecretOfEvermoreRecomp runs it. So this page is no longer a plan to reach
100 %. It says how the C got there, what is weak about it, and how to improve it. What native, generated and bound C mean, what was
researched and which goals are not worth it: the recomp repository's `docs/native-and-c.md`. How many percent of each metric are
reached: its `docs/progress.md`. The C is written here, so this page is here.

## 1. Where it stands (census, 2026-12-24)

| C | Routines | Instructions | Recorded cycles |
|---|---:|---:|---:|
| bound: a routine with a binding of its own | 1,143 | 41,837 | 71.7 % |
| inside: a piece that a bound routine's C runs | 300 | 7,884 | 28.3 % |
| none, by the census | 5 | 72 | 0.01 % |

The last five are C as well, straight pieces inside bound C without a mark of their own (`script_thread_resume`, `sub_8F9ADC`,
`dog_companion_entity_slot_init`, `entity_spawn_bind_stand_animation`, `hud_portraits_init`). ROM code stays only at the start of
`reset_handler`: five instructions in emulation mode, which the C has no word for.

The census (`node tools/c-to-rom/census.mts`) counts recordings, not a run. How much of a run is C is measured in the recomp.

## 2. Why most of it is generated

The owner chose exact before readable (2026-12-24): a routine in exact C is worth more to the recomp's small pack than one that waits for a
good name. `tools/c-to-rom/draft.mts` therefore writes C from the assembly ([../reverse-engineering/c-to-rom.md](../reverse-engineering/c-to-rom.md) §10a).

| 1,144 bindings | Count | Recognise it by |
|---|---:|---|
| whole file drafted | 707 | `Drafted from the asm by tools/c-to-rom/draft.mts` in the header |
| hand-written file, body replaced by a draft | 121 (in 105 files) | `The body is a draft` above its `SOE_BIND` |
| written by hand | 316 | neither |

The 121 bodies were replaced because the old C differed from the ROM in some state, mostly one no replay had reached, or could not run under the
data bank the game calls it with. Their earlier, more readable versions are in git history: a source for names and structure, not for behaviour.

## 3. What is worth doing next

| | What | Why |
|---|---|---|
| 1 | The three drafts that differ from the ROM on random inputs ([c-to-rom.md](../reverse-engineering/c-to-rom.md) §10a) | either the inputs are impossible or the generator has a fault that other drafts share |
| 2 | Helpers that make every rewrite shorter: generated routine names, direct-page names, `script_read_u8` ([c-readability.md](../reverse-engineering/c-readability.md) §4) | done once, they pay in hundreds of files |
| 3 | One subsystem at a time from draft to readable C, starting with what modders change: script opcodes, alchemy, combat | a readable subsystem is useful alone; scattered readable files are not |
| 4 | Names for the routines still called `sub_` in the batch at hand (persona `re-curator`) | naming first is cheaper than renaming bound C |

Not worth doing: rewriting drafts by age or size to raise a count, and C tuned to compile to the ROM's bytes.

## 4. From draft to readable C, step by step

| Step | Where | Command |
|---|---|---|
| Pick a subsystem's drafts | here | `grep -rl "Drafted from the asm" reconstructed-c/<bank>` |
| Name | here | knowledge entries (skill `game-knowledge`) |
| Rewrite from the assembly, take the draft line out | here | `reconstructed-c/<bank>/<addr>_<name>.c` (skills `c-style`, `code-vfs` §4) |
| Static | here | `node tools/c-to-rom/manifest.mts --summary` (0 blockers), `check-marks.mts <names>` |
| G1 and walk | here | `npm run c-to-rom:g1 -- <names>`, `node tools/c-to-rom/walk-check.mts <names>` |
| Commit | here | the release ritual |
| Import, build | recomp | `node tools/import.mts --from <this checkout>`; the small pack builds without a regen |
| Prove | recomp | `tools/compare/probes/bind-check.mts` per row, replays 01 and 02; on a desync `bindings-proof.mts bisect`; `mutate` per row |
| Record | recomp | rows in `docs/progress-internal.md` "Bound C", shares in `docs/progress.md` |

A new routine (a recording ran code that has no C yet) starts with `draft.mts <name>` and then takes the same way.

**When G1 cannot run a routine:** `SOE_FUZZ_A` in a file limits the random A values to ones the game can have, and `G1-UNTESTABLE: <why>` says that a
routine waits for the sound chip or the frame interrupt, which G1 does not have. Its proof is then the recomp's replays.

## 5. Traps

| Trap | Guard |
|---|---|
| The old sketches (a file without `SOE_BIND`) have been wrong: a dropped carry, wrong port widths | read them for names, write from the assembly |
| A readable rewrite flips a branch | G1 and walk-check before the recomp, never after a desync |
| A wrong mark charges the wrong time and shows up frames later | `walk-check.mts --explain` (skill `c-style`, "Marks") |
| The rewrite improves the game | AGENTS.md §0.11 |
| Counting the wrong thing | the census is for order; only the recomp's runs count |
