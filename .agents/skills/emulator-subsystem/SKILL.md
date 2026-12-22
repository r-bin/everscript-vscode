---
name: emulator-subsystem
description: "Use when changing or releasing the embedded snes9x2005 core or its page: build, licence files, audio and frame pacing, input recording, write-watch traps."
---

# Skill: Emulator Subsystem

Use this skill when modifying or releasing the embedded SNES emulator core (`src/core/emulator/core/`),
the host panel (`src/core/emulator/panel.ts`), or the webview runner (`src/core/emulator/panel-webview.ts`).

---

## 1. Core Architecture & Build Process

The emulator uses `snes9x2005-wasm` compiled with Emscripten (`emcc`).

Two variants are tracked:
- `src/core/emulator/core/snes9x2005-wasm`: The debugger-enabled fork (`feature/vscode-debugger-integration`).
- `src/core/emulator/core/snes9x2005-wasm-vanilla`: Upstream vanilla base.

### Building Cores

To compile the cores via `tools/build_snes_core.sh`:

```sh
# Build custom debugger core:
sh tools/build_snes_core.sh custom

# Build vanilla core:
sh tools/build_snes_core.sh vanilla
```

Requirements:
- Emscripten (`emcc`) in PATH (installed via Homebrew or emsdk).

### CDL recorder in the custom core

`source/cdl.c` / `cdl.h` record code/data coverage, call edges, memory xrefs and WRAM
values seen; `cdl-count.c` hit counters, `cdl-flow.c` the shadow call stack, `cdl-regs.c`
DB / D / pointer bases, `cdl-spc.c` SPC700 coverage (cdl-recorder skill). Every hook site is
wrapped in `#if EVS_CDL` (defined to 1 in `cdl.h`; build with `-DEVS_CDL=0` to strip it).
Hooks: instruction dispatch (`cpuexec.c`, all four main loops), `S9xGetByte/GetWord/SetByte/SetWord`
(`getset.c`), DMA start, HDMA start / table / data (`dma.c`), NMI/IRQ entry (`cpuops.c`), SPC700
opcode dispatch (`APU_EXECUTE1` in `spc700.h`) and ARAM access (`apumem.h`). The active APU is
`spc700.c`; `apu_blargg.c` is compiled out (`USE_BLARGG_APU` undefined). Recording only happens inside `S9xMainLoop` (`cdl.active`), so the
debugger's own `readMemory` calls are never attributed to the game.
Trap: write watchpoints (`addWriteBreakpoint`) fire from `S9xSetByte` only; `S9xSetWord` never checks
them, so 16-bit writes go unseen. Find a word's writer by searching the ROM for the instruction and
setting exec breakpoints on the hits.

`source/cdl-wram.c` adds the WRAM access map and script attribution (the host names the
interpreter's opcode fetch; WRAM accesses until that dispatcher frame is left are tied to
the script instruction in `$82-$84`; interrupts suspend it). `isEmulationPaused()`
(debugger.c) is what the webview's frame loop and polls use to idle while paused - keep
anything periodic you add gated on it.

`source/cdl-optable.h` is generated: after changing `src/platform/snes/opcodes-65816.ts`, run
`node tools/gen-cdl-optable.js` (a test fails if they drift). Host side: `src/platform/cdl/` (engine), `src/core/emulator/cdl/host.ts` (VS Code side).
`debugger-post.js` is part of the build output: after editing it, rebuild the core, or the
running `snes9x_2005.js` keeps the old glue.
- Output files: `snes9x_2005.js` and `snes9x_2005.wasm` placed directly inside the core folder.

---

## 2. Legal & Packaging Invariants

1. **Non-Commercial Snes9x License**:
   - Snes9x code is strictly non-commercial freeware for personal use.
   - All copies of binary distributions (`.wasm`, `.js`) MUST be accompanied by the `copyright` file.
2. **GNU GPL v2 (NDSSFC/ZSNES)**:
   - Portions derived from NDSSFC and ZSNES require source availability.
3. **Packaging Rules (`.vscodeignore`)**:
   - `src/core/emulator/core/**/copyright` must **NEVER** be excluded from `.vscodeignore`.
   - The compiled artifacts (`snes9x_2005.js` and `snes9x_2005.wasm`) must always ship alongside their respective `copyright` files.
   - Intermediate object files, sources (`source/`), build scripts (`*.sh`), and submodules (`.git/`) are excluded to keep VSIX bundle sizes lean.

---

## 3. Audio & Video Invariants

1. **Audio Sampling**:
   - Web Audio `AudioContext` defaults to 44,100 Hz (`AUDIO_FREQ = 44100`).
   - `S9xSetPlaybackRate` in `exports.c` must receive the exact requested sample rate (44100 Hz), never a hardcoded lower frequency.
   - `available_samples` per frame in `S9xSoundCallback` must be calculated dynamically:
     `available_samples = Settings.SoundPlaybackRate / 60` (735 samples/frame at 44.1 kHz).
   - Audio ring buffers must be at least 16,384 samples (`SOUND_BUFFER_SAMPLES`). Under-runs must zero-pad rather than repeating old buffers (to prevent robotic buzzing and clicking).
   - The page (`webview/page/02a-audio-out.js`) takes each frame's 735 samples right after every
     `_mainLoop()` (`audioTakeFrame`; a silent catch-up calls `audioDropFrame`) into its own ring, and the
     ScriptProcessor plays that ring with ~93 ms in reserve and a ±0.5% rate stretch. Never let the node
     read `_getSoundBuffer()` directly again: the frame loop runs on the display's clock, the sound card
     on its own, and with no reserve every drift (59.94 Hz screen, busy page) played gaps (v0.353.4, the
     Windows "choppy" report). The vanilla core keeps the direct read (its buffer works in 2048 halves).
   - Frame pacing (`03b-render-loop.js`) is a fixed 60 Hz accumulator: a tick runs every frame due, up
     to 4 extra. The old remainder trick ran a 50 Hz screen at 50 FPS (slow, starved sound) and a
     144 Hz one at ~80 FPS. A new `_mainLoop()` call site must also call `audioTakeFrame` / `audioDropFrame`.
     More than twice the reserve in the ring (fast forward fills it to ~370 ms) jumps back to the reserve:
     the stretch alone played the sound ~280 ms late for a minute after every fast forward (v0.353.5).
     Once a minute of play the page logs `Pace: <fps> FPS at speed <n>x, screen ~<hz> Hz, sound <ms> ms
     behind` (`fps.js` → Emulator output): ask a tester for that line before theorising about speed.
2. **Display Scaling**:
   - In standard SNES low-res mode (256×224), `GFX.Screen` pitch is 512 words.
   - `getScreenBuffer()` must scale 2× horizontally and vertically into the 512×448 RGBA buffer, so the active SNES frame fills the full canvas instead of rendering into the top-left quarter.
   - `#screen-wrap` fits `#screen` using aspect ratio containment, expanding dynamically when the bottom script stack is collapsed.

---

## 4. Controls & Input Mapping

Standard keyboard layout:
- D-Pad: `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`
- Buttons:
  - A: `V` (`v` / `V`)
  - B: `C` (`c` / `C`)
  - X: `D` (`d` / `D`)
  - Y: `X` (`x` / `X`)
  - L: `A` (`a` / `A`)
  - R: `S` (`s` / `S`)
  - Start: `Enter`
  - Select: `Space` (`' '`)
  - Pause / Resume: `Escape`

The joypad is set only by `tasApplyInput()` (`src/core/emulator/tas-view.ts`), once per
`_mainLoop()`: live keys, or a replay's recorded frame.

### `EVS_TAS` (input recording / replay determinism)

All core changes for recordings sit behind `#if EVS_TAS` (`source/evs-tas.h`, constant
on; build with `-DEVS_TAS=0` for the original behaviour). Emulation itself is unchanged:

- `startWithRom` on a running core is a power-on: it clears CPU, ICPU, APU, IAPU and
  DSP channel state before `S9xReset`. A plain reset left them from the last run and
  every restart played differently.
- Debugger reads (`readMemory`, `readMemoryRange`) peek memory: no CPU cycles charged,
  no I/O register handlers (I/O reads return the last written value from `FillRAM`).
  Going through `S9xGetByte` let the webview's wall-clock polls shift emulation.
- `takeInputPolled()`: 1 if the game read `$4016/$4017/$4218-$421F` since the last call,
  0 for a lag frame. The FPS chip's "game" rate counts these.
- `pauseEmulation()` breaks the CPU loop only from inside it (a breakpoint callback,
  `dbg.running`). Called between frames it used to leave `SCAN_KEYS_FLAG` set, so the next
  `mainLoop()` emulated nothing and every pause desynced the recording by one frame.
- Anything new that touches emulation state must run inside the frame loop, never
  from a timer, or recorded sessions stop replaying.

---

## 5. Verification Checklist

Before releasing any changes to `src/core/emulator/`:
- [ ] Run `npm run test:emulator` to verify core file integrity and exports.
- [ ] Run `node tests/debugger/emulator-health.test.js`.
- [ ] Verify that `snes9x2005-wasm` builds cleanly without warnings or errors.
- [ ] Check that `.vscodeignore` preserves `copyright` files in the package.
