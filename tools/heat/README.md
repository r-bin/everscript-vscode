# tools/heat — keep the MacBook Air warm, not hot

The owner's machine is a fanless M4 MacBook Air (4 performance cores, 6 efficiency cores),
shared by several agents. Uncapped emulator runs make it hot; `taskpolicy -b` made it cold
and slow. The goal is in between: a **die near 70 °C**. These tools measure the temperature
and hold a command at a target instead of guessing a job count or priority.

| File | What |
|---|---|
| `soc-temp.swift` | Reads the hottest die sensor and the macOS thermal state; one line per sample |
| `heat.mts` | Builds the reader once into `out/heat/soc-temp`; `readHeat()`, `watchHeat()`; CLI |
| `govern.mts` | Runs a command and pauses / resumes it to hold the die at a target |
| `tests/tools/heat-govern.test.mts` | The pause rule and the sample parser (unit tier) |

## Use

```sh
npm run heat                       # one sample: "52.3 °C  nominal"
npm run heat -- --watch            # one a second until Ctrl-C
npm run govern -- <command> [args…]                     # hold 70 °C
npm run govern -- --target 65 --quiet -- <command>      # options before the second --
```

`govern.mts` options, all before the `--` that starts the command:

| Option | Default | Meaning |
|---|---|---|
| `--target` | 70 | Die temperature to hold, °C |
| `--band` | 6 | Pause at `target + band/2`, resume at `target − band/2` |
| `--interval` | 500 | Milliseconds between samples |
| `--quiet` | off | No line per pause / resume; the summary still prints |

It exits with the command's exit code (128 + signal number when a signal ended it) and prints
the share of samples it ran, the mean and the maximum die temperature.

Examples: `npm run govern -- node tools/sa1/prove.mts --jobs 4`, or a MesenCE `--testRunner`
run wrapped the same way.

## How it works

- **Reading the temperature, no sudo.** The die sensors are IOKit HID services (vendor usage
  page `0xff00`, usage 5) named `PMU tdie<n>` and `PMU2 tdie<n>` on Apple silicon. The reader
  calls the `IOHIDEventSystemClient…` functions that IOKit exports but does not declare in its
  headers, and keeps the hottest `tdie` value below 150 °C (some sensors read nonsense like
  −22 °C). It also prints `ProcessInfo.thermalState` (0 nominal, 1 fair, 2 serious, 3 critical),
  the public but coarse macOS signal. `swiftc` ships with the Xcode command line tools; the binary
  is rebuilt when the source is newer.
- **Holding the target.** The command starts in its own process group. Each sample decides
  pause or run with hysteresis (`shouldPause`): it pauses at the upper edge or at a "serious"
  thermal state, and resumes at the lower edge. Pausing is `SIGSTOP` to the whole group, resuming
  `SIGCONT`, so every child (node workers, MesenCE, compilers) is covered without changing any
  tool. This is a frame-rate cap measured instead of estimated: it adapts to whatever else
  the machine runs.
- **Never left stopped.** Ctrl-C, `SIGTERM`, `SIGHUP` and a broken output pipe resume the group
  first, then pass the signal on; on exit the group is resumed. Only a `SIGKILL` of the governor
  can leave the command stopped (`kill -CONT -<pgid>` frees it).
- **Several governed runs share the budget.** They read the same sensor, so between them they
  hold the target, even when they come from different agents.

## Measurements (2026-11-29, synthetic busy loops, M4 Air)

| Load | Die temperature |
|---|---|
| 6 loops under `taskpolicy -b` | +0.7 °C after 60 s: background QoS stays on the efficiency cores at their lowest clock |
| 4 loops, normal priority | 68 → 73 °C in 30 s, still rising |
| 6 loops under `taskpolicy -c utility` | 72 → 75 °C in 40 s, still rising |
| 4 loops, `govern --target 60`, 1 s samples | mean 62.5 °C, max 73.5 °C, ran 51 % |
| 4 loops, `govern --target 60`, 250 ms samples | mean 62.2 °C, max 71.3 °C, ran 43 % |

What this means:
- No QoS level is "warm": background is cold, everything else heads toward hot. Only a loop on
  the measured temperature gets in between.
- The die swings about 20 °C within a second of load starting or stopping. Faster sampling
  barely reduces the overshoot, but the mean sits on the target, and the mean is what warms the
  case. 500 ms is the default.

## Limits and traps

- **Wall-clock timeouts keep counting while paused.** A test that waits 10 s for an emulator
  state can fail at half duty. Govern long jobs (prove runs, replays, the recomp, MesenCE
  `--testRunner`); run the test tiers (`npm run test:rom` and the like) without it.
- **The die spikes past the target briefly** (about 11 °C over a 60 °C target in the runs above);
  that is harmless for Apple silicon, which throttles itself only near 100 °C.
- **Undeclared Apple functions.** A macOS update could rename them or the sensors. Without die
  sensors (an Intel Mac, a VM) the reader prints −1 and the governor never pauses; only the
  thermal state then applies.
- **Process groups.** A tool that moves its children into a new process group escapes the pause.
  None in this repo does as of v0.482.0.
- **Killing test loops in zsh:** `kill $pids` with `pids="1 2 3"` fails ("illegal pid"),
  because zsh does not split words; use `pkill -f` or an array.

The rules for agents (job counts, when to govern) are in the `test-discipline` skill §4.
