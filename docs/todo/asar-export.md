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

v0.564.0: the export is a folder (the patch + `include/`), one `if !FEATURE` section per checkbox, every switch, free
space, place and choice in a Settings block at the top, the shared headers (`platform/snes/asar/hirom.asm`,
`play-start/asar/evermore.asm`) and a generated `names.asm`; Asar writes the checksum.

Open, besides the builders above:
- The start's script bytes (the Party test kit, `load_map`) are `db` rows: say them as event-script commands, one per line.
- The Boy's body is `fixed` (BODIES holds addresses): tables of labels instead would let it move like the rest.
- Two names for one word: two-players.asm's `HELD` / `TRIG` are the MEMORY enum's `COPY_INPUT_P1` / `INPUT_P1` (the cheat
  menu's names). Settle one name and meaning per word, then move it into `evermore.asm`.
- `was:` comments name RAM operands but not immediates (`cpy.w #$4E89` is `#BOY`): only safe with a typed operand.

Checks: `tests/tools/asar-patch.test.mts` (unit), the Party round trip with every switch off in `tests/memory/party-rom.test.mts`.
For each builder above, add the same round trip and read the export back before calling it done.
