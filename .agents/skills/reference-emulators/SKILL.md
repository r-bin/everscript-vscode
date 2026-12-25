---
name: reference-emulators
description: "Use before comparing against an emulator or calling emulated behaviour correct (recomp, C to ROM, hacks, replays): MesenCE is the WRAM reference, ares a by-hand check, our snes9x core never accurate."
---

# Skill: which emulator decides

| Emulator | Trust | Control | Role |
|---|---|---|---|
| **snes9x 2005** (our core, `src/core/emulator/core/`) | **not trusted**: known timing gaps | full: our build, node at ~10,000 fps, write breakpoints, CDL recorder, replays | probing: where to look, who writes what, coverage. Never the reference |
| **MesenCE** (`/Applications/Mesen.app`, fork `~/Documents/GitHub/MesenCE`) | trusted | good: `Mesen --testRunner <script.lua> <rom>` headless, `emu.read(addr, emu.memType.snesWorkRam)`, debugger, `mesen2-mcp` | **the reference for every WRAM comparison** |
| **ares** (`~/romhacking/emulators/ares-v148/ares.app`) | precision reference | least: GUI debugger; CLI picks system, settings, a save-state slot | probing by hand: a disputed frame |

higan (2020 nightly) is superseded by ares; bsnes is ares' lineage and unused.

## Rules
0. Two ROMs or builds on the **same** emulator (a hack against vanilla on snes9x) is a differential
   test and fine on snes9x. The rules below apply when an emulator stands in for the hardware:
   the recomp or C against an emulator, a timing or PPU fact.
1. "Correct" means matches **MesenCE**. `npm run c-to-rom:compare` on snes9x is a lead, not a verdict:
   matching snes9x proves nothing, differing from it proves nothing.
2. Use snes9x to find the frame, the writer, the routine; confirm the finding on MesenCE before it
   goes into a knowledge entry or a doc as fact, and say which emulator it came from.
3. When MesenCE's own answer is in doubt (timing, PPU, DMA), check that frame in ares by hand.
4. After the first few hundred frames, compare at game events (`$7E0100`, room change, fight end),
   never at equal frame numbers.
5. Never edit or rebuild the snes9x core to make it agree with something (owner's rule).
6. Anything visual is judged in MesenCE: our core drew no party in one Brian's-room build where MesenCE did. `--testRunner` Lua:
   `emu.setInput` in an `inputPolled` callback, `emu.takeScreenshot()` printed as hex (file IO is off), `emu.stop(0)`
   ([debugging-a-rom.md](../../../docs/reverse-engineering/debugging-a-rom.md) §3).
7. `--testRunner` runs uncapped and pins a core: always start it under `npm run govern --` (`test-discipline` §4) unless the task says to bypass the governor.

## Traps
- **MesenCE has no second pad by default.** Start it with `--snes.port2.type=SnesController`; in Lua the port is the *third*
  argument: `emu.setInput(buttons, 0, 1)`. Checked 2026-12-11 (`docs/2p/two-player-mode.md`).
- **Our snes9x core always reports a pad in port 2** (`$4016`/`$4017` signature), also when nothing ever sets it, and has no call to
  unplug it. "One pad" is only true in MesenCE (`--snes.port2.type=None`); `tools/2p/compare.mts` patches its test copy instead.
- **Our snes9x core runs past `STP`** (it branches instead of stopping), so a stopped CPU never shows there. Break on
  `$8C:E8BC`, `$80:885E` and `$80:885F`, or use MesenCE (`docs/2p/why-soe102-crashes.md`).
- **Our snes9x core can hang at a music change** (CPU at `$8C:8085`-`$808A`): it keeps an ended voice's envelope. Not the game's fault, not a
  hack's; `docs/todo/emulator-and-runtime.md` 1.0.
- MesenCE `--testRunner` exited with 255 although the script called `emu.exit(0)`: read the
  script's output, not the exit code. Checked 2026-10-30: 600 frames from power-on, `$7E0100` = 461.
- MesenCE loads and writes back battery RAM per ROM file name (its home's `Saves/`), so a run on the
  ROM's own name starts from the owner's save. The recomp repository's compare tool runs a link of its own name
  and the recomp an empty save folder (`SOE_COMPARE_SAVE_ROOT`): both cleared. Found 2026-10-31: the
  SRAM checksum's flags parted the attract replay at NMI keys 320-321.
- A MesenCE movie (`.mmo`) recorded with random power-on RAM carries a save state that is a reset of a running console. Its WRAM and SRAM alone are not the recording: other RNG, and without its ARAM and S-DSP registers the sound start takes 20 fields less.
- A movie or state from mid-game has no such problem: the recomp takes it over whole, identical from the first key (the recomp's `mesen-state.mts`). Record from a save state when you need exact starts.

How to run each emulator: `../SecretOfEvermoreRecomp/docs/reference-emulators.md`.
