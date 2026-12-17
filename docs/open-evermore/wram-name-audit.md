# Open Evermore: WRAM Name & Flag Audit

Audit of all `explode` outputs and `implode` inputs (`wram/*.json`, `scripts/**/*.txt`, `code/*.asm`, `alchemy/`, `equipment/`, `items/`, `characters/`, `menus/`, `tools/open-evermore/evermore/codecs/wram-vars.mts`, `src/games/evermore/localizations/data/wram-map.md`, and `displayNames` / `names.json`) for WRAM addresses that lack a proper name, are misnamed, or have suboptimal / inconsistent names (including flags).

---

## 1. Pads & Merged Regions Actually Used in Code or Scripts

These entries are marked `*_ALIGN_PAD` / `*_PAD` in `wram-map.md` or swallowed inside a wider `u16` / `u8[N]` / `u32` entry, yet `code/*.asm` or `scripts/**/*.txt` actively read or write them.

| Address | Current Name / Coverage | Recommended Name | What Changes & Why |
|---|---|---|---|
| `$7E:0CB3` | `RING_MENU_ALCH_ALIGN_PAD` (`u8[2]`) | `SCRIPT_TEXT_WINDOW_ACTIVE` (`u16`) | Not a pad: incremented in `initialize_script_text_window.asm`, zeroed in `clear_script_text_window.asm`, read in `per_frame_field_tick.asm`. |
| `$7E:14EC` | `WEATHER_PARAMS_ALIGN_PAD` (`u16`) | `WEATHER_CAMERA_CURR_Y` (`u16`) | Not a pad: `ambient_weather_particles_frame_tick.asm` copies `WEATHER_PARAMS_ALIGN_PAD` → `WEATHER_PARTICLE_PREV_Y` and `PPU_SHADOW_BG1VOFS` → `WEATHER_PARAMS_ALIGN_PAD` (parallel to `WEATHER_CAMERA_CURR_X` / `WEATHER_CAMERA_PREV_X`). Also rename `WEATHER_PARTICLE_PREV_Y` (`$7E:14EE`) → `WEATHER_CAMERA_PREV_Y`. |
| `$7E:1516` | `HDMA_DOUBLE_BUFFER_ALIGN_PAD` (`u16`) | `HDMA_SCANLINE_TABLE_INDEX` (`u16`) | Not a pad: incremented by 2 and added to `HDMA_ACTIVE_BANK_PTR` in `hblank_color_gradient_init_line_32.asm`, zeroed in `hblank_color_gradient_dma_setup.asm`. |
| `$7E:1580` | `BARRIER_WINDOW_ALIGN_PAD` (`u16`) | `BARRIER_WINDOW_SHRINK_RATE` (`u16`) | Not a pad: `spell_barrier_shield_state_machine_dispatcher.asm` stores negated `FADE_STEP` here (while positive goes to `BARRIER_WINDOW_EXPANSION_RATE`); read by `collision_tilemap_spatial_raycast_and_barrier_test.asm`. |
| `$7E:15D4` | `BG_TILEMAP_UPLOAD_ALIGN_PAD` (`u16`) | `ALCHEMY_SECONDARY_TARGET_STASH` (`u16`) | Not a pad: literally the target of `alchemy_save_secondary_target_to_15d4.asm` and `alchemy_restore_secondary_target_from_15d4.asm`. |
| `$7E:244C` | `LAST_ENTITY_HANDLE_PAD+$1` (`u8[2]` at `$7E:244B`) | `CURRENT_MAP_ENTRANCE_ID` (`u8`) | `displayNames` already calls `$7E:244C` `CURRENT_MAP_ENTRANCE_ID`; split `$7E:244B` (`u8` pad) from `$7E:244C` (`u8`). |
| `$7E:24C1` | `TRANSITION_STAGING_ALIGN_PAD+$4` (`u8[6]` at `$7E:24BD`) | `TRANSITION_STAGING_STATE_24C1` (`u16`, or specific purpose) | Not a pad: `scripts/global/global_87.txt:9` executes `write_word <0x24c1>, 1`. Split `$7E:24BD` (`u8[4]` pad) from `$7E:24C1` (`u16`). |
| `$7E:2535` | `LOOT_TEXT_ARG_ALIGN_PAD` (`u8[2]`) | `LOOT_TEXT_ARG_0` (`u16`) | Not a pad: `window_text_layout_align.asm:60` reads `lda.l LOOT_TEXT_ARG_ALIGN_PAD,x` (base of the `$2535..$2544` text arg array before `LOOT_TEXT_ARG_2` at `$2537`). |
| `$7E:234B`–`$7E:234C` | `HUT_HOUSE_TO_ENTER` (`u16`) | `$7E:234B`: `HUT_HOUSE_TO_ENTER` (`u8`)<br>`$7E:234C`: `CRUSTACIA_SHIP_STATE` (`u8`) | Scripts read/write `$7E:234C` as `(Byte)<0x234c>` (11 refs, e.g. `antiqua_crustacia_inside_the_pirate_ship/enter.txt`). Splitting `u16` → two `u8`s removes `<0x234c>` from scripts. |
| `$7E:234F`–`$7E:2350` | `PRISON_TOWN_EXIT` (`u16`) | `$7E:234F`: `PRISON_TOWN_EXIT` (`u8`)<br>`$7E:2350`: `DOG_SLEEP_SPOT` (`u8`) | `displayNames` names `$7E:2350` `DOG_SLEEP_SPOT`. Splitting `u16` → two `u8`s gives `$7E:2350` its own top-level entry. |
| `$7E:2352`–`$7E:2353` | `QUEEN_S_KEY_ON_DOG` (`u16`) | `$7E:2352`: `QUEEN_S_KEY_ON_DOG` (`u8`)<br>`$7E:2353`: `QUEEN_S_KEY_ON_BOY` (`u8`) | `displayNames` names `$7E:2353` `QUEEN_S_KEY_ON_BOY`. Split `u16` → two `u8`s. |
| `$7E:2354`–`$7E:2356` | `IVOR_SEWER_PROGRESSION` (`u8[3]`) | `$7E:2354`: `IVOR_SEWER_PROGRESSION` (`u8`)<br>`$7E:2355`: `WINDWALKER_TYPE` (`u8`)<br>`$7E:2356`: `IVOR_TOWER_EVENT_STATE` (`u8`) | `displayNames` names `$7E:2355` `WINDWALKER_TYPE`; scripts read `(Byte)<0x2356>` 19 times (`script_08c3.txt`). Split `u8[3]` into 3 `u8` entries. |
| `$7E:2365`–`$7E:237C` | `DIALOGUE_STRING_PARAM_REGISTERS` (`u8[24]`) | Split into 12 `u16` slots (`$2365..$237B`) | Scripts read/write words at `+$2` (`$2367`), `+$4` (`MARKET_RELIC_PRICE_SURCHARGE`), `+$6` (`MARKET_ENTRANCE_ENCOUNTER_TYPE`), `+$8` (`$236D`), `+$A` (`$236F`), `+$C` (`$2371`), `+$E` (`$2373`), `+$10` (`$2375`), `+$12` (`$2377`), `+$14` (`$2379`), `+$16` (`WINDWALKER_LOCATION`). Naming each `u16` removes 8 raw `<0x2367>`..`<0x2379>` cells from scripts. |
| `$7E:237F`–`$7E:2388` | `MODE7_LANDING_WAYPOINT_RECS` (`u16[5]`) | Name each `u16` (`MODE7_LANDING_WAYPOINT_0..4`) | Scripts read `+$2`, `+$4`, `+$6`, `+$8` (`global_ac.txt`) as `<0x2381>`..`<0x2387>`. |
| `$7E:2397`–`$7E:239A` | `LOOT_DISPENSE_FLAGS` (`u16[2]`) | `$7E:2397`: `LOOT_DISPENSE_FLAGS` (`u16`)<br>`$7E:2399`: `LOOT_DISPENSE_PARAM` (`u16`) | Scripts access `$7E:2399` directly (`global_loot_other_gourd.txt`: `<0x2399>`). |
| `$7E:23F1`–`$7E:2400` | `SCRIPT_CUTSCENE_WAYPOINTS` (`u16[8]`) | Name each `u16` (`SCRIPT_CUTSCENE_WAYPOINT_X0/Y0..X3/Y3`) | `write_tile_pair` in `antiqua_oglin_cave_cave/scene_34.txt` writes `<0x23f3>`..`<0x23ff>` (17–42 refs each). |
| `$7E:2480`–`$7E:2483` | `WEATHER_PARTICLES` (`u32`) | `$7E:2480`: `WEATHER_PARTICLE_0` (`u8` or `u16`)<br>`$7E:2481`: `QUICKSAND_OBJECT_STATE_0` (`u16`)<br>`$7E:2483`: `QUICKSAND_OBJECT_STATE_1` (`u16`) | Scripts execute `object signed <0x2481>, 2` (18 refs) and `object signed <0x2483>, 2` (20 refs) in `prehistoria_quicksand_field_desert/`. It is not a single `u32`. |

---

## 2. Flag Bytes & Flag Arrays (`$7E:2258–$7E:22F9`)

In `scripts/**/*.txt`, flag operations still emit raw `<0x22xx, 0xYY>` for 76 addresses in `$7E:2258–$7E:22F9` because `operands.mts` only symbolizes a flag when `displayNames.flag(addr, mask)` names that specific bit. In addition, many flag bytes are lumped into multi-byte arrays or have hex-suffixed names, causing `alchemy/`, `items/`, and `code/` to emit `NAME+1` / `NAME+2` / `NAME+3`.

| Address | Current Name / Type | Recommended Name / Structure | What Changes & Why |
|---|---|---|---|
| `$7E:2258`–`$7E:225B` | `ALCHEMY_KNOWN_FLAGS` (`u32`) | Split into 4 `u8` flag bytes: `ALCHEMY_KNOWN_FLAGS_0`..`ALCHEMY_KNOWN_FLAGS_3` (with named bit flags) | Currently `alchemy/formulas/*.json` mixes `wram/ALCHEMY_KNOWN_FLAGS`, `+1`, `+2`, `+3` with `wram/ALCHEMY_KNOWN_FLAGS_4` (`$225C`). Splitting to `_0.._3` matches `_4`, and naming bits removes `<0x225a, 0x08>` from `scripts/`. |
| `$7E:225D` | `SHOP_MENU_OPTION_FLAGS` (`u8`) | Keep name; define bit flags in `types.json` / `flags` | Scripts still emit `<0x225d, 0x20>` / `<0x225d, 0x40>` because individual bits lack flag names. |
| `$7E:225E`–`$7E:225F` | `STORY_FLAGS_225E` (`u8[2]`) | Split into 2 named flag bytes (e.g. `STORY_FLAGS_5`..`6` or semantic names) + bit names | `$225E` (15 script refs) and `$225F` (1 ref) are separate flag bytes; hex suffix `_225E` should be replaced. |
| `$7E:2261`–`$7E:2263` | `CHARM_FLAGS` (`u24`) | Split into 3 `u8` flag bytes: `CHARM_FLAGS_0`..`CHARM_FLAGS_2` + bit names | `items/named_items/*.json` currently uses `wram/CHARM_FLAGS`, `+1`, `+2`; `code/` uses `CHARM_FLAGS+$2` (6x); scripts use `<0x2263, 0x10>` (25 refs). |
| `$7E:2264` | `EQUIPMENT_OWNED_FLAGS_3` (`u8`) | `NAMED_ITEM_FLAGS_3` or `CHARM_FLAGS_3` (or keep + add bit names) | Used for `wheels`/`gauge`/`queens_key` in `items/named_items/*.json` and `<0x2264, 0x40>`/`0x80` in scripts. |
| `$7E:2265`–`$7E:2268` | `STORY_FLAGS_2265` (`u8[4]`) | Split into 4 named flag bytes + bit names | All 4 bytes (`$2265..$2268`) are heavily used as `<0x2265..2268, bit>` in scripts (18–36 refs each). **Also remove wrong `CURRENT_MAP` (`$2265`) and `CURRENT_MAP_VARIANT` (`$2266`) from `displayNames` (`names.json`)!** |
| `$7E:2269` | `PERSISTENT_ROOM_EVENT_FLAGS_2269` (`u8`) | Semantic name (e.g. `FIRE_EYES_VILLAGE_CHEST_FLAGS`) + bit names | Hex-suffixed name; 24 script refs (`prehistoria_fire_eyes_village_village/enter.txt`). |
| `$7E:226A` | `VOLCANO_ROOM_FLAGS_226A` (`u8`) | `VOLCANO_PATH_CHEST_FLAGS` + bit names | Hex-suffixed name; 25 script refs (`prehistoria_volcano_path/enter.txt`). |
| `$7E:226D` | `PICKUP_CLAIM_FLAGS_226D` (`u8`) | `ALCHEMIST_CAVE_CHEST_FLAGS` (or semantic name) + bit names | Hex-suffixed name; 24 script refs. |
| `$7E:226E`–`$7E:2283` | `STORY_CHEST_FLAGS_226E` (`u8[22]`) | Split into 22 named `u8` flag bytes (by region/room) + bit names | Every byte `$226E..$2283` is accessed individually in scripts (`restore_object_state loot_XX, <0x22xx, 0xYY>`, 18–26 refs each). |
| `$7E:2285` | `STORY_CHEST_FLAGS_2285` (`u8`) | `OMNITOPIA_CHESTS_B` + bit names | Adjacent to `OMNITOPIA_CHESTS_A` (`$7E:2284`); hex-suffixed. |
| `$7E:2286`–`$7E:228A` | `STORY_CHEST_FLAGS_2286` (`u8[5]`) | Split into 5 named `u8` flag bytes + bit names | Each byte used individually as `<0x2286..228a, bit>` in scripts. |
| `$7E:228C`–`$7E:22D9` | `STORY_PROGRESSION_FLAGS_228C` (`u8[78]`) | Split into per-byte flag entries as bits are identified + bit names | 78-byte array; many bytes (`$228C..$22D9`) appear as raw `<0x22xx, bit>` in scripts. |
| `$7E:22DC`–`$7E:22E8` | `STORY_ROOM_FLAGS_22DC` (`u8[13]`) | Split into 13 named `u8` flag bytes + bit names | Every byte `$22DC..$22E8` is used individually in scripts (15–60 refs each). |
| `$7E:22E9` | `ROOM_TRANSITION_MODE` (`u8`) | Rename to `*_FLAGS` (e.g. `ROOM_TRANSITION_FLAGS`) + bit names | Used as bitflags (`set_flag <0x22e9, 0x08>, 1`, 18 refs), not an enum mode. |
| `$7E:22EA` | `GAMEPLAY_FLAGS_22EA` (`u8`) | Drop `_22EA` suffix + add bit names | Hex-suffixed flag byte (41 script refs). |
| `$7E:22EB` | `ROOM_TRANSITION_AND_SCRIPT_FLAGS_22EB` (`u8`) | Drop `_22EB` suffix + add bit names | Hex-suffixed flag byte (48 script refs). |
| `$7E:22EC` | `ROOM_MUSIC_TRANSITION_FLAG` (`u8`) | `ROOM_MUSIC_TRANSITION_FLAGS` + bit names | Pluralize to `*_FLAGS` (bits `0x02`, `0x40`, `0x80` used in scripts). |
| `$7E:22ED` | `STORY_FLAGS_22ED` (`u8`) | Semantic name + bit names | Hex-suffixed flag byte (17 script refs). |
| `$7E:22EE`–`$7E:22EF` | `SCRIPT_EXECUTION_LOCK_FLAGS` (`u16`) | Split into 2 `u8` flag bytes (`_0`, `_1`) + bit names | Both `$22EE` (19 refs) and `$22EF` (25 refs) are accessed as 8-bit `<0x22ee/f, bit>` flags in scripts. |
| `$7E:22F0`–`$7E:22F9` | `STORY_FLAGS_22F0` (`u8[10]`) | Split into 10 named `u8` flag bytes + bit names | Every byte `$22F0..$22F9` is accessed individually in scripts (8–41 refs each). |
| `$7E:22FE` | `STORY_EXPLORATION_STATE_22FE` (`u8`) | Semantic name (drop `_22FE` suffix) | Hex-suffixed name. |

---

## 3. Conflicting / Wrong / Inconsistent Names (`wram-map.md` vs `displayNames` / JSON Outputs)

`wram-vars.mts` prefers `displayNames` (`names.json` / compiler `MEMORY` enum) over `wram-map.md`, creating mismatches across `wram/`, `scripts/`, `alchemy/`, `equipment/`, and `items/`.

| Address | `wram-map.md` | `displayNames` / JSON Output | What Changes & Why |
|---|---|---|---|
| `$7E:0100`–`$0103` | `PPU_FRAME_COUNTER_LOW` / `_HIGH` | `FRAME_COUNTER_1` / `_2` | Align to one canonical name (`PPU_FRAME_COUNTER_LOW`/`HIGH` or `FRAME_COUNTER_1`/`2`). |
| `$7E:0104` | `JOYPAD1_HELD` | `INPUT_P1` | `wram/session.json` has `JOYPAD1_HELD` with `INPUT_P1` as an alias cell; unify. |
| `$7E:0341` | `LAST_SPAWNED_ENTITY` | `LAST_ENTITY` | Unify to `LAST_SPAWNED_ENTITY` (or `LAST_ENTITY`). |
| `$7E:0ABE`–`$0AC5` | `EQUIPPED_HELMET`, `ACCESSORY`, `BRACERS`, `BODY_ARMOR` | `CURRENT_ARMOR_COLLAR`, `CHEST`, `HELM`, `GLOVE` | Slot mapping disagrees completely between `wram-map.md` and `displayNames`; verify in ROM and unify. |
| `$7E:0AD2`–`$0ADA` | `RING_EQUIPPED_ALCH_0..8` | `SELECTED_ALCHEMY_8..0` | Numbered in opposite order (`0..8` vs `8..0`); unify. |
| `$7E:0ADD`–`$0AF8` | `WEAPON_SKILL_FIST`, `BONE_CLUB`, `SPIDER_CLAW`, …, `EXP_PADDING` (`$0AF7`) | `LEVEL_FIST`, `LEVEL_1_SWORD`, `LEVEL_2_SWORD`, …, `LEVEL_BAZOOKA` (`$0AF7`) | **`wram-map.md` is wrong/shifted here**: `$0AE1` is Gladiator Sword (not Spider Claw), and `$0AF7` is Bazooka skill (not `WEAPON_SKILL_EXP_PADDING`). `equipment/weapons/*.json` uses `LEVEL_*`. Fix `wram-map.md` to match the true weapon order. |
| `$7E:0B07` | `BOY_CHARGE_CAPACITY` | `LEVEL_DOG` | Settled 2026-12-17: the Dog's attack level ($8F:97C0); renamed `DOG_ATTACK_LEVEL`. |
| `$7E:0BFE` | `MODE7_CAMERA_TARGET_OFFSET_Y+$1` (`$0BFD`, `u16`) | `RING_MENU_BOY_ARMOR_CHEST` | Verify `$0BFE` vs `$0BFD` (`MODE7_CAMERA_TARGET_OFFSET_Y` size/addr vs `RING_MENU_BOY_ARMOR_CHEST`). |
| `$7E:1278`–`$1287` | `SOUND_COMMAND_MAILBOX` (`$1278`), `PALETTE_CYCLE_STEP_0..6` | `PALETTE_SLOT_1..6`, `PALETTE_SLOT_BOY`, `PALETTE_SLOT_DOG` | Completely different meanings at `$1278` (`SOUND_COMMAND_MAILBOX` vs `PALETTE_SLOT_1`); verify in ROM and unify. |
| `$7E:2210`, `$7E:2234` | `BOY_NAME_BUFFER`, `DOG_NAME_BUFFER` | `BOY_NAME`, `DOG_NAME` (and `characters/records/{boy,dog}.json` outputs `"$7E2210"`, `"$7E2234"`) | `characters.mts` should emit `wram/BOY_NAME_BUFFER` / `wram/DOG_NAME_BUFFER` (or `BOY_NAME` / `DOG_NAME`) instead of raw `"$7E2210"` / `"$7E2234"`. |
| `$7E:231D`–`$2344` | `ARMOR_QTY_GRASS_VEST` .. `ARMOR_QTY_SPOT_COLLAR` | `CHEST_1_1`..`4_3`, `HELM_1_1`..`4_3`, `GLOVE_1_1`..`4_3`, `COLLAR_1..4` | **`displayNames` is misnumbered**: `$2334` is Vine Bracer (armlet), not `HELM_4_3`; `$233D..$2340` are Collars, not `GLOVE_3_3..4_3`. Adopt `wram-map.md`'s `ARMOR_QTY_*` names. |
| `$7E:2348` | `AMMO_RESERVED_2348` | `CURRENCY_CURRENT` | Drop `_2348` suffix or unify with `CURRENCY_CURRENT`. |
| `$7E:235F`–`$2360` | `dog_companion_attack_mode` (`u16`, lowercase) | `CURRENT_WEAPON` (`$235F`), `CURRENT_WEAPON_TYPE` (`$2360`) | `wram-map.md` is lowercase and wrong (`$235F` is Boy's current weapon); split/rename to `CURRENT_WEAPON` (`u8`) and `CURRENT_WEAPON_TYPE` (`u8`). |
| `$7E:2363` | `DOG_FORM_INDEX` (`DogType`) | `DOG_READ` | Unify to `DOG_FORM_INDEX` (`DOG_READ` is a redundant alias cell). |
| `$7E:23C5`, `$23D9`, `$23DD` | `COMPANION_LEASH_RADIUS`, `ANIMATION_PLAY_OVERRIDE`, `QUEUED_ROOM_EXIT_TRIGGER_1` | `ENEMY_SPAWNER_UNKNOWN_1`, `UNKNOWN_ETERNAL_DUST_DROP_PROPERTY`, `ENEMY_SPAWNER_UNKNOWN_2` | Replace `UNKNOWN` names in `displayNames` with `wram-map.md`'s proper names. |
| `$7E:2433` | `SPAWN_SYSTEM_ENABLE` | `ENEMY_SPAWNER_QUANTITY` | Unify to one name. |
| `$7E:2441`, `$7E:2443` | `ROOM_TILESET_GRAPHIC_BANK`, `ROOM_METATILE_DESCRIPTOR_PTR` | `GET_WEAPON`, `CHANGE_DOGGO` | Verify whether `$2441`/`$2443` are script args or room tileset fields and unify. |
| `$7E:2446`–`$2448` | `PRESELECT_ALCHEMY+$1`, `TRANSACTION_COST` | `MUSIC_STACK_1`, `MUSIC_STACK_2`, `MUSIC_STACK_3` | Completely different meanings/sizes; verify and unify. |
| `$7E:2463` | `DIALOGUE_TEMP_ARG_0` | `MARKET_ITEM_ID` | Replace `DIALOGUE_TEMP_ARG_0` in `wram-map.md` with `MARKET_ITEM_ID`. |
| `$7E:24A7` | `SIMULATION_SCRATCH_A7` | `TRAJECTORY_VY` | Replace hex-suffixed `SIMULATION_SCRATCH_A7` in `wram-map.md` with `TRAJECTORY_VY`. |
| `$7E:24B3`–`$24B7` | `SCRIPT_CALL_ARG_1..3` | `TRAJECTORY_INITIAL_VY`, `TRAJECTORY_MAX_VY`, `TRAJECTORY_VX` | Unify to the more specific `TRAJECTORY_*` names (or document dual use). |
| `$7E:24C3` | `TRANSITION_STAGING_C3` | `PIPE_DESTINATION_ID` | Replace hex-suffixed `TRANSITION_STAGING_C3` in `wram-map.md` with `PIPE_DESTINATION_ID`. |
| `$7E:2517`–`$252F` | `sram_chest_flags_0..12` (lowercase!) | `ANNIHILATION_AMULET`..`TICKET_FOR_EXHIBITION` | **`wram-map.md` is lowercase and wrong**: these are Antiqua trade good quantities, not chest flags. Rename to `TRADE_GOOD_QTY_*` (or match `displayNames`). |
| `$7E:2533` | `sram_boss_defeated_flags` (lowercase!) | `NEXT_ENEMY_FOLLOWS_ENTITY` | Uppercase and verify meaning (`sram_boss_defeated_flags` vs `NEXT_ENEMY_FOLLOWS_ENTITY`). |
| `$7E:2F52`–`$2F97` | `FORMULA_XP_<FORMULA>` | `LEVEL_LOW_<FORMULA>` | `alchemy/formulas/*.json` uses `LEVEL_LOW_*`; unify naming convention. |
| `$7E:2F98`–`$2FDD` | `FORMULA_COMBAT_POWER_ARRAY` (`u8[70]`) | 32× `LEVEL_HIGH_<FORMULA>`, plus 3× `ALCHEMY_LEVEL_{ATLAS,DEFEND,SPEED}` | **Inconsistent in `alchemy/formulas/*.json`**: Atlas (`$2F9A`), Defend (`$2FA6`), and Speed (`$2FD6`) are named `ALCHEMY_LEVEL_*` while the other 32 formulas are `LEVEL_HIGH_*`. Rename those 3 to `LEVEL_HIGH_ATLAS`, `LEVEL_HIGH_DEFEND`, `LEVEL_HIGH_SPEED`, and split `u8[70]` into 35 `u16` entries. |

---

## 4. Suboptimal Names in `wram-map.md` (Lowercase, Hex-Suffixed, Generic Blocks)

1. **75 Lowercase Names in `wram-map.md`** (should be `UPPER_SNAKE_CASE` to match all other WRAM identifiers):
   - `$7E:01BF`–`$021F`: `palette_bg_4`..`palette_bg_7` → `PALETTE_BG_4`..`PALETTE_BG_7` (matches `displayNames`)
   - `$7E:023F`–`$031F`: `palette_spr_0`..`palette_spr_7` → `PALETTE_SPR_0`..`PALETTE_SPR_7` (matches `displayNames`)
   - `$7E:08FA`–`$0A1A`: `viewport_collision_row_0`..`viewport_collision_row_9` → `VIEWPORT_COLLISION_ROW_0`..`9` (matches `displayNames`)
   - `$7E:0B15`–`$0B79`: `game_boot_signature`, `new_game_init_flag`, `dialogue_audio_beep_tick`, `alchemy_cast_effect_id`, `dialogue_scroll_timer`, `joypad_button_hold_timer`, `joypad_edge_trigger_mask` → `UPPER_SNAKE` (matches `displayNames`)
   - `$7E:1447`–`$144D`: `dog_form_base_magic_def`, `dog_form_base_evade`, `dog_form_base_hit_rate`, `dog_form_scent_radius` → `UPPER_SNAKE`
   - `$7E:200A`–`$200F`: `audio_chan_vol_atten_a`..`f` → `AUDIO_CHAN_VOL_ATTEN_A`..`F`
   - `$7E:235C`–`$235F`: `dog_ai_alert_timer`, `dog_ai_leash_distance`, `dog_ai_collision_mode`, `dog_companion_attack_mode` → `UPPER_SNAKE` (and fix `$235F`, see §3)
   - `$7E:2517`–`$2533`: `sram_chest_flags_0..13`, `sram_boss_defeated_flags` → `UPPER_SNAKE` (and fix `$2517..$252F`, see §3)
   - `$7E:3A3E`–`$3A7E`: `damage_popup_boy_node`, `damage_popup_dog_node` → `DAMAGE_POPUP_BOY_NODE`, `DAMAGE_POPUP_DOG_NODE`
   - `$7E:3C71`–`$3D86`: `boss_segment_target_x/y`, `boss_segment_offset_x/y`, `boss_segment_slot_2..5` → `UPPER_SNAKE`
   - `$7E:6C91`–`$AA58`: `dynamic_vram_tiles_8x8`, `tier1_tile_slot_lookup`, `tier1_cache_slot_tiles`, `tier1_lru_head_node`, `tier1_lru_tail_node`, `tier2_tile_slot_lookup`, `tier2_cache_slot_tiles` → `UPPER_SNAKE`

2. **Remaining Hex-Suffixed Names in `wram-map.md`** (outside §2 flags and §3 conflicts):

| Address | Current Name | Recommended Change |
|---|---|---|
| `$7E:0EB6`, `$0EB8`, `$0EBA` | `ENTITY_TICK_FLAGS_10`, `_12`, `_14` | Rename by entity/subsystem role (or `ENTITY_TICK_FLAGS_0..2`) |
| `$7E:1445` | `DOG_FORM_ANIM_10` | Rename by field role in dog form struct (e.g. `DOG_FORM_ANIM_FLAGS` / `_SPEED`) |
| `$7E:2421`, `$7E:2423` | `ENGINE_CONTEXT_SCRATCH_21`, `_23` | `displayNames` already calls them `TRIGGER_INTERACTION_X`, `TRIGGER_INTERACTION_Y` |
| `$7E:24CF`–`$2511` | `CUTSCENE_WAYPOINT_X_CF`..`CUTSCENE_WAYPOINT_Y_2505`, `TIMED_EVENT_TARGET_X_07`..`Y_11` | Replace hex suffixes (`_CF`, `_D1`, ..., `_07`, `_09`) with array/waypoint indices (`_0.._N`) or semantic names |
| `$7E:2557` | `PUZZLE_STATE_2557` | Drop `_2557` suffix once specific puzzle is confirmed |

3. **Frequent `SYMBOL+$offset` References in `code/*.asm`**:
   `code/*.asm` emits 334 distinct `SYMBOL+$offset` expressions where a struct or block lacks named sub-entries in `wram`:
   - `DIRECT_PAGE_BLOCK+$00..$FF` (e.g., `DIRECT_PAGE_BLOCK+$90` 12x, `+$60` 8x, and `$00C3` `SCREEN_SHAKING`) — `DIRECT_PAGE_BLOCK` is a monolithic 256-byte `DirectPageBlock` instead of named direct-page variables/cells.
   - `PROJECTILE_ACTIVE_SLOT_0+$02`, `+$07`, `+$0D`, `+$12`, `+$17` (6–11x each) — `PROJECTILE_ACTIVE_SLOT_0` lacks named field offsets or struct decomposition.
   - `LAVA_PALETTE_ROTATION+$2..$E` (6x each), `CRYSTAL_PALETTE_CYCLE+$2..$8` (6x each), `ROOM_METATILE_GRID+$2/+4` (13x/39x), `TALONS+$2` (31x), `CURRENCY_FORMATTED_STRING_BUF+$1` (12x).
