---
name: test-discipline
description: "Use before any long or parallel run, and when choosing which tests to run: test tiers, the heat budget (npm run govern), replay reuse, timeouts."
---

# Test Discipline & Execution Time

Respect developer time. Fast feedback loops keep development productive; slow, unconstrained, or
flaky tests destroy momentum.

---

## 1. Test Tiers & Execution Frequency

Tests are organized into strict tiers (`tests/tiers.json`, run via `tools/test.mts`):

| Tier | Script | Target Time | When to Run |
|---|---|---|---|
| `unit` | `npm test` | ~90 s with `--jobs 4`, 80 of them `package-files.test.js` (2026-12-23); one file: `node tools/test.mts <path>` | **Every change.** No ROM, no browser, no native compilation. |
| `rom` | `npm run test:rom` | ~80 s | On demand when touching ROM decoding or game mechanics. |
| `dom` | `npm run test:dom` | ~45 s | On demand when changing webview layouts or DOM scripts. |
| `emulator` | `npm run test:emulator` | ~20 s | On demand when changing emulator cores or DAP protocol. |
| `all` | `npm run test:all` | ~3 min | Pre-release or major refactor verification only. |

**Rule:** Never run slow tiers during routine iterations. Run only the targeted test or `unit`.

**Side by side:** independent files or shards run at the same time (within §4's jobs), never one after the other. A test over a
minute is split into shards. Build first: `npm test` and `build:ts` delete `dist/`, so nothing that reads it may run beside them.

**What a result may claim:**
- "All pass" means one run of the whole set, on the committed state. v0.612.0's "47/47" was put together from several runs; one run gave 44.
- A test for a fixed bug must fail on the old code, in a checkout of its own. One that passes there proves nothing, or read the new files.
- A failing test is a fault of the test, of vanilla or of our change. Run the same case on vanilla before naming one.
- After a change of comments or names only, compare the built ROM with the tested one (`cmp`): the same bytes keep the play results.

---

## 2. Eliminate Redundant Replays

- **Do not replay the same emulator file 100 times.** One solid replay test that exercises the code
  path provides high confidence; repeating it 100 times adds execution cost without value.
- When testing edge cases, prefer isolated headless CPU harness execution (`cpu65816.ts`) over
  full-system emulator replays whenever possible.

---

## 3. Strict Timeouts Everywhere

- Every asynchronous test, network/IPC call, and emulator wait loop **must** specify an explicit timeout.
- Never allow a test or CLI script to hang indefinitely. If an emulator state or webview event is
  not reached within the expected window (e.g. 5–10s), fail fast with a descriptive error.
- Tests that take variable or prolonged execution times must be placed in on-demand tiers or
  marked in `manual` with an explicit reason.

---

## 4. CPU and Heat Budget (the owner's MacBook Air)

The machine is a fanless M4 MacBook Air (4 P-cores, 6 E-cores), shared with other agents. The
goal is **warm, not hot and not cold**: a die near 70 °C. Measured 2026-11-29 (synthetic loops):

| Load | Die after 30–60 s |
|---|---|
| 6 loops under `taskpolicy -b` | +0.7 °C (background QoS = E-cores at their lowest clock: cold and slow) |
| 4–6 loops at normal or `utility` QoS | 73–75 °C after 30 s and still rising |
| 4 loops under `govern.mts --target 60` | mean 62 °C, ran ~50 % of the time |

The die reacts within a second, so no fixed job count or QoS is right; hold the temperature.

**Mandatory:** every run over ~30 s or with parallel jobs (prove, replays, MesenCE `--testRunner`, fight
trials, CDL replays, the recomp, `c-to-rom` builds) starts as `npm run govern -- -- <command>` (npm eats the first `--`). Skip it only
when the task says to bypass the governor ("no governor", "full speed", "ungoverned"), and say so in the
report. Without the governor the old limits apply: `--jobs 2`, one emulator at a time. The one
exception is the test tiers (`npm test`, `test:rom`, …): they run plain, their timeouts would trip.

- **How:** `npm run govern -- -- <command>` (`tools/heat/govern.mts`,
  target 70 °C): it pauses the command's process group above the target and resumes it below,
  i.e. a measured frame-rate cap. Read the heat: `npm run heat` (`--watch`), no sudo. How and why: [tools/heat/README.md](../../../tools/heat/README.md).
- **Jobs:** governed, up to `--jobs 4` (the P-cores); the governor trims the duty. Governed runs from
  several agents read the same sensor and share the budget; ungoverned heavy runs: `--jobs 2`, one
  emulator at a time (`ps aux | grep -iE 'mesen|node .*prove'` first). The prove tools default to
  `cpus - 1` or 6 (`tools/exhirom/prove.js`, `tools/table-hack/prove.js`, `tools/sa1/prove.mts`):
  always pass `--jobs`. `tools/c-to-rom/build.mts` runs 8 compiles at once.
- **Not for short-timeout tests:** a paused process's wall-clock timeouts keep counting. Tiers
  (`test:rom` ~80 s) run plain; govern prove runs, replays, the recomp, MesenCE `--testrunner`.
- **`taskpolicy -b` only for work that must stay unnoticed**, accepting it runs several times slower.
- **Shortest run that answers the question:** fewest frames / movies, `unit` tier first, one replay (§2).
- Long or heavy runs the task needs but the budget forbids: say so and let the owner start them.
