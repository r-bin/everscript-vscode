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
`%print_number_routine`, `%ring_item_name_routine`, `%flag_routines`; v0.574.0 dropped `%step_box_find_routine` for a hook in the game's own search) and helpers
(`%long_ptr`, `%box_frame`, `%sprite_draw`, `%push_db`); shifts name their size and assert it.

Each fresh reviewer takes the last two points somewhere else (R4, R5, R6 or R7), mostly "the next patch would copy
this". Open, from the four reviews (scorecard R1-R7: `asar-export` skill, `asar-reviewer` persona):
- One field-tick hook ($8E:E543) with a chain the cheat menu and the held extras both join (now two `org`s, the
  held extras choose their next hop by `if !CHEAT_MENU`). Changes bytes: needs the party emulator tests (`tests/debugger/party/`).
- Routine macros still to make: `cm_record_init` / `cm_record_draw` (a ring item's icon in an AnimRecord), a script-slot loop (`partner_slot`, `box_slot`).
- `cm_boy_level_store` / `cm_dog_level_store` are one routine twice (stats $4A apart).
- Names: `entity_set_flag_0040`, `conditional_setup_hook`, `expression_sub_ops_54_5b`; picture banks `$CB<<8` by name; `BANK_WORD`, `FIELD_DOG`.
- The PARTNER_RING settings are numbers (the names PARTNER_STEERS ... live inside the namespace, after the tables).
- The game layer names the patches' own WRAM split (OUR_RAM / BODY_RAM); docs/ and spec.ts pointers in the includes.
- `was:` lines name immediates only when the builder gives the text.
- The game layer's macros call routines a patch's names.asm ships only when the patch uses them: an unused macro
  does not assemble from that folder alone (review 4, v0.574.0).

Done (v0.574.0, the two-player export as a **vanilla-mode patch**, owner's brief: minimal changes, every internal
feature a switch at the top, no unknown effects; reviews R 11 → 12 → 13/14, values V1-V10 3 → 7 → 9/10): `if !NAME`
switches in the source (SWAP, LEAVE, CHARGE, OWN_RINGS, OWN_SCRIPTS, CHIME, P2_STEP_ON, and the setup's parts), the
ROM marker for a second pad dropped (Play passes `pads: 2`), the NMI split into pads_in / pads_out with the lock only
around word swaps, the step-on search asked in place ($8F:AD10) instead of copied, hooks at routine entries instead
of call-site pairs (ring menu, B search, per-room reset incl. its third caller $8E:9898), the session start lets
player 2 go, Limits in the header, unused includes left out, filler after jumps marked "not reached",
`%pad2_read`, `%ai_anchor_routine`, `%ai_release_routine`; the talk routine renamed from evidence
(`talk_to_entity_in_front`).
Review 6 (fresh reviewer): values 10/10, R 11/14 (R2 1, R4 1, R6 1). Open from it:
- R2: step_plays repeats the game's step-on gate per character (CHAR_HELD, CELL_TRIGGER, NO_BOX); reuse
  leader_step_on_test through a trampoline per character. `JUMP = 32` guesses "put there by a door or a script":
  take the game's own placement signal, or document the heuristic and what it misses.
- R4: the no-grow assert prints `$F00000`, not FOURTH_MB; name the camera-on-Dog sub-op entry ($8C:EF5C) and give
  conditional_setup_hook its real name (the ring-menu runner).
- R6: make_leader and stop_charging as game-layer routine macros; a platform `%push_db_of(label)`; the game layer
  names this patch's RAM split (OUR_RAM / BODY_RAM, struct names) and should give only free ranges.
- Small: room_enter stores after a game routine without `rep #$20`; Two.away has four explanations (one name);
  set_ctx's pha/pla; Asar prints `label_not_found 'actor'` before the OWN_SCRIPTS assert; a line that Two/Field
  rely on the boot clearing that WRAM (docs/unused-wram.md); a load and a game over with two players unplayed.

Checks: `tests/tools/asar-patch.test.mts` (unit), the Party round trip with every switch off in `tests/memory/party-rom.test.mts`.
For each builder above, add the same round trip and read the export back before calling it done.

Review 7 (2026-12-16, fresh reviewer with the owner's values V1-V10: least change, readable at once, sub-features
switched, no number walls, lean main file): **values 10/10, R 13/14 (R4 1), done**. Exact; each part off, all parts
off and `!TWO_PLAYERS = 0` (vanilla, 0 bytes differ) assemble. Open, all low:
- R4: name `nmi_count_hdma_and_wait_for_joypad_read+$49` (pad update done) and `expression_inactive_character+$D`
  (after its `sta ARG`); the no-grow assert uses FOURTH_MB, not `$F00000`.
- The "game's words become player 1's pad" copy appears three times (+ its reverse in `join`): one local routine.
- `room_enter` stores after `reset_per_room_state` without guarding widths; `set_ctx` pha/pla; title `; Party` →
  `; Two players`; evermore.asm points to evermore-script.asm (not shipped) and names this patch's RAM split.
- R2 opinion: SLOT_CTX spends ~1.5 KB of free RAM on 20 words; a 20-word table by slot would do.

Done (v0.575.0, owner's review of the export): Select toggles AI <-> player 2 (core when there is no join button)
and AI <-> player 1 (`P1_TO_AI`); Start, the hold to leave (`LEAVE_FRAMES`) and swap are the part `JOIN`, only when
pad 2 has a Join button (Default); the chime is gone; the test kit writes a byte per ring slot and count
(`%write_byte`, `%write_bytes`) and is a switch (`!TEST_KIT`), as is Brian's room's enter script (`!BRIAN_ENTER`);
`warnpc SCRIPT_INTRO_END`; `%value` parenthesizes its argument (left-to-right math wrote `($B0+6)*2`); the
party-rom test deletes its temp folders (1,016 of them, 3.3 GB, filled the disk).
Also v0.575.0: the slot reserve (`!SLOTS_SPARE`) is gone (why it was there: docs/2p/two-player-mode.md, Script
slots); each switch has one hook group, wrapped in one `if` in the export, its hook count on its Settings line;
player 1's Select taking the character back brings the camera back; `charge_limit` reads `Field.ai1` (the AI's
player-1 character stopped charging only by luck). Fresh review: 12/14, values 8/10. Still open (V2, V7, lows):
`party_tick`'s `if !P1_TO_AI` around labels → own `p1_ai_tick`; "player 1's words back" written 3× and
`inc busy : jsr : dec busy` 4× → one routine each; two `if !OWN_RINGS` blocks back to back; `!OWN_SCRIPTS ||
!P2_STEP_ON` = `!OWN_SCRIPTS`; the place assert writes `$F00000` not `FOURTH_MB`; PLAYER_n "even for table
offsets" vs literal `AI_BUTTON+2`; `AI_BUTTON` as immediates; `step_character` copies the leader test's guard;
no assert on SLOT_CTX's end (`OUR_SLOT_RAM_END`); RAM split around BODY_RAM unexplained in place; `room_enter`
width; `%pad2_read`'s outside `done` label; OUR_RAM names belong in evermore-ram.asm; shipped macros
(`%full_screen_routines`, `%window_open_routine`) call routines names.asm lacks.

v0.576.0 (owner: "!SWAP still has to go; improve the content, byte identity not needed if proven"): the join button
is gone from the code (`JOIN`, `SWAP`, `LEAVE`, `!JOIN_BUTTON`, `!LEAVE_FRAMES`, action `join`); player 2's AI
button (Select) is core; walk-on rides on it (v0.577.0: removed, the game's AI does it); saved setups lose the old button
(`SETUP_VERSION`). From the two reviews: `p1_ai_tick` out of `party_tick`, `pads_of_one` / `let_go` for the
repeated pad-word stores, `room_enter` sets its width, `SLOT_CTX` end asserted (`OUR_SLOT_RAM_END`), `Two.away` →
`p2_from_ai`, `Two.keep` → `used_up`, note_used's fall-through said. A fresh review then: 10/14, values 5/10.
Still open, biggest first:
- [high] Step-on: `step_character` re-writes the game's leader test and adds jump/armed logic; `step_found`
  pulls the scanner's return address. By hand: run `leader_step_on_test` once per played character with a
  "stepper" word and STEP_BOX swapped around each call; arm latches at room_enter. ~-50 lines, needs the
  party/field door tests.
- `AI_BUTTON` as immediates (`and.w #!AI_BUTTON_P2`), drop the table and PLAYER_n's "even for offsets" reason.
- Hooks explained twice (at the hook and at the routine): keep Why/When/Now at the hook only (~-60 lines).
- Patch RAM named for the patch (`TWO_RAM`, `FIELD_RAM`) instead of gaps around BODY_RAM.
- Game names that stop a reader: `conditional_setup_hook`, `expression_sub_ops_54_5b`,
  `trigger_box_test_origin_added_far_edge_exclusive` (knowledge renames).
- field_pads hooks a call site: hook joypad_sequence_matcher's entry if it has no other caller.
- Generic export: "the build it was exported from" wording, the bare `$F00000` assert, four settings for one space,
  includes naming files not shipped (evermore-script.asm, colors.asm), set_ctx's pha/pla, `Two.partner_ctx` temp,
  what a refused B check returns to its callers.

v0.577.0 (owner: player 1 toggles with the AI freely, the aggressive-leash glitch needs it; no walk-on code, the
game's own AI does it): both AI buttons core, Select when a pad has none; WALK_ON, `walkOn` and its tab row gone;
`SETUP_VERSION` 3 turns a saved Select = camera into the AI toggle. `Two.ai_holds_p2` (was `away`) with one comment,
`step_character`'s states told. Review: 12/14, values 9/10 (V2 before these comments). Open, low:
- step-on: call `leader_step_on_test+3` with Y per character instead of its copied CHAR_HELD/CELL_TRIGGER test.
- names.asm: rename `conditional_setup_hook` (ring_menu_run), `expression_sub_ops_54_5b`
  (expression_camera_on_dog), `trigger_box_test_origin_added_far_edge_exclusive` (step_box_test).
- `%push_db_of(label)` in snes.asm; room_reset_game's comment says two instructions, the hook took four.
- merge back-to-back `if !OWN_RINGS` / `if !OWN_SCRIPTS` blocks (move slot_new above them); the P2_STEP_ON assert
  beside its setting; `actor` not-found error before that assert.
- neutral free-RAM block in evermore.asm, each patch's range a setting; header: STEP_BOX holds the acting
  character's box while both play; the base ROM's checksum; bare `$F00000` → FOURTH_MB; SLOT_CTX's 1.5 KB as a limit.
- The include pruner (`trimOnce`, `src/platform/snes/asar-patch.ts`) keeps a comment whose names it all dropped: `; A sprite record (direct_sprite_draw_oam)` in the two-player export's `evermore.asm` (asar-reviewer, 2026-12-17). Drop a comment block together with the entries right under it when all of them go.

Found 2026-12-21 (v0.600.0, the Start button): **God mode's Asar export does not assemble** when the build also has the
held extras (two players with God mode add the Atlas glitch, so every two-player God build). God mode writes two
pieces, the cheat menu's code at $FF:0000 (without the cheat menu) and `god.asm` at $FF:F800, and the held extras sit
between them ($FF:F000). A feature's place spans its lowest to its highest piece (`places`, `src/platform/snes/asar-patch.ts`),
so `!GOD_END = !HOLDS_AT`, and the `warnpc !GOD_END` after `god.asm` fails ("FFF815 is after FFF000"). Fix: a place per
run of pieces not split by another feature's, or each piece's `warnpc` at the next piece of any feature.

Also found 2026-12-21: `tests/memory/party-rom.test.mts` "…bodies, the cheat menu and the holds…" fails at HEAD v0.599.0
already: the vanilla two-player export is 1912 lines, its budget 1650 (`vanillaExport`). Start button review leftovers:
a hook's `was:` line prints `bit #imm` as bytes (`bytes 89 00 08`); a `%start_script(label)` macro for code that starts a
script (packed pointer, allocate, entity, queue).

v0.601.0 (the second boy's strike power, `weapon_power` at $8F:C03E; the other boy's weapon closes the ring): review of
the two-boys export (`--preset boys`) 9/14, values 6/10. Fixed: `StatsBank` instead of a bare `$8E0000`,
`BAZOOKA_BASE_ATTACK_POWER`, an assert on `Character.stats`, the sum capped at $FFFF, comments true without OWN_WEAPON. Open:
- **Owner's choice (V1):** `weapon_power` and `second_boy_arms` act with one pad too, whenever the Dog's place shows the
  Boy. (a) Gate both on `Two.p2`, or (b) say two boys is a DOG_BODY (now DOG_IS_A_BOY) feature and move SECOND_BOY_* under it.
- The export's header and evermore.asm name OWN_*, `Second`, RING_PICKED, WEAPON_REQUEST, INGREDIENTS... that a build
  without the OWN_* parts lacks: the exporter should drop them.
- `opcode $98` → the script command's name; `power_weapon:` is used only with OWN_WEAPON (kept); `arms_palette:` unused without colours.

v0.603.0 (saving the second boy: `save_first`/`save_second` at $8C:E3CB, `second_load` at $8D:B4DD, `SecondSave` in SRAM
$7F00): review of the two-boys export with every Own toggle, 9/14, values 8/10. Fixed: `BANK8D_PAD_B492` was the load path
(now `load_saved_game`), only the picked slot is compared, no block without anything of his, `SAVE_SLOT_BASES` moved to
evermore.asm, the session start's and the limits' words, `block_offset`'s comment and assert. The vanilla export is now
1916 lines (+4, the session start's words). Open:
- **Hook the slot writer itself** (inside `save_menu_sram_slot_checksum_and_validator`, $8D:B323-$B46F, after its checksum
  store): no checksum comparison, no 1-in-65,536 miss, ~20 lines fewer. Needs an emulator check (the entry is a guess).
- `slot_sum` as a `%save_slot_checksum()` macro in evermore.asm; the two byte loops as `mvn`.
- The first Dog form's label `asset_8f936d_dog_form_4` sits under a "form 10" comment, one of them is wrong (the six rows are
  `%dog_form_boy()` since the independent review).

v0.612.0 (2026-12-24): Round-6 independent `asar-reviewer` sign-off — **`Verdict: done` on both exports**:
- `out/asar/two-players` (Vanilla): **14/14 R**, **10/10 V** (1,909 lines, ratio `0.308`, `diffs: 0`).
- `out/asar/two-boys` (Two Boys): **13/14 R**, **10/10 V** (4,847 lines, ratio `0.346`, `diffs: 0`; `!OWN_THINGS=0` alone exits 0).

Resolved in v0.612.0 from earlier open lists: `PATCH_NAMES` aliases (`conditional_setup_hook` → `ring_menu_open`,
`shopkeeper_dialogue_window_init` → `ring_menu_run`, `asset_8f936d_dog_form_4` → `dog_form_toaster`, and four more),
`choiceConstants` emitting `PARTNER_*` symbols above Settings, `FOURTH_MB` in the non-growing assert, contiguous
`struct Two` (`$AE00–$AE4F`) with `BODY_RAM` moved to `$B630–$B639`, `!OWN_THINGS = 0` master cascade, `%script_range`,
`swap_words` in `snes.asm`, and `PARTNER` decoupled from `RINGS` (`OWN_RINGS`).

Open, non-blocking Round-6 minor leftovers:
- `two-players`: `!PARTNER_RING_*` range assert, `ai_buttons` macro suggestion.
- `two-boys`: unify `$8F:8643` base symbol name, `LED_BY_SCENE` helper suggestion, inline `; $BB:XXXX` comments on 6 `+$N` resumes.

Read again 2026-12-25 (both exports rebuild exact). Done in v0.612.1:
- **Bug, harmless by luck:** `partner_ring` with nobody acting (`Two.ctx` = 0) reads the word before `PARTNER_RING` (index -2: `$82:9BDA` in the
  Vanilla export, `$F0:FFFE` with two boys; run on the interpreter). Both hold a value that means "who pressed steers", so X works; at another
  `!TWO_PLAYERS_AT` it may not. New in v0.612.0 (`actor_index` answered it before). Now nobody means "who pressed steers" without the table (`party/menus`).
- **Untrue comment:** the header says `ENTITY` is always put back; `step_into` leaves it on the character. The game's own test does the same
  (`sty $4C` at `$8F:B085`), so only the comment was wrong.
- `ONE_AT_A_TIME` at 0: a two-line `partner_acts` that never waits replaces five nested `if` blocks in `check_trigger`, `talk` and `step_into`.

Open, after the owner's playthrough:
- `step_plays` still copies the game's leader test (about 50 lines, the largest piece left that R2 dislikes).
- Two boys: hook the save slot writer itself (see v0.603.0 above): about 20 lines and the 1-in-65,536 miss less.
- 221 lines of the two-boys export are longer than 120 characters (65 in Vanilla's), nearly all comments behind code or settings.

v0.612.1 (2026-12-25), two fresh reviewers a round, two rounds. Both exports exact, every switch combination tried assembles or stops on its
assert, no fault found in play with two pads. Values 8/10 each at the end (Vanilla R 11/14, two boys R 12/14); the wording they named is fixed
(`RING_OPEN` was a wrong name: the bit forbids X, now `RING_NO_PARTNER`). Select dead with one pad is the owner's rule, not a finding. Open:
- **Owner's choice:** two boys with one pad: the AI boy's kills pay his own purse, which one player cannot spend; `loot_test` and his weapon go by
  the two-boys rules too. Gate `kill_money` and `loot_test` on player 2, or keep it. It was made so on purpose (docs/2p/progress.md, "With one
  pad"): X shows his purse, so his kills fill it. A gate changes `party/own-one-pad`, which checks exactly this.
- `room_script` copies `select_switch_character` (`$8C:F17C`): call it through its bank's `plb : rtl` (`$8C:F16E`), `Two.scene_lead` only when it ran.
  Needs the pyramid test.
- Names: `Two.ai1` / `Two.p2_ai` / `Two.ai_holds_p2` -> one pattern; `tick_one`, `tick_solo`, `tick_alone` by case; one base name for
  `character_stats_recalculate` / `companion_stats_scaling_and_form_rebuild`; `expression_sub_ops_54_5b`.
- The includes name things of other builds or none (`SECOND_BOY_RAM`, `BODY_RAM`, `WEAPON_REQUEST`, `WEAPONS_OWNED`, `NO_WAYPOINT`,
  `joypad_acknowledge_or_clear_buttons`), and speak of the tool (`soe://`, "the tabs").
- Two boys: headings inside "the second boy" (1,000 lines), an empty `else`, `eor #BOY : eor #DOG` twice, `first_level_kept` without the Bazooka
  guard `level_charge` has (no way there found), `slot_sum` and `away` as game-layer macros.

## Open from the v0.612.3 review (2026-12-25; 13/14, values 9/10, the rest was comments and is fixed)

- After B at a person, handing player 1's character to the AI makes `active` the other one, also with `!LOOT_HANDOVER = 0`: say so at the setting.
- Each character has its own latch, so a box can start once per player: name it under Limits.
- Setting lines of 167-221 columns: move the "(0: ...)" half to a second line. `if !OWN_SCRIPTS` inside `!P2_STEP_ON` (`step_both`) is always true.
- Include texts name things this export does not define (`SECOND_BOY_RAM` and others in `evermore.asm`, `JOY1L` in `snes.asm`).
