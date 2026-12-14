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
