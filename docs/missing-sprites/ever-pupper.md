# Act 0 Dog ("Ever Pupper" / Podunk Dog) — Missing Sprites Dossier

Tracker: [progress.md](progress.md) · Rules: [missing-sprites skill](../../.agents/skills/missing-sprites/SKILL.md)

## 1. Critical Naming & Visual Facing Trap

In Open Evermore, `animations.mts` names a metasprite after the **first** facing in 4-way order (`north`, `east`, `south`, `west`) that references it. Because three Act 0 animations declare `south: { "same_as": "north" }`, their South-facing sprites are stored under `*_north_*` filenames:

| Animation | Declared `facings` | What is **visually** drawn | What is **actually missing** |
|---|---|---|---|
| `dog/act0_idle` | `north` (1f), `east` (1f), `south -> north`, `west` (1f) | `act0_idle_north_0` faces **SOUTH** (eyes, nose, muzzle, chest visible) | **North** (1 frame) |
| `dog/act0_walk` | `north` (4f), `east` (4f), `south -> north`, `west` (4f) | `act0_walk_north_0..3` face **SOUTH** (front paws & face visible) | **North** (4 frames) |
| `dog/act0_bark` | `north` (2f), `east` (2f), `south -> north`, `west` (2f) | `act0_bark_north_1` faces **SOUTH** (head tilted up, mouth/muzzle forward) | **North** (1 new bark frame + `idle` North) |
| `dog/act0_run` | `north` (4f), `east` (4f), **`south -> east`**, `west` (4f) | `act0_run_north_0..3` face **NORTH** (back of head, pointed ears, saddle, curled tail, hind paws) | **South** (4 frames — running south plays East!) |
| `dog/act0_eating` | `north` (2f), `east` (2f), `south -> east`, `west -> north` | `north`/`west` face **WEST**; `east`/`south` face **EAST** | **North** & **South** (low priority; cutscene plays E/W) |

Crucially, **`act0_run_north_0..3` provides four genuine Square USA developer-drawn North-facing frames** of Ever Pupper. That gives `9/10` direct anatomical ground truth for reconstructing `act0_idle` North, `act0_walk` North, and `act0_bark` North.

## 2. 15-Slot Form Comparison (`characters/dog_forms/*.json`)

| Slot | `act0` (Podunk) | `act1` (Prehistoria) | `act2` (Antiqua) | `act3` (Gothica) | `act4` (Omnitopia) |
|---|---|---|---|---|---|
| `menu_sprite` | `null` | `shared/stand_south_0` | `dog/act2_idle_west_0` | `dog/act3_stand_3_3` | `shared/act4_idle_south_1` |
| `stand` | `act0_idle` (N=S trap) | `stand` | `act2_idle` | `act3_idle` | `act4_idle` |
| `walk` | `act0_walk` (N=S trap) | `walk` | `act2_walk` | `act3_walk` | `act4_walk` |
| `run` | `act0_run` (**S=E**) | `run` | `act2_run` | `act3_run` | `act4_run` |
| `slot_3` | *fallback `act1`* | `slot_3` | `act2_slot_3` | `act3_slot_3` | `act4_slot_3` |
| `knockback` | *fallback `act1`* | `knockback` | `act2_knockback` | `act3_knockback` | `act4_knockback` |
| `attack_0..3` | *fallback `act1`* | `attack_0` | `act2_attack_0` | `act3_attack_0` | `act4_attack_0/2/3` |
| `sniff` | *fallback `act1`* | `slot_9` | `act2_slot_9` | `act3_slot_9` | `act4_slot_9` |
| `sniff_look_around` | *fallback `act1`* | `slot_10` | `act2_slot_10` | `act3_slot_10` | `act4_slot_10` |
| `steered_still` | *fallback `act1`* | `sleep` | `act2_sleep` | `act3_sleep` | `act4_idle` |
| `idle_wait` | *fallback `act1`* | `sit` | `act2_sit` | `act3_sit` | `act4_idle` |
| `idle_wait_2` | *fallback `act1`* | `slot_13` | `act2_slot_13` | `act3_idle` | `act4_slot_13` |
| `slot_14` | `bark` (*fallback `act1`*, while `act0_bark` exists in `animate()`) | `bark` | `act2_bark` | `act3_bark` | `act4_slot_13` |

### Why Act 0 Uses Act 1's Animations (No Runtime Fallback Rule)

There is **no runtime fallback check** in the engine. `dog_load_form` (`$8F:9471`, pointer table `$8F:945F` / `$CF:945F`) unconditionally copies all 15 animation record pointers from the 40-byte form entry into WRAM (`$0AA2..$0AB8` on the Dog's character record and `$1443..$144D` for form slots 9–14), and companion AI routines (such as `ai_dog_sniff_command` at `$8F:D018`) load `$1443`/`$1445` directly without checking for `0`. When creating Act 0 (`act0.json`), Square cloned Act 1's entry as a template and only replaced `stand`, `walk`, and `run`, leaving Act 1's record IDs in the remaining 12 slots — which then draw using Act 0's `$B54B` palette loaded by `dog_load_form`.

This static table-reuse pattern is not unique to Act 0 or Dog forms: `act1_stick` reuses 13 of Act 1's slots, `act3` and `act4` reuse their own `idle`/`slot_13`, and the Boy's weapon loader `boy_load_weapon` (`$8F:81C9`, tables `$C4:3874`/`$C4:388E`) similarly reuses `boy/knockback` and per-school animation sets (except the Boy's `idle`/`idle_rare` slots support `0`/`null` on spears and bazooka). Only the Boy (`#0`) and the Dog (`#1`) have runtime variant/form swap tables; the remaining 140 characters use static `$8E` records only.

## 3. Perspective & Proportions from Sibling Dogs

Measured directly from exploded ROM metasprites (`16×16` = `L`, `8×8` = `S`):

| Form & pose | Facing | Chunks | Bounding box `(x, y)` | Size | Notes |
|---|---|---|---|---|---|
| `act0_idle` | Visually S | `2L+0S` | `x=[-5..6]`, `y=[-21..5]` | `12×27` | 238 px; upright ears, 2-px dark nose, centered paws + shadow |
| `act0_idle` | W / E | `2L+4S` | `x=[-14..12]`, `y=[-18..3]` | `27×22` | 329 px; E is horizontal flip of W |
| `act0_run` f0 | Visually N | `2L+0S` | `x=[-6..5]`, `y=[-18..9]` | `12×28` | 254 px; back of head, curled tail, hind legs extended |
| `act0_run` f1 | Visually N | `2L+2S` | `x=[-7..5]`, `y=[-27..8]` | `13×36` | 333 px; airborne stretch (`step 15` leap) |
| `act0_run` f2 | Visually N | `2L+0S` | `x=[-6..5]`, `y=[-24..3]` | `12×28` | 254 px; back view landing |
| `act0_run` f3 | Visually N | `2L+2S` | `x=[-7..7]`, `y=[-22..8]` | `15×31` | 269 px; gathered hind-paw tuck |
| `act1 stand` | N / S | `2L+4S` | `y=[-25..3]` / `y=[-25..2]` | `21×29` / `23×28` | N matches S height within 1 px and keeps same chunk budget |
| `act2 idle` | N / S | `2L+0S` | `y=[-26..5]` / `y=[-25..5]` | `11×32` / `12×31` | N matches S height within 1 px; identical `2L+0S` budget |
| `act3 idle` | N / S | `2L+0S` | `y=[-25..6]` / `y=[-23..7]` | `15×32` / `16×31` | N matches S height within 1 px; identical `2L+0S` budget |

Perspective takeaways:
- The camera looks down at roughly a **35–45° top-down 3/4 oblique angle**.
- When facing **North**, the top of the sprite (`y ≈ -22..-13`) shows the crown of the head and back of the pointed ears (with inner-ear rim hidden), the middle (`y ≈ -13..-3`) shows the neck scruff and arched back, the rump (`y ≈ -6..0`) carries the curled tail tip slightly above the hip line, and the bottom (`y ≈ -2..+5`) shows the two hind legs/paws with the ground shadow underneath (`y ≈ +3..+5`).
- When **running South**, the sprite stays in a `12–15 px` wide vertical column (`2L+0S` / `2L+2S`), showing the front face/ears lifting slightly at apex, chest and front paws reaching forward/down during extension, and hind paws tucking behind on gather.

## 4. Fixed Palette (`palettes/sprites/dog_act0.json`)

| Index | Hex | Role |
|---:|---|---|
| `0` | `#386070` | Transparent background |
| `1` | `#f0f0f8` | Brightest highlight (muzzle, chest, inner ear, paw tips) |
| `2` | `#c0b0a0` | Light warm tan fur |
| `3` | `#989080` | Mid warm tan fur |
| `4` | `#807868` | Shaded warm tan fur |
| `5` | `#686050` | Deep tan shadow |
| `6` | `#b8b8c0` | Cool off-white highlight |
| `7` | `#989898` | Light neutral grey |
| `8` | `#808080` | Mid neutral grey |
| `9` | `#606868` | Dark slate grey |
| `10` | `#808090` | Light cool grey-blue |
| `11` | `#606870` | Mid cool slate |
| `12` | `#484858` | Dark cool outline / ear back |
| `13` | `#303038` | Near-black outline |
| `14` | `#282828` | Darkest outline / ground shadow |
| `15` | `#000000` | Pure black (eyes, nose, shadow core) |

## 5. Reconstruction Specs (`x/10` Confidence)

1. **`act0_idle` North (`9/10`, 1 frame, `2L+0S` at `(-7, -23)`)**:
   - Reference: `act0_run_north_0` & `act0_run_north_2` (North anatomy) + `act0_idle_north_0` (South standing height `y=[-21..5]`) + `act2`/`act3` North idle.
   - Calm standing back view, feet planted evenly at `y=+3..+5`, tail curled cleanly against rump.
2. **`act0_walk` North (`9/10`, 4 frames, `2L+0S` each at `(-7, -23)`, ticks `8, 8, 8, 7`, `step 4`)**:
   - Reference: `act0_walk_north_0..3` (South walk cadence/ear bounce) + `act0_run_north_0/2` (North anatomy & brown saddle) + `act2_walk` North.
   - Centered consistently around `midX ≈ -0.5..0.0` with a ground-anchored shadow and unflipped brown saddle; 4-phase alternating hind-leg gait: (0) settled, left leg planted (`y=+1`), right leg lifted (`y=-1`); (1) body `+1px`, left leg extended back (`y=+2`), right leg tucked forward & shaded (`y=-2`); (2) settled, right leg planted, left leg lifted; (3) body `+1px`, right leg extended back (`y=+2`), left leg tucked forward & shaded (`y=-2`).
3. **`act0_bark` North (`8.5/10`, 2 frames: `idle` North + 1 new bark frame, `2L+0S` at `(-7, -23)`, ticks `26, 6`)**:
   - Reference: `act0_bark_north_1` (South), `act0_bark_west_1` (head raised 1–2px, ears angled back, tail lifted), `act0_idle_north_ai_0`.
   - Also wire `characters/dog_forms/act0.json` `slot_14` from `animations/dog/bark` to `animations/dog/act0_bark`.
4. **`act0_run` South (`8/10`, 4 frames, `2L+0S` / `2L+2S`, ticks `6, 6, 6, 5`, `step 15`)**:
   - Reference: `act0_walk_north_0..3` (South face/chest/paws), `act0_run_west_0..3` (4-frame bounding gallop timing & body pitch), `act0_run_north_0..3` (vertical leap envelope & `2L+0S`/`2L+2S` budget), `act2_run`/`act3_run` South.
   - Frame 0: front push-off; Frame 1: airborne stretch with ears lifted and forepaws reaching down; Frame 2: landing impact; Frame 3: compact mid-stride tuck.
5. **`dog_forms/act0.json` `menu_sprite` (`9/10`, 0 new tiles)**:
   - Wire existing `sprites/metasprites/dog/act0_idle_west_0` so the behaviour menu displays Ever Pupper instead of nothing (`null`).
6. **Remaining 8 Act 0 animations replacing Act 1 fallbacks (`act0_sleep`, `act0_sit`, `act0_idle_wait_2`, `act0_knockback`, `act0_attack_0`, `act0_dodge`, `act0_sniff`, `act0_sniff_walk`)**:
   - All 8 are authored at `2L+0S` (N/S/`sleep`) and `4L+0S` (W, with E via `flip_x`) in the locked `dog_act0` palette, matching Ever Pupper's `act0_idle_west_0`, `act0_eating_north_0` (nose-to-ground head-down pose), and `act0_run_north_0` proportions.
   - All 14 directional animations in `act0.json` have 4/4 unique N/E/S/W facings (`act0_sleep` is 1-way `any`) and `0` Act 1 fallbacks.

## 6. Open Evermore Patch (`tools/open-evermore/demos/ever_pupper/`)

The complete 15-slot Act 0 Dog patch lives cleanly in git as the Open Evermore demo `ever_pupper` (declarative JSON + `writeSpriteBlocks` indexed block rows + metasprites + animations, zero raw PNGs or ROM bytes committed):

```sh
node tools/open-evermore/open-evermore.mts demo apply ever_pupper <exploded-dir> [--no-scene]
node tools/open-evermore/open-evermore.mts implode <exploded-dir>
```

### Engine Struct & ROM Facing-Mode Findings

- **Base Record (`$8E`, 12 slots, `+0x32..+0x48`) + Variant Extensions:**
  - All 142 characters share the 12-slot Base Record (`Idle`, `Walk`, `Run`, `Attack Lvl 0..3`, `Knockback`, `Death`, `Death with spoils`, `Cast`, `Dodge`).
  - Boy Weapons (`$8F:81C9`, `$C4:3874`/`$C4:388E`) overwrite 9 Base slots (leaving `Cast`) and add **2 Boy-only extension slots**: `+$1A` `Idle Fidget` (`$7E:1460`) and `+$1C` `Idle Fidget (rare)` (`$7E:1462`, `null` on spears/bazooka).
  - Dog Forms (`$8F:9471`, `$CF:945F`) overwrite 9 Base slots (`Idle`, `Walk`, `Run`, `Dodge`, `Knockback`, `Attack Lvl 0..3`) and add **6 Dog-only extension slots** (`$7E:1443..$7E:144D`): `Sniff`, `Sniff Walk`, `Sleep`, `Sit`, `Idle Fidget`, `Bark` (**15 slots total per Dog form**).
- **ROM Facing Modes (783 vanilla animation groups):** Not only 1 or 4 — record byte `+3` encodes **1-way** (`any`, 488 anims), **4-way** (`flags & $40`, 274 anims, all directional Boy/Dog animations), and **8-way** (`flags & $80`, 21 anims, e.g. FootKnight, Guard Bot, Black Lizard, Bone Snake, ForestDrake, Rat, Tentacle Whip).

## 7. WRAM Forward-Lookup Overflow Root Cause & Fix (`$7E:97A9` → `$7E:CE00`)

### Root Cause

Holding R (sniff) and walking around in Brian's room crashed/corrupted background VRAM and sprites due to a **WRAM table overflow in Bank `$80`**, not VRAM exhaustion:

- Five Bank-`$80` instructions read/write the 16×16 sprite block forward cache lookup table `TIER2_TILE_SLOT_LOOKUP` at **`$7E:97A9`** (`$80:923D`, `$80:924B`, `$80:93D9`, `$80:93E7`, `$80:9721` — operands at `$80:923E`, `$80:924C`, `$80:93DA`, `$80:93E8`, `$80:9722`).
- Immediately after `$7E:97A9` (`4,783` bytes) sit the 96-slot 16×16 VRAM cache control tables:
  - **`$7E:AA58..$7E:AB17`** (`192` bytes, offset `4,783`): `TIER2_CACHE_SLOT_TILES` (`u16[96]`, slot → block ID)
  - **`$7E:AB18..$7E:AB77`** (`96` bytes, offset **`4,975`**): `VRAM_TILE_LRU_PREV`
  - **`$7E:AB78` / `$7E:AB79`**: `VRAM_TILE_LRU_HEAD` / `VRAM_TILE_LRU_MOST_RECENT`
  - **`$7E:AB7A..$7E:ABD9`** (`96` bytes): `VRAM_TILE_LRU_NEXT`
  - **`$7E:ABDE..$7E:ADFD`**: Low/High OAM buffers (`LOW_OAM_TABLE_BUF` / `HIGH_OAM_TABLE_BUF`)
- Vanilla already has `4,854` 16×16 blocks (`0..4853`), spilling 71 bytes into `TIER2_CACHE_SLOT_TILES[0..35]` (harmless cache misses).
- Adding `134`+ custom blocks (`id = 4854..4987`) pushed block IDs past **`4,975`**: every cache update for `id >= 4975` (`act0_sniff_walk_west_ai_3_right`, `act0_sniff_west_ai_0..2`, `act0_walk_north_ai_0..3`) wrote directly into **`$7E:AB18..$7E:AB24` (`VRAM_TILE_LRU_PREV[0..12]`)**.
- Why `2H` packing (`v0.572.1`/`v0.572.2`) only masked it: reducing block count shifted which animations landed at `>= 4975`, rather than fixing the `4,975` WRAM ceiling.
- **MesenCE reproduction (before fix):** Walking while holding R collapsed the 96-slot 16×16 LRU queue (`free + used`) `96 → 82 → 70 → 39 → 25 → 17` with doubly-linked list cycles (`cyc=true`); once `head` hit sentinel `$60`/`$61`, `obj_16x16_tile_allocate` indexed past `$80:9539` and VBlank DMA overwrote BG VRAM and the Boy's sprite tiles.

### Fix (`tools/open-evermore/evermore/codecs/sprite-blocks.mts` + `map/us.json`)

- Declared the 5 16-bit WRAM forward-lookup operand sites for both `sprite_blocks_16` (`$7E:97A9`) and `sprite_blocks_8` (`TIER1_TILE_SLOT_LOOKUP` at `$7E:7D51`: `$80:915F`, `$80:916D`, `$80:9330`, `$80:933E`, `$80:A4D9`, where `id >= 6484` would similarly clobber `OBJ_TILE_LRU_PREV` at `$7E:96A5`).
- When `count <= vanilla`, implode keeps the vanilla operands (`$7E:97A9` / `$7E:7D51`) so G0 SHA-1 is unchanged.
- When `count > vanilla`, implode automatically relocates the 5 16-bit operands into tested-free Bank `$7E` WRAM starting at **`$7E:CE00`** (leaving `$7E:AE00..$7E:CDFF` untouched for multiplayer/randomizer, and enforcing `< $7E:FFFE` to protect `SCRIPT_VM_ZERO_WORD`).
- **MesenCE verification (after fix):** `demo verify ever_pupper --asar` passes all 5 checks (`entered_brians_room`, `dog_form_index_4`, `sprites_and_nmi`, `lru_16x16_intact`, `screenshot_rgb`, Asar byte-exact), and an 1,850-frame Brian's-room stress test (holding R while walking all 4 cardinals + diagonals + standing + running with B) held `minTotalLru = 96`, `cycles = 0`, `badDma = 0`, and `bgDiffs = 2` (normal room animation, zero VRAM corruption).

## 8. `act0_sniff` & `act0_sniff_walk` Rework

- **`act0_sniff` (in-place sniffing):**
  - **W / E:** Upgraded from `2H` (`32×16`, which chopped off the upright pointed tail at `y=-12`) back to **`4L+0S`** (`bounds: -16, -24, 32, 32`) derived directly from vanilla `act0_eating_north_0/1`. Hindquarters (`tr` + `br`), upright tail (`y=-16`), front paws, and ground shadow (`y=+1..+3`) are 100% locked across `f0..f2`; only the snout/ear tip shifts subtly (`16 px` diff `f0→f1`, `47 px` diff `f0→f2`). Replaced jerky `0→1→2→0` (`sleep 4`) with smooth ping-pong `0→1→0→2` (`sleep 7, 7, 7, 8`).
  - **N:** Grounded feet/shadow to `y=+1..+5` (previously floating at `y=-18..-1`), rounded shoulder/nape dome at `y=-18`, locked `bot` block identically across `f0..f1`, calmed cadence from `sleep 4, 3` shiver to `sleep 8, 7` (`12 px` subtle ear/nape breath).
  - **S:** Grounded paws/shadow to `y=+1..+5` (previously floating at `y=-17..0`), locked rump, arched saddle, tail tip, planted front paws, and shadow at `x=[-5..7]` across `f0..f2` (eliminating the `156/191 px` whole-body horizontal wobble), sweeping only muzzle/cheeks 1 px left/right (`0→1→0→2`, `sleep 7`).
- **`act0_sniff_walk` (sniff walking):**
  - **W / E:** Upgraded to **`4L+0S`** with full upright pointed tail (`y=-16`), lowered sniffing head, grounded shadow fixed at `y=+1..+3` across all 4 frames (no sprite+shadow hop), and a genuine 4-phase alternating quadruped walk cycle modeled on `act0_walk_west_0..3` (bright `6/7/8` near legs, darker `9/B/C` far legs, clear air gap on passing frames `f1`/`f3`).
  - **N:** Lowered head/shoulders (`y=-18`, distinct from upright `act0_walk` N `y=-21`) with bold 4-phase alternating hind-leg stride (`y=-2..+4`) over grounded shadow `y=+2..+5`.
  - **S:** Grounded paws/shadow at `y=+1..+5` with bold 4-phase alternating front-paw reach/tuck (`3–4 px` vertical separation matching `act0_walk` S) and subtle 1 px nose counter-sway (`sleep 8, 8, 8, 7`, `step 2!`).

## 9. Animation Quality & Style-Match Evaluation

Evaluated across all 12 custom Ever Pupper animations (covering all 14 reconstructed/replaced directional + 1-way slots) on 1×/4× audit sheets and in-game MesenCE captures (`out/missing-sprites/previews/`):

| Animation | Slot(s) | Naturalness | Style Match | Strengths & Remaining Polish Notes |
|---|---|---:|---:|---|
| `act0_idle` N | `stand` | 9.0 / 10 | 9.0 / 10 | Derived from vanilla `act0_run_north_0`; exact saddle, ears, tail, grounded `y=+5` shadow. |
| `act0_walk` N | `walk` | 9.0 / 10 | 9.0 / 10 | Crisp 4-phase alternating hind-leg stride, unflipped saddle, zero jitter, grounded shadow. |
| `act0_sniff` (N/E/S/W) | `sniff` (`slot_9`) | 8.5 / 10 | 9.0 / 10 | Reworked: grounded baselines, intact tail, locked hindquarters/paws, calm ping-pong sniff matching `act0_eating`. |
| `act0_sniff_walk` (N/E/S/W) | `sniff_look_around` | 8.5 / 10 | 8.5 / 10 | Reworked: full `4L` silhouette, lowered head in all 4 facings, true 4-leg gait with near/far shading. |
| `act0_run` S | `run` | 8.5 / 10 | 8.5 / 10 | Verified `🟩` in-game; lively 4-frame bounding gallop matching `act0_run` W/N leap arc. |
| `act0_bark` N | `slot_14` | 8.5 / 10 | 8.5 / 10 | Clean head/ear/tail lift from `act0_idle` N; clear 1× silhouette and authentic `sleep 26, 6` cadence. |
| `act0_sit` (N/E/S/W) | `idle_wait` | 9.0 / 10 | 9.0 / 10 | User-selected (`options_05_v3` #3): compact S paws, calm neutral muzzle, N tail drape, cohesive W/E profile. |
| `act0_attack_0` (N/E/S/W) | `attack_0..3` | 9.0 / 10 | 9.0 / 10 | User-selected (`options_10` #10): 5-frame Act 1 savage lunge homage with intact Act 0 face and open biting jaw. |
| `act0_dodge` (N/E/S/W) | `slot_3` | 9.0 / 10 | 9.0 / 10 | User-selected (`options_09_v2` #6): 3-frame double-skip evade hop (`sleep 7, 5, 7`) with 100% intact Act 0 face. |
| `act0_sleep` (`any`) | `steered_still` | 9.0 / 10 | 9.0 / 10 | User-selected (`options_06_v11` #4): belly-up pupper with skyward-tilted snout, tiny sleeping blep, dreaming paddle, and cozy breath. |
| `act0_knockback` (N/E/S/W) | `knockback` | 9.0 / 10 | 9.0 / 10 | User-selected (`options_08_v3` #3): 2-frame airborne arched recoil (`step -16!, -12!`) transitioning into dug-in skid-brake landing (`step -8!, -4!, 0!`). |
| `act0_idle_wait_2` (N/E/S/W) | `idle_wait_2` | 9.0 / 10 | 9.0 / 10 | User-selected (`options_07_v2` #9): 5-frame playful puppy sneeze ("Ah-... CHOO!") followed by quick fur shake, built on `act0_sit` #3. |
| `act0_sniff` (N/E/S/W) | `sniff` | 8.5 / 10 | 8.5 / 10 | User-selected hybrid: S (`options_11_v7` #5 double-sniff nod + 3D eye/nose turn + brisk tail wag) + N/W/E (`options_11_v5` #3 curious head-turn + fast tail wag). |
| `act0_sniff_walk` (N/E/S/W) | `sniff_look_around` | 8.5 / 10 | 8.5 / 10 | User-selected (`options_12_v3` #10): 4-frame relaxed-back W/E stride + alternating S front & subtle hind-paw steps + head sweep & tail wag (`sleep 9, 9, 9, 8`). |

**Overall verdict:** All 12 custom/reconstructed Act 0 Dog animations were iteratively reviewed and user-selected from 10-option animated GIF sets, baked into `tools/open-evermore/demos/ever_pupper/`, and verified in MesenCE (`0` WRAM/VRAM corruption, `0` Act 1 fallbacks).
