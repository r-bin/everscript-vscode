# Asar export: every builder tells its pieces

The build button's **Export Asar patch** (v0.563.0, `asar-export` skill) is exact for every tab, and readable
where the builder tells its pieces through the journal (`platform/snes/patch-journal.ts`). What a builder
does not tell lands in *Other changed bytes* as `db` under our names: correct, but not readable.

| Builder | Tells | Open |
|---|---|---|
| play-start (every tab) | starts, intro skip, cheat menu, held extras | — |
| Party tab | hooks, two-player code + named rule tables, Boy body code + COLORS/BODIES/body tables, Dog forms, buttons, rings | the Boy body tables could be one `dw`/`db` block per body with its name |
| World tab (door randomizer) | play-start only | 🔴 the 4th-MB door code, per-door rewrites, music per connection |
| Dark Forest | play-start only | 🔴 baked maze cells and templates; the in-game generator's IPS (compiled by Everscript) |
| Map editor (own room, Mana/Terra conversions) | play-start only | 🔴 the room blob, metatiles, triggers, intro jump |

Checks: `tests/tools/asar-patch.test.mts` (unit), the Party round trip in `tests/memory/party-rom.test.mts`.
For each builder above, add the same round trip and read the export back before calling it done.
