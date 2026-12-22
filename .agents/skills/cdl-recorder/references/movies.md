# Building a CDL library from a movie

Part of the `cdl-recorder` skill.

Play once, replay forever: the input recording (`.evsmv`, `src/core/emulator/tas/README.md`) is the
source of truth and the library is derived. `node tools/cdl/replay.js <movie> <rom> --cdl <root>` (under `npm run govern --` (`test-discipline` §4) unless the task says to bypass the governor) replays headless with the recorder on, drains and flushes every `--drain` frames, and stops
with exit code 2 at the first WRAM-checksum mismatch ("DESYNC at frame N"). Rerun it whenever
the recorder gains a stream. Movies record pad input, memory writes (cheats, object states, menu
toggles), soft resets, a WRAM CRC every 60 frames and a VRAM/CGRAM/OAM/SRAM/ARAM CRC every 600; a power-cycle starts
a new movie. The replay boots at the movie's audio rate (44100): the rate leaks into ARAM (`src/core/emulator/tas/README.md`).
Recording the CDL never changes emulation (tested: same checksums with `--cdl`).
`--states <dir>` saves a state at room changes (`$7E0ADB`, at least 60 s apart, none before frame 600: a state taken at
frame 1 does not reproduce the run) and `--from-state <file>` resumes from one (`tools/cdl/replay-states.js`,
`tests/debugger/tas-states.test.js`); `--from-frame <n>` starts from the newest state the movie itself carries
(`Z|` lines, one per minute of hand play, `movieStates()` in `movie.ts`); states hold ROM-derived memory and stay out of git. While you record by hand the
extension replays the session headless every `everscript.tas.verifyEveryMinutes` (default 30) and reports OK / desync
(`src/platform/tas/verify.ts`); a failure after resuming from a state is repeated from power-on before it is believed.
The package has no `tools/`: the check runs `bundle/replay.js` (`tools/bundle.mts`; core path in `EVS_CORE`),
spawned with `windowsHide` (Code.exe is a GUI program: without it every check opened a console window).
Until v0.355.2 every check in an installed extension failed on the missing tool, unnoticed.
