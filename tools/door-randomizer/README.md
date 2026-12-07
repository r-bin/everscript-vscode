# tools/door-randomizer — Door Exit Extractor & Chaos Mode Patcher

Scans all 127 rooms of Secret of Evermore (US HiROM), extracts the swappable transition logic for every exit classified as a randomisable door (`coupled_door`, `shared_interior`, `selector_hub`, `one_way`), relocates each extracted exit script into the 4th MB ROM extension at a configurable offset, and replaces each in-place `0x22 load_map` with a 5-byte `0x29 call <u24> + 0x00 end` pointing to the extension.

The randomizer's code is the library [src/games/evermore/door-randomizer/](../../src/games/evermore/door-randomizer/README.md) (the World tab generates and plays seeds with it: [world-tab-seeds.md](../../docs/door-randomizer/world-tab-seeds.md)); `bytecode.mts`, `chaos.mts` and `extract.mts` here only re-export the build (`npm run build:ts` first).

## Usage

```sh
# Extract all randomisable doors to 0x318000 ($B1:8000) with vanilla wiring
npm run door:rando

# Extract at a custom 4th-MB offset
npm run door:rando -- --offset 0x338000 --out out/door-randomizer/custom.sfc

# Chaos Mode: symmetric 2-way door shuffle + cross-act invariant hygiene
npm run door:rando -- --chaos --seed 42 --report out/door-randomizer/report.md --spoiler out/door-randomizer/spoiler.json

# Coupled 1:1 doors only, dry-run validation
npm run door:rando -- --chaos --seed random --pool coupled --dry-run
```

## Options

| Flag | Default | Meaning |
|---|---|---|
| `--out <file>` | `out/door-randomizer/evermore-doors[-chaos-<seed>].sfc` | Output 4 MB HiROM file |
| `--offset <addr>` | `0x318000` (`$B1:8000`) | 4th-MB extension start (`0x308000..0x3FFFFF`, upper half `$8000..$FFFF`) |
| `--chaos` | off | Shuffle coupled 2-way doors symmetrically (`X ↔ Y`) and one-way doors among themselves |
| `--seed <n\|str\|random>` | `1` | Deterministic PRNG seed (or `random`) |
| `--pool <all\|coupled\|clean>` | `all` | `all`: all randomisable pools; `coupled`: mutual 1:1 pairs only; `clean`: `splitClean` + `good` quality only |
| `--no-cross-act-fix` | enabled in `--chaos` | Skip automatic act dog-breed, currency, music, palette, and pacified hygiene |
| `--no-fixes` | enabled in `--chaos` | Skip the per-arrival chaos fixes and the vanilla locks ([door-fixes.md](../../docs/door-randomizer/door-fixes.md)) |
| `--shuffle-dog-doors` | kept vanilla | Shuffle Dog-only doors (vents, Dog mazes) too ([door-fixes.md](../../docs/door-randomizer/door-fixes.md) §4.7) |
| `--shuffle-boss-rooms` | kept vanilla | Shuffle the doors of boss rooms too (§4.6) |
| `--room <hex,hex>` | all rooms | Restrict extraction to specific source rooms (e.g. `33,34`) |
| `--report <file>` | — | Write Markdown extraction, skip, and spoiler report |
| `--spoiler <file>` | — | Write JSON spoiler & allocation log |
| `--dry-run` | off | Run extraction, relocation, and post-patch verification in memory without writing a ROM |

## How It Works

1. **Classification:** Uses `buildWorldGraph` (`src/games/evermore/script-model/world-graph.ts`) and selects edges whose `shufflePool` is in `{coupled_door, shared_interior, selector_hub, one_way}`. Enter redirects, cutscenes, Windwalker flights, self-loops, and `attach_script` hooks stay untouched.
2. **In-place 5-byte replacement:** `0x22 load_map(x, y, map16)` is 5 bytes. Overwriting it in place with `0x29 <packed u24> 0x00` (`call` + `end`) keeps every script pointer, trigger table, and relative jump offset intact.
3. **4th-MB Extension (`ExtensionAllocator`):** Allocates relocated arrival scripts inside upper bank halves (`$8000..$FFFF`), never splits a script across a 64 KB bank boundary, and skips the `$80:D113` Mode 2 OOB read zone (`0x30E293..0x30E6D1`).
4. **Symmetric Chaos Pairing:** Every coupled 2-way pair `(A, B)` is shuffled via a fixed-point-free involution: for each new pair `(X, Y)`, exiting `X` calls `arrival(vanilla_partner(Y))` (landing in front of `Y`) and exiting `Y` calls `arrival(vanilla_partner(X))` (landing back in front of `X`).
5. **Shared `load_map`s:** triggers that reach one `load_map` with one landing are one door (the same trigger counted once per state branch, or several triggers): the first mutually paired edge owns every site, the rest follow it (`duplicate_branch_load_map`). A site the room's enter script reaches only by calling the room's own trigger script (`0xA4`) belongs to the trigger; that automatic exit follows the shuffled door.
6. **Chaos fixes:** `planArrivalFixes` asks `script-model/door-fixes.ts` for each arrival's fix (commands after the prep, a landing override) and for the transitions kept vanilla, which keep their own arrival (with their coupled partner). Vanilla extraction applies none of it. `arrivalScript` builds hygiene, prep, fix, `load_map`, end, for the randomizer and the walk harness alike.
7. **Post-Patch Verification:** Re-parses the patched 4 MB image with `ScriptRom` to verify every `0x29` target, extension `0x22` landing, trigger reachability, SNES checksum, and 2-way symmetry.

## Door walk

`walk-doors.mts` walks every exit trigger of the game headless and checks each arrival: did it land,
does the player get control after the walk-in, what does the music do. It then sends one exit of each
departure class into every arrival (the exit × entrance matrix). Results and their reading:
[docs/door-randomizer/door-walk.md](../../docs/door-randomizer/door-walk.md). `walk-classify.mts` turns
the walk into one decision per exit and per entrance (remove, cutscene, fix, keep, unverified):
[docs/door-randomizer/pool-decisions.md](../../docs/door-randomizer/pool-decisions.md).

```sh
npm run build:ts
npm run govern -- -- node tools/door-randomizer/walk-doors.mts --cross none            # the walk, ~20 min
npm run govern -- -- node tools/door-randomizer/walk-doors.mts --cross both            # + matrix, ~2.5 h
node tools/door-randomizer/walk-doors.mts --rooms 25,33 --cross none --json out/door-randomizer/walk-test.json
node tools/door-randomizer/walk-report.mts out/door-randomizer/walk-doors.json         # Markdown tables
node tools/door-randomizer/walk-classify.mts                                           # pool decisions → out/door-randomizer/pool.json
node tools/door-randomizer/walk-classify.mts --verdicts src/games/evermore/script-model/door-walk.json  # the World tab's Doors lens
npm run door:compat -- --split                                                       # the lens's colours, non-green listed
npm run govern -- -- node tools/door-randomizer/walk-doors.mts --cross none --edges 130,139 --merge-into out/door-randomizer/walk-doors.json  # re-walk some exits (minutes)
```

Re-walk exits with `--cross none`: `--classes-from` plus `--edges` also re-runs the whole hygiene matrix (all
arrivals × 11 classes, over an hour).

**The fix test** (`npm run door:test-fixes`, minutes): `walk-doors.mts --cross fixed --classes-from
out/door-randomizer/walk-doors.json` walks only up to three exits per departure class of the earlier walk,
then sends them into every arrival whose chaos fix has an untested plan (the `fixed` harness arrival is
exactly what chaos mode builds). Results accumulate in `out/door-randomizer/walk-fixed.json` with the plan
each arrival ran; `walk-classify.mts` folds them into `door-walk.json`. A failed plan makes the next one
(door-fixes.md §3): run `door:test-fixes` again until nothing is left to test. `--all-fixes` retests all.

`--verdicts` writes the decisions, the walk's own outcome and the matrix counts per transition (no ROM
bytes) into the checked-in `door-walk.json`. Regenerate it after a new walk; the World tab reads it for
the US ROM ([door-contract.md](../../docs/door-randomizer/door-contract.md)). The cross-act hygiene in
`src/games/evermore/door-randomizer/chaos.ts` encodes the door contract's `arrivalHygieneOps` (`script-model/door-contract.ts`): change the
rules there, not here.

- `walk-harness.mts` builds the harness ROM. Each extracted call site calls a stub (`SITE = edge id`),
  then the probe at `$B2:8000`. The probe writes `MARK = $A5A5` and waits while `ARRIVAL == $FFFF`.
  On a match it writes `MARK = $5A5A` and calls the chosen arrival.
  - `$B3:8000`+ holds a plain, a hygiene and (when it has one) a fixed arrival per extracted exit, plus a
    raw `load_map` for each room no extracted arrival reaches.
  - The scratch words are `$25FA`–`$25FF`, at the end of the save area, kept across `load_map`.
- `walk-emu.mts` drives the core: save/load, WRAM, `judgeArrival` (landing, control, music), the forced
  step-on and interact gates and the run cheat.
- `walk-fire.mts` fires one exit: the walk-ins, B presses and the cheats below; trigger rects; scene flags.
- `--arrivals 414,609` limits the matrix to some arrivals; `--rooms` limits the walk to some source rooms.
- `--edges 219,204` walks only those exits (plus the class representatives with `--classes-from`);
  `--merge-into out/door-randomizer/walk-doors.json` puts their exits and arrival runs into an earlier
  walk instead of writing a new file. Then run `walk-classify.mts --verdicts` again.
- **Gates.** Every exit is walked with its gate set: the preconditions that carry a write
  (`EdgePrecondition.set`: one flag, one cell read as a truth value, or one cell `==` / `!=` a constant) are
  written just before firing, so a branch a fresh save does not take (`ACT1_RAPTORS_FOUGHT`,
  `WINDWALKER_LOCATION_HELPER == 1`, `PRISON_TOWN_EXIT != 0`) fires as itself.
- **Cheats**, for exits a fresh save cannot reach (each exit's `cheats` lists the ones it needed; the
  World tab shows them in the walk's text):
  - *Teleport onto the trigger.* When no walk-in fires a step-on box (a wall, a closed door in the way),
    the character is put inside it (centre, then corners), the partner 12 px beside it (door scripts walk
    both to a spot and `wait` for both), and the step-on gate is forced: `$8F:B07E BNE` becomes `BRA` in
    the running ROM for up to 30 frames, until the latch `$2429` catches the box. The gate is written
    again every forced frame (room `0x18` clears `$22E9` bit 3 each frame). For B boxes: stand in or next
    to the box, face it, press B with the bit-15 test (`$8F:CE46 BEQ`) turned into `NOP`s.
  - *Run the trigger.* Last: the step-on table pointer (`$1064`, size `$1062`) points for one frame at a
    one-record table around the character, written at file `0x3FFFE0` (unused `$FF` fill, checked), with
    the trigger's id. Any step-on or B record runs where the character stands (Metroplex `0x48`'s
    terminals, whose B never reaches the box search).
  - *Skip first-visit scenes.* When no arrival into a source room gives control, it is entered again with
    every flag its enter script tests as `if! (!flag)` set (not `IN_ANIMATION`): 0x11 `$22DF` bit 6,
    0x5A `$2258` bit 0, … If that fails too, the landing with the scene running is kept and only the
    teleport is tried (it rarely fires: the gate does not run during a scene).
  - *Dog alone.* A Dog-only exit that does not fire gets `$2261` bit 1 (the Boy away) and is teleported
    again: the Dog-maze holes test it in a subroutine (`$98:8C46`) the graph's preconditions do not see.
- **Boot.** The harness skips the game's start, so it sets `JUNGLE_START_FLAGS_22AB` bit `$40` (the jungle
  landing played). Without it every arrival into `0x38` replays the landing and reads as a scene.
- `--own plain|hygiene|fixed|music` picks the arrival a walked exit runs. `music` is the music test: only
  the exits whose own connection keeps its song (`script-model/door-music.ts`), into the chaos arrival
  that keeps it. `judgeArrival` records `minVolume` and every song id seen until control (a restart dips).

Traps found while building it:
- **Move only the active character.** Stacking the Boy and the Dog on one spot blocks both.
- **Control means standing still on its own and moving under input.** A walk-in still running moves
  the Boy whatever the d-pad says.
- **Write the arrival index after the probe has matched.** Its table scan can run past one frame.
- **`load_map` x/y are 8-px units from the room's top-left.** Trigger rects are 16-px cells from the
  room origin.
