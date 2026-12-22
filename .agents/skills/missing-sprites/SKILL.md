---
name: missing-sprites
description: "Use when auditing, reconstructing, reviewing or compiling missing Secret of Evermore sprite frames: fixed palette, tile budgets, sibling perspective, AI marking, in-game verification."
---

# Missing sprites: reconstruction & verification rules

Many characters and Dog forms omit directional poses (e.g. `south: { same_as: "north" }` or `south: { same_as: "east" }`) or fall back to another form's animations. This skill defines the non-negotiable rules for documenting, drawing, marking, reviewing, and compiling missing frames.

## 1. Where things live

| What | Where |
|---|---|
| Missing sprite dossiers & progress tracker | `docs/missing-sprites/` (`README.md`, `progress.md`, `ever-pupper.md`) |
| Characters tab All-Directions detector | `src/games/evermore/sprites/all-facings.ts` |
| Open Evermore ROM explode / implode | `tools/open-evermore/` (`sprite_blocks_*`, `metasprites`, `animations`, `dog_forms`) |

## 2. Non-negotiable pixel-art rules

1. **Fixed palette**: Use strictly the character or form's exact 16-colour SNES 4bpp palette (`palettes/sprites/<form>.json`). Colour index `0` is transparent; indices `1..15` are locked. Never introduce off-palette colours, gradients, or external anti-aliasing.
2. **Original developer tile budget**: Match the 16×16 (`L`) and 8×8 (`S`) OAM chunk counts, bounding box, and feet origin used by the original developers on sibling facings/forms (e.g. `2L+0S` for Act 0 vertical idle/walk, `2L+0S`/`2L+2S` for Act 0 vertical run, `1L+4S` for Act 0 vertical bark). Never exceed original tile budgets.
3. **Perspective dictated by sibling characters/forms**: Estimate camera elevation (~35–45° top-down 3/4 oblique), head/ear/torso/tail/paw vertical ratios, and ground shadow placement from sibling forms (`act1`, `act2`, `act3` dogs; or same-archetype characters) plus any existing alternate poses of the target character in that facing (e.g. `act0_run_north_0..3` supplies authentic developer-drawn North anatomy for Ever Pupper).
4. **Clear AI-generated marking**:
   - Every AI-reconstructed frame on preview sheets, contact sheets, and comparison PNGs **must** display a crisp tiny pixel-art **`✦`** symbol in its corner. Never place `✦` on vanilla frames, and never paint it into the raw 16×16/8×8 ROM tile pixels so in-game sprites stay authentic.
   - Open Evermore block and metasprite filenames use an `_ai` suffix (e.g. `dog/act0_idle_north_ai_0`, `dog/dog_block_act0_idle_north_ai_0`) so AI provenance survives `implode` → `explode` round-trips.
   - Progress tables and dossiers mark AI-reconstructed entries with `✦`.
5. **Legal boundary (`AGENTS.md` §0.1)**: Preview PNGs, sheets, and patched Open Evermore trees live outside git (`out/missing-sprites/` or artifacts). Never commit PNGs, raw pixel arrays, or ROM bytes.

## 3. Information score rubric (`x/10`)

- **9–10/10**: Same character has developer-drawn frames in the target facing (different action) and sibling forms have the exact action.
- **7–8/10**: Same character has other facings of the exact action and sibling forms have the target facing/action.
- **5–6/10**: Action is absent on this form (falls back to another form), but sibling forms provide clear pose templates and character anatomy is known in N/E/S/W.
- **1–4/10**: Little or no anatomical or pose precedent in the ROM.

## 4. Strict 4-gate verification

A missing sprite set moves to `🟩` in `docs/missing-sprites/progress.md` only when **all four gates** pass:

1. **Palette & Tile Budget Audit**: Every pixel index is in `0..15`, chunk counts ≤ sibling budget, and feet origin/bounds match.
2. **1× & 4× Side-by-Side Review**: Visually inspect alongside vanilla N/E/S/W frames and sibling forms for silhouette, outlines, shading ramp, stride rhythm, head/tail bounce, and shadow placement.
3. **Open Evermore Compile & Round-Trip**: `implode` builds a ROM with `0` errors and passes `explode` round-trip.
4. **Characters Tab & In-Game Test**: Decoded from the compiled ROM (`renderAllFacings` shows `0` unintended shared facings) and verified visually in-game so frames look indistinguishable from original developer art.
