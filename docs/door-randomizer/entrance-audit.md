# Door Randomizer — Entrance, Stuck & Music Audit

Back to [README.md](README.md) · [progress.md](progress.md) · [world-tab-audit.md](world-tab-audit.md).

Followed up by the [door walk](door-walk.md) (2026-12-07): every exit walked in its own room and an exit × entrance matrix.

Empirical + static audit of all **395** extracted doors (`tools/door-randomizer/extract.mts`) run in headless `snes9x2005-wasm` (`tools/door-randomizer/audit-entrances.mts`) and across the `395 × 395 = 156,025` exit/entrance combinations.

---

## 1. Summary

| Check | Result | Details |
|---|---|---|
| Total extracted doors | **395** (`408` call sites, `99` skipped) | `runDoorRandomizer(rom, { chaos: false, crossActFix: true })` |
| Headless `snes9x2005-wasm` entrance run | **311 `OK`**, **74 `HARD_STUCK`**, **10 `TRAPPED_POCKET`** | Entered from `0x25 step-on#10` into each of the 395 relocated arrival scripts |
| True OOB / wall-stuck landings | **7** entrances (`area = 0`, `pass = -1`) | `#24`, `#39`, `#215`, `#219`, `#307`, `#609`, `#611` walked off-map or landed OOB |
| Missing `TRANSITION_ENTER_DIRECTION` (`$7E:238F`) | **29** entrances | `edge.enterDirection !== null` in `WorldGraph`, but `prepBytes` had no `ENTER_DIR` write |
| Missing `IN_ANIMATION` (`$7E:22EB:5`) | **32** entrances | `prepBytes` did not set `IN_ANIMATION = 1` (`19` had `prepBytes.length === 0`) |
| `TRAPPED_POCKET` (`<= 24` px non-exit move) | **10** entrances | `3` were still finishing entrance walk (`#71`, `#152`, `#340`); `7` hit tight pockets/triggers |
| Cutscene / Boss / Dog-controlled `HARD_STUCK` | **26** rooms (`67` edges) | Fresh save (`GAME_STARTED = 0`) triggers first-visit cutscenes, boss intros, or Dog-only rooms (`0x71`–`0x73`, `0x7D`) |
| Music bugs in emulator (`crossActFix: true`) | **0** silent/fading (`songId = 0` or `$9B >= 0x80`); **4** unconsumed `CHANGE_MUSIC` | `#156`, `#190`, `#407` (`0x38`) and `#218` (`0x5C`) play song `8` but leave `$7E:238D = 1` |

---

## 2. Why the Boy Gets Stuck After Entrance Animations

### 2.1 Root Cause 1: Missing `prepBytes` (`IN_ANIMATION` & `TRANSITION_ENTER_DIRECTION`)

`extractEdgeExitScript` fails to unfold `IN_ANIMATION = 1` (`$7E:22EB:5`) and `TRANSITION_ENTER_DIRECTION` (`$7E:238F`) when they live inside a `global` or shared subroutine:
- **19** extracted doors have `prepBytes.length === 0` (`prep = []`).
- **29** extracted doors have `edge.enterDirection !== null` yet `existingWrites.hasEnterDir === false`.
- **32** extracted doors do not set `IN_ANIMATION = 1` in `prepBytes`.

When `buildCrossActHygiene` sees `!existing.hasEnterDir`, it emits `TRANSITION_ENTER_DIRECTION = 0`. Combined with the departure script's `walk_by_direct` or missing `IN_ANIMATION`, the Boy walks in the wrong direction or off the map boundary:

| Edge | Vanilla Route | `enterDirection` | Landed Tile (Local / Map Size) | Why It Stuck |
|---|---|---|---|---|
| `#24` | `0x06 -> 0x64` Pyramid cave below | `4` | `(10, 20)` / `21x18` | `prep = []` → walked off bottom of map (OOB) |
| `#39` | `0x06 -> 0x2F` Horace's camp | `4` | `(42, 58)` / `65x57` | `prep = []` → walked off bottom of map (OOB) |
| `#215` | `0x37 -> 0x7A` Ivor Tower sewer outlet | `null` | `(22, 3)` / `17x22` | `TRANSITION_ENTER_DIRECTION = 5` → walked off right edge (OOB) |
| `#219` | `0x38 -> 0x25` Fire Eyes' village | `4` | `(44, 60)` / `63x58` | `prep = []` → walked south off bottom of map (OOB) |
| `#307` | `0x43 -> 0x44` Omnitopia greenhouse | `5` | `(126, 127)` / `45x59` | `load_map(252, 255, 0x44)` OOB without duct/transporter state |
| `#609` | `0x7C -> 0x7D` Ebon/Ivor inside | `4` | `(8, 72)` / `109x70` | `HUT_HOUSE_TO_ENTER = 5` only; missing `ENTER_DIR` → walked off bottom |
| `#611` | `0x7C -> 0x7D` Ebon/Ivor inside | `4` | `(28, 72)` / `109x70` | `HUT_HOUSE_TO_ENTER = 5` only; missing `ENTER_DIR` → walked off bottom |

**Also affected (`prep = []`):** `#414` (`0x5E -> 0x5D` courtyard south, Verminator gate north, `dir = 3`), `#417`/`#418` (`0x5F -> 0x5D`, `dir = 3`), `#30` (`0x06 -> 0x05`, `dir = 1`), `#114` (`0x1B -> 0x0A`, `dir = 1`), `#194`/`#195` (`0x35 -> 0x69`/`0x59`, `dir = 3`), `#352` (`0x4F -> 0x2E`, `dir = 5`), `#451` (`0x68 -> 0x30`, `dir = 13`), `#595`–`#599` (`0x7B -> 0x74`, `dir = 3`).

### 2.2 Root Cause 2: Gated / One-Way / Tight Pocket Entrances (`TRAPPED_POCKET`)

10 entrances moved `<= 24` px in all non-exit directions during the 40-frame movement test:
- **3** (`#71 -> 0x0D`, `#152 -> 0x51`, `#340 -> 0x48`) had identical distances in all 4 directions (`11`, `16`, `17`–`19` px), meaning the entrance walk/cutscene was still running after the 120-frame settle window.
- **7** hit tight geometry or immediate return triggers:
  - `#91 -> 0x67` Bugmuck outside `@ (115, 52)`: `UP:5 DOWN:4 LEFT:17 RIGHT:24!`
  - `#155 -> 0x41` Jungle north `@ (7, 77)`: `UP:21 DOWN:24! LEFT:17 RIGHT:16`
  - `#181 -> 0x68` Crustacia outside `@ (48, 36)`: `UP:1! DOWN:20 LEFT:9 RIGHT:16.5`
  - `#402 -> 0x59` Quicksand Field `@ (1, 42)`: `UP:13 DOWN:13 LEFT:10! RIGHT:16`
  - `#404 -> 0x25` Fire Eyes' village `@ (125, 101)`: `UP:22 DOWN:20 LEFT:9 RIGHT:0`
  - `#436 -> 0x69` Volcano path `@ (107, 131)`: `UP:5 DOWN:20 LEFT:1 RIGHT:25!`
  - `#589 -> 0x77` Mungola puppet show `@ (57, 21)`: `UP:5 DOWN:12 LEFT:8 RIGHT:49!`

### 2.3 Root Cause 3: First-Visit Cutscenes & Dog-Controlled Rooms (`67` edges across `26` rooms)

On a fresh `GAME_STARTED = 0` save, `26` open-collision rooms reported `boyMove = 0` in the Boy-only movement check because:
- **Dog-controlled rooms (`25` edges):** `0x71` (15), `0x72` (5), `0x73` (1), `0x7D` (4) — Ivor Tower Dog maze controls `$7E:4F23`/`$7E:4F25` (Dog), not `$7E:4EA3`/`$7E:4EA5` (Boy).
- **Boss / story cutscenes (`42` edges):** `0x09` (Aegis), `0x18` (Thraxx), `0x1D` (Vigor), `0x22` (Dark Forest), `0x2F` (Horace's camp), `0x43` (Omnitopia control room), `0x4D` (Nobilia palace), `0x51` (Fire Eyes' village huts), `0x5E` (Verminator front room), etc.

---

## 3. Music Bugs Across Exit × Entrance Combinations

Static analysis of all `395` departures × `395` arrivals (`156,025` combinations):

1. **Departures:** `239` departures call `0x59 music_fade_out` (via `global 33` / `38` etc.), `156` do **not**, and `13` call `0x86 music_volume` (e.g., `0x51` huts restoring 100% volume on exit, `0x1C -> 0x0A`, `0x30 <-> 0x68`, `0x34 -> 0x33`).
2. **Target room `enter` scripts:** All `395` extracted arrivals target rooms that contain `0x33 change_music` somewhere in their `enter` script. Only **2** extracted arrivals target rooms with `!checksChangeMusic`:
   - `edge#119 -> 0x1D` (Nobilia Colosseum Vigor fight — plays boss music unconditionally)
   - `edge#325 -> 0x4A` (Omnitopia final boss room — plays boss music unconditionally)
3. **Why `crossActFix: true` prevents silence in Chaos Mode:** `buildCrossActHygiene` prepends `music_volume(0xFF)` + `music_fade_out()` + `CHANGE_MUSIC = 1` whenever `targetRoom.checksChangeMusic && !existing.hasChangeMusic`. In the 395-entrance emulator run, **0** entrances ended with `songId === 0` or `musicFade ($9B) >= 0x80`.
4. **Remaining music quirks / latent bugs:**
   - **Unconsumed `CHANGE_MUSIC` (`$7E:238D = 1`):** `0x38` (`#156`, `#190`, `#407`) and `0x5C` (`#218`) switch to song `8` without clearing `$7E:238D` to `0`.
   - **Latent `extract.mts:222` bug:** `scanExistingWrites` sets `state.hasChangeMusic = true` on `0x59 music_fade_out` as well as `$238D` writes. Currently `0` arrivals have `0x59` without `$238D = 1`, but if any future arrival has `0x59` alone, `buildCrossActHygiene` would skip `CHANGE_MUSIC = 1` and fade to silence.
   - **Without `--cross-act-fix`:** Pairing any of the `239` fading departures with an arrival that lacks `CHANGE_MUSIC = 1` fades music to silence; pairing any of the `156` non-fading departures with an arrival that lacks `CHANGE_MUSIC = 1` leaves the previous act's music playing.

---

## 4. Next Fixes

1. **Synthesize missing `IN_ANIMATION` and `TRANSITION_ENTER_DIRECTION` in `extract.mts`:** When `edge.enterDirection !== null && !existingWrites.hasEnterDir`, emit `TRANSITION_ENTER_DIRECTION = edge.enterDirection` (and `IN_ANIMATION = 1` if missing) instead of letting `buildCrossActHygiene` zero `ENTER_DIR` to `0`. This directly fixes the OOB/wrong-direction landings (`#24`, `#39`, `#219`, `#414`, `#609`, `#611`, etc.).
2. **Track Dog movement (`$7E:4F23`/`$7E:4F25`) in `audit-entrances.mts`:** Measure both Boy and Dog displacement so Dog-only rooms (`0x71`–`0x73`, `0x7D`) are verified empirically too.
3. **Separate `0x59` from `$238D` in `extract.mts:222`:** Only set `hasChangeMusic = true` when `$238D` (`CHANGE_MUSIC_ADDR`) is actually written.
