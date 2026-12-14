# Missing sprites

Tracking and reconstructing animation frames omitted from *Secret of Evermore* (characters, Dog forms, NPCs, enemies), using sibling proportions, fixed ROM palettes, original tile budgets, and Open Evermore round-trip compilation.

Rules and verification gates: [missing-sprites skill](../../.agents/skills/missing-sprites/SKILL.md).

## How missing frames are found

1. **Characters tab — All-Directions mode** (`All` in the Facing compass, implemented in [all-facings.ts](../../src/games/evermore/sprites/all-facings.ts)): renders all 8 directions simultaneously and highlights declared facings that share the exact same script address (`= S`, `= N`, `= E`), distinguishing them from intentional 1-way (`any`) or 4-way rounded diagonals (`→ E`, `→ W`).
2. **Open Evermore `{ same_as }` & form fallback audit**: inspecting exploded `animations/<owner>/*.json` for `{ "same_as": ... }` entries on cardinal facings, and comparing `characters/dog_forms/*.json` slot assignments across forms to find animations that fall back to another form (such as Act 0 falling back to Act 1 Wolf for `sit`, `sleep`, `sniff`, `attack_0..3`).

## Information score rubric (`x/10`)

| Score | Meaning |
|---|---|
| `9–10/10` | Same character has developer-drawn frames in the target facing (different action) + sibling forms have the exact action |
| `7–8/10` | Same character has other facings of the exact action + sibling forms have the target facing/action |
| `5–6/10` | Action is absent on this form (falls back to another form), but sibling forms provide pose templates and anatomy is known in N/E/S/W |
| `1–4/10` | Little or no anatomical or pose precedent in the ROM |

## Dossiers

- [progress.md](progress.md) — overall progress tracker across missing sprites and fallback slots
- [ever-pupper.md](ever-pupper.md) — Act 0 Dog ("Ever Pupper" / Podunk Dog) audit, measurements, palette, and reconstruction specs
