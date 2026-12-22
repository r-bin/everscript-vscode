---
name: sample-playbacks
description: "Use to prove a changed ROM (table hack, ExHiROM, a patch) still plays like the original, or to get a headless run that reaches a routine, room or table: stored vanilla playbacks."
---

# Sample playbacks

A sample playback is a short `.evsmv` recording of the clean US ROM, stored in `playbacks/` next to
this file, whose coverage is written down below. Use them as the input for any comparison of
"original vs changed ROM". They are short, deterministic and reach known code.

The user's own recordings (`globalStorage/rbin.everscript/tas-recordings/`) are long and their
coverage is unknown. Reach for them only when no sample playback covers what you test, and then
pick the one recording that does. Do not replay the whole folder.

## The playbacks

| File | Frames | What it is | Rooms (`$7E0ADB`) | Table readers reached (count, first frame) |
|---|---|---|---|---|
| `playbacks/attract-loop.evsmv` | 6224 (1:44) | Power-on with no input: intro, then the demo scenes. It is cut at the frame where the intro's first picture comes back (frame 66 at the start). | `55 00 61 31 18 0a 19 1a 10 54` | map table 8× @374; enter scripts 8× @413; script pointers 12× @3084; string keys 14× @3104; enemy index (spawns) 63× @1603; character records 296× @374; map palette loader 54× @374; sprite palette loader 49× @374; `animate()` ids 4× @1603; 16×16 blocks 1170× @1603; 8×8 blocks 1026× @1604 |
| `playbacks/intro-2m20.evsmv` | 8414 (2:20) | Power-on with no input: logo, intro, logo. The run of `npm run c-to-rom:compare`. | same as the attract loop | `random_number_generator` 23,509× @374; `eval_tile_collision` 723,906× @474 |

Each playback carries the movie's own WRAM checks: `S|` every 60 frames and `T|` (VRAM, CGRAM, OAM,
SRAM, ARAM) every 600. A replay on the clean ROM that misses a check has lost sync. The `# core:`
header names the core build (`tas/host.ts coreId()`, the first 16 hex digits of the `.wasm`'s
SHA-256). After a core rebuild the checks may no longer hold: re-record the playback (below) and
update the table.

## What they are for

- **Proving a changed ROM plays like the original.** Run the original and the changed ROM on the same
  playback, then compare WRAM every frame and the screen every 60 frames. This is
  `tools/table-hack/prove.js` (`npm run table-hack:prove`): the attract loop checks all four moved
  tables in about 15 s. The same pattern fits `tools/exhirom/prove.js` and any Asar patch. Run every prove
  under `npm run govern --` (`test-discipline` §4) unless the task says to bypass the governor, with `--jobs 4` at most.
- **Reaching a routine headless.** Pick the playback whose coverage includes it. Set exec breakpoints
  (`M.addExecBreakpoint`, `M.onBreakpointHit` returning `false` to keep running) to count hits, or
  dump WRAM at a frame (`tools/table-hack/run.js --dump <frame> <file>`, all 128 KB) to find the
  bytes two ROMs disagree on. The core's `readMemoryRange` returns at most 4096 bytes per call; read
  larger ranges in chunks.
- **Screenshots of the vanilla game at known moments.** Use `tools/table-hack/run.js --shots
  <frames> <dir>`, e.g. the demo rooms of the attract loop. Screenshots stay in the scratchpad or
  `out/`, never in git.
- **Telling a hook from a table move.** A move that only rewrites operands keeps every cycle
  count, and the playback matches frame for frame. A hook adds cycles. The game seems to step its
  RNG while it waits for the next frame, so the playback then drifts (the sprite palette hook: from
  frame 374, the intro's lightning drawn differently). Prove a hook by what it does (screenshot,
  CGRAM, WRAM at the point of use), not by identity — unless the hook is cycle-exact
  (`snes-asm-asar-patching` §3.4): then compare the master clocks of each call (save state:
  `CPU.Cycles` at offset 36, `V_Counter` at 44, 1364 clocks a line). A cycle-exact hook can still
  differ on a lag frame whose end lands inside it: the half-written scratch shows for one frame.
- **A move can cost cycles too.** The main thread is busy most of every frame, so any cycle change
  leaves WRAM out of step for good. Data keeps its cycle counts only while every reader takes the same
  path: the same bank turns (a read that crosses a bank, or ends on a bank's last byte where `iny`
  wraps), no slow banks (`$00-$3F`, ExHiROM's `$40-$7D`), commands in the same encoding (a script's
  absolute call is faster than its relative one). Open Evermore's placement rules keep these
  (`open-evermore` skill).
- **No sample reaches free play.** The user's recordings
  `Secret of Evermore (U) [!]_2026-10-11_08-20-51` (control from frame 15869, room `$46`) and
  `…_2026-10-07_11-40-27` (from 18290) do, both after many Start presses on the title and intro.
  No recording opens a ring menu; in the first, replay to frame 17200 and hold Y (`0x4000`) 10 frames: the
  Boy's options ring opens, B (`0x8000`) confirms (frame 16600 and earlier: input does nothing yet). With a formula
  known (`$2258` bit), Left ×5 from Player Status is Alchemy; in it L/R shows the ingredients page. Menu screens are
  hi-res: capture all 512 px of the buffer (in-game.test's 256-px crop shows half).
  Past frame 21800 it has no input: the scripted fall reaches Prehistoria (room `$38`, gourds and sniff spots) at 22323;
  tap B (40 frames apart) ~40 times through the arrival dialogue, then the Boy walks. A grown build drifts off the
  recording: run vanilla that far, `_saveState`, start the grown ROM and `_loadState` it (after the dialogue: a state saved
  mid-text shows an empty window once the strings table moved).
- **A determinism control.** Run the original twice on the same playback; both traces must be
  identical before any other comparison means anything.

## Recording a new one

1. Write the recorder like `tools/playbacks/record-attract.js`:
   - boot at `AUDIO_RATE` (44100);
   - write `F|` lines plus `S|`/`T|` checks with `src/platform/tas/movie.ts`;
   - stamp the `coreId()`;
   - cut at a frame you can name.
2. Record the coverage while recording: rooms from `$7E0ADB`, and exec-breakpoint hits on the
   routines you care about.
3. Store the file in `playbacks/` and add a row to the table above (frames, what it is, rooms,
   readers).
4. Check it: a replay on the clean ROM ends `sync ok` (`tools/table-hack/run.js` prints the movie's
   own check result).

Re-record the attract loop with
`node tools/playbacks/record-attract.js --rom "<clean rom>"`. It takes about 10 s and prints the
coverage JSON.

Playbacks hold inputs and checksums only, no ROM bytes, so they may be committed. Screenshots,
traces, WRAM dumps and built ROMs may not (AGENTS.md rule 0.1).

## The everscript example

`tools/table-hack/evs/string-3003.evs` adds string #3003 and shows it when Brian's room is entered.
That is not a playback. It is a scripted check: `run.js --shots 900` on the built ROM shows the
text box. Two traps:

- A dialog string needs `[B]` at the end, or `55 CLEAR TEXT` removes it before any frame shows it.
- A room's `trigger_enter` needs `fade_in()` first, and `fade_in()` needs the persistent RAM range
  `<0x2272>..<0x2558>` in `#memory`.
