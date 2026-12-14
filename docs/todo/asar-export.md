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

Done (v0.573.0, review 10/14 → 12 → 12 → 12 → 12, four fresh reviewers): the step-on hook returns carry (the game's
own test runs alone); struct ends asserted; each feature's `_AT` / `_END`, and the ROM grows by where features sit
(`!GROW`); table rows as settings (`!AI_BUTTON_P1`, `!PARTNER_RING_P1_BOY`); routine macros in the game layer
(`%full_screen_routines`, `%window_open_routine`, `%sprite_draw_routine`, `%stats_rebuild_routine`,
`%print_number_routine`, `%ring_item_name_routine`, `%step_box_find_routine`, `%flag_routines`) and helpers
(`%long_ptr`, `%box_frame`, `%sprite_draw`, `%push_db`); shifts name their size and assert it.

Each fresh reviewer takes the last two points somewhere else (R4, R5, R6 or R7), mostly "the next patch would copy
this". Open, from the four reviews (scorecard R1-R7: `asar-export` skill, `asar-reviewer` persona):
- One field-tick hook ($8E:E543) with a chain the cheat menu and the held extras both join (now two `org`s, the
  held extras choose their next hop by `if !CHEAT_MENU`). Changes bytes: needs the party-play emulator test.
- Routine macros still to make: `follow_anchor` / `drop_target` (the AI takes / gives back a character),
  `cm_record_init` / `cm_record_draw` (a ring item's icon in an AnimRecord), a script-slot loop (`partner_slot`, `box_slot`).
- `cm_boy_level_store` / `cm_dog_level_store` are one routine twice (stats $4A apart).
- Names: `ai_companion_boy+8` (the Boy's follow, the Dog's twin is named), `entity_set_flag_0040`,
  `conditional_setup_hook`, `expression_sub_ops_54_5b`; picture banks `$CB<<8` by name; `BANK_WORD`, `FIELD_DOG`.
- The PARTNER_RING settings are numbers (the names PARTNER_STEERS ... live inside the namespace, after the tables).
- The game layer names the patches' own WRAM split (OUR_RAM / BODY_RAM); docs/ and spec.ts pointers in the includes.
- `was:` lines name immediates only when the builder gives the text.

Checks: `tests/tools/asar-patch.test.mts` (unit), the Party round trip with every switch off in `tests/memory/party-rom.test.mts`.
For each builder above, add the same round trip and read the export back before calling it done.
