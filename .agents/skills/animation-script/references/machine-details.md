# The animation machine: motion, projectiles, hits, palettes

Part of the `animation-script` skill.

- **Motion** (`runAnimation(rom, script, facing)`): `step n` moves `(n + f) >> 2` px
  with `f` dithering 0, 3, 1, 2 (`$0F36`), so n/4 px per tick on average, along
  `$8FAF18`. Height `+0x1E` is in **1/16 px**; gravity at `$8FAFF5` is
  `h += v - 1; v -= 1`, landing at ≤ 0. `wait_landed` holds a frame while airborne.
  Height and z-speed belong in loop detection, position does not. Don't wrap-merge a
  run that moves.

- **Projectile flight** (`projectileFlight`): setup `+0x08` (2/4 straight, `0x16`/`0x18`
  aimed at the target, 6 the boomerang ellipse), per-tick behaviour `+0x0C` (`0x0E` gravity
  until height < 0, `0x12`/`0x1A` lifetime `+0x10`, `0x10` orbit). Projectile damage is
  a **16×16 hit test every tick alive**, not a `strike` command.
- **Hit test** (`src/games/evermore/maps/hit-test.ts`): hurt region = half-size radius **centred on the
  feet**. Heights must satisfy −40 px ≤ target − attack < 30 px. Don't apply `hurtbox`
  (`0x50`) offsets until the Boy's −132/−144 is explained.
- **Dog forms** (`src/games/evermore/sprites/dog-forms.ts`): 6 entries via `$CF945F`, palette at
  header +6, 15 slots, named only where an id or the Dog's record names them. The
  Dog's own fields are the Act 1 wolf: draw them in its own palette, not the form's.
- **`0x4B` = `palette $p`** (`$90CD80`, the projectile palette loader): a script that
  loads one is drawn in it (`VmResult.palette`), ahead of any owner or inference. In the
  game it also writes the slot to `+0x75`, the entity's **home** palette slot, so the
  entity keeps those colours after the animation (`runtime_stats.md` § Three palette fields).
  `ANIMATION_PLACEHOLDER` ids belong to character #25 (`$BDB2`).
- **`0x5D` = `effect_done`**: alchemy effects signal their spell; when the next byte is
  another record's script the VM stops there (otherwise it plays that record, e.g. a rocket).
- **Attack level = stamina**: < 100% → `+0x38`, 100% → `+0x3A`, 200% → `+0x3C`, 300% → `+0x3E` (`$9082D8`).
  Power (`$8FC02B`): < 50% ÷4, < 100% ÷2, ×1, 200% ×2, 300% ×4.
- **Diagonal movement** (`$8FAD51` via `$8FAF18`): the full step on x **and** y, no √2.
  Four-pose walks play E's/W's script on diagonals, so NE climbs at E's speed, faster
  than N. Measure speed per facing (all 8), never assume diagonals are cardinals scaled.
- **Attacks round the facing** (`$908343`): a four-pose attack record writes
  `$90815B[facing]` back to `+0x22`, so steps and projectiles go E/W, never diagonal.
  Other animation starts keep the diagonal.

- **Segments**: `0x57` (`2 + 4·groups` bytes, read with `segmentsAt`) lists a body's
  segment sprites; `0x59` (always 7 bytes) places one. Widths of variable commands come
  from `lengthAt(rom, p)`, never from `opcode().length` alone.
- **`mode` bits** (`+0x16`) are named in `MODE_BITS` (`maps/animation-opcodes.ts`) from the code that
  tests them; the table and the unread bits are in `docs/entities/animation_script.md` § The mode word.
  `$20` = invulnerable. Procs 2 and 6 consume a projectile on hit; 4 pierces.
- A script with no `sprite` keeps the previous one: pass `initialSprite`. A run still
  airborne at `loop` continues; play from `loopFrom`.
- Entries that came from the Gemini pass (`0x48`–`0x4A`, `0x58`, `0x59`, the weapon
  table's "charging stance", the "upward-anchored" hurt box) were wrong. Re-derive any
  opcode or field claim from its handler before trusting it.

- **Segment easing**: `0x59` sets a target; `0x58` (`$8FC905`) eases current toward it
  each tick it runs; draw at current. Head = segment 0, drawn in front. Hurt offset
  follows the head. Segment state belongs in loop detection.
- **Hurt offsets** (`+0x42/+0x44`, set by `hurtbox` and `segment_step`) are applied, except
  for the Boy and Dog.
- **Hit cooldown**: the same attacker re-hits only after 21 ticks (`+0x36/+0x38`).
  Knock-back is not invulnerable.
- Character record fields and their readers: `docs/entities/character_table.md`.

- **One-shots** (attack, damage, death, cast — record fields from `+0x38` on) pass
  `oneShot`: still airborne at `loop`, they hold their last frame until they land.
- everscript's `03_sprites.evs` names entity and record fields; it agrees on most and is
  one byte off on `CHARGE_RATE`, and wrong on `+0x46` (casting, not running). Check
  the code before trusting either.

- **Contact damage**: mode `& $C000` + a body blocked by another (`bodiesTouch`:
  `2|dy| < r₁+r₂`, `|dx| < r₁+r₂`, |Δh| < `$230`), full stamina, once per charge.
  Knock-back (`$01`) and casting (`$20`) targets are skipped.

- **Facing**: 0 = N, 4 = E, 8 = S, 12 = W, odd steps the diagonals. Not S = 0.
- **Second palette**: chunk OAM palette bits = 1 use record `+0x0B` (Harry, Vigor);
  `composeSprite` reports them per pixel in `palettes`.
- One-shots end at `end_check!`.
