# Asar export: every builder tells its pieces

The build button's **Export Asar patch** (v0.563.0, `asar-export` skill) is exact for every tab, and readable
where the builder tells its pieces through the journal (`platform/snes/patch-journal.ts`). What a builder
does not tell lands in *Other changed bytes* as `db` under our names: correct, but not readable.

| Builder | Tells | Open |
|---|---|---|
| play-start (every tab) | starts, intro skip, cheat menu, held extras | — |
| Party tab | hooks, two-player code + named rule tables, Boy body code + COLORS/BODIES/body tables (a row each), Dog forms, buttons, rings | — |
| World tab (door randomizer) | play-start only | 🔴 the 4th-MB door code, per-door rewrites, music per connection |
| Dark Forest | play-start only | 🔴 baked maze cells and templates; the in-game generator's IPS (compiled by Everscript) |
| Map editor (own room, Mana/Terra conversions) | play-start only | 🔴 the room blob, metatiles, triggers, intro jump |

v0.564.0: the export is a folder (the patch + `include/`), one `if !FEATURE` section per checkbox, every switch, free
space, place and choice in a Settings block at the top, the shared headers (`platform/snes/asar/hirom.asm`,
`play-start/asar/evermore.asm`) and a generated `names.asm`; Asar writes the checksum.

Done (v0.572.0, review 4/14 → 7 → 9 → 10/14): script commands as macros (`%write_word`, `%write_words`, `%load_map`);
WRAM as structs (`Character`, `Window`, `StepBox`, the patches' own `Two`, `Field`, `Body`, `Menu`, `Rows`); the game's
RAM, VRAM areas, limits and item counts in the includes; settings by name (`!JOIN_BUTTON = PAD_START`); hooks' `was:`
lines by name when the builder gives them (`PatchPiece.was`, checked against the ROM); another feature's label through
a define (`!play_holds_next = cheat_menu_cheat_menu_hook`); the Boy's body moves (labels, no fixed place).

Open, besides the builders above (scorecard R1-R7 and the review: `asar-export` skill, `asar-reviewer` persona):
- The full-screen enter/leave sequence is spelled out in the cheat menu, as each of the game's screens does: shared
  code in an include (placed once) would serve the next full-screen patch.
- The held extras and the cheat menu hook the same `jsl per_frame_field_tick`; one field-tick hook calling both would
  read as a hacker writes it.
- Two-player rule tables with more than one word (`AI_BUTTON`, `PARTNER_RING`) are not settings yet; the held extras
  test their words at run time instead of `if !HOLDS_RING`.
- `cm_tab_items` names ring items by offset (`RING_ITEM_FORMULAS+(7*2)`): names per item would need the item list.
- `was:` lines name immediates only when the builder gives the text; elsewhere only `#BOY` / `#DOG`.
- From the 10/14 review: step_on rebuilds the game's one-player test instead of hooking only `ldy LEADER`; the body
  layout constants (`WALKS` ... `PICTURES`) as expressions, the bodies' banks and source characters by name;
  `cm_*_layout` and the sprite records through data macros (`%window_layout`, `%sprite_chunk`); the window buffer
  offsets from the sizes; the player's picks (ring rules, AI button, bodies, hand-outs) as settings at the top.

Checks: `tests/tools/asar-patch.test.mts` (unit), the Party round trip with every switch off in `tests/memory/party-rom.test.mts`.
For each builder above, add the same round trip and read the export back before calling it done.
