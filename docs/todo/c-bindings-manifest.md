# C bindings to 100 %: every SOE_BIND bindable by the recomp

Goal: every binding in `reconstructed-c/` has no blocker in the bindings manifest
(`node tools/c-to-rom/manifest.mts --summary`), so the SecretOfEvermoreRecomp can bind it from one line in its
`recomp/bindings.txt`. Binding and proving there (regen, replay 01, `bindings-proof.mts bisect|mutate`) is a later
step, not part of this goal.

## State (2026-12-05, v0.500.0)

| | Bindable | Blocked |
|---|---|---|
| Before (v0.499.0) | 129 / 321 | 192 |
| Now | **206 / 321** | 115 |

What changed:
- **75 files got `SOE_AT` marks** (agents working from `disasm.mts --walk`, checked with `check-marks.mts`). Each kept
  file compiles with `-DSOE_COST`, and its host object code without `SOE_COST` is identical to the previous commit's
  (clang -O2, objdump), so the ROM build and G1 are unchanged by construction. Ratings updated (`rate-files.mts --update`).
  **The marks themselves are not yet proven**: only a recomp replay can show a wrong one (a mark not reached aborts;
  a wrongly taken branch is a desync).
- **8-bit X and STP are no longer blockers.** The recomp's generic helper (`src/soe_bindings.c` `hle_leaf`) now takes
  the X width from a new `x8` column of `SOE_LEAVES` (written by its `tools/bindings.mts` from the manifest), and the
  host has `soe_stp`: it charges the walk up to the asm's STP (`soe_cost_to_stp`) and hands over to the ROM code at
  that STP, which stops the CPU as on hardware. Recomp commit on its `develop`, local, not pushed; built, no replay run
  (the 117 existing rows all have `x8 = false`, so they behave as before).

## How to continue

1. **24 drafted files were reverted**: their compiled code changed (I/O through `soe_io_*`, restructured branches), so
   they need G1 before they can go in. The drafts are in `out/c-to-rom/marks-drafts/diffrom-24.patch` (local, not
   committed): `git apply` it, check each with `node tools/c-to-rom/check-marks.mts <name>`, run
   `npm run govern -- node tools/c-to-rom/g1.mts <names>`, keep what passes. Marked "draft" in the table below.
2. **The rest** (no marks, unmarked targets, I/O): same recipe as the agents used. Per binding, read
   `node tools/c-to-rom/disasm.mts <entry> --walk` next to the C. Put `SOE_AT(entry)` first, `SOE_AT(target)` first on
   every C path of a taken branch (loop heads every iteration), and a fall-through mark where a later branch shares the
   target. I/O becomes `soe_io_read/write8/16` in asm order. Rules: c-style skill, "What the recomp's binding needs";
   semantics: recomp `src/soe_cost.c` (`soe_at`, `walk_one`, `soe_cost_io`).
3. **Gate a file that only gains marks** without G1: compile both ways and compare the host object code (no change
   = no change to the ROM build). A file whose code changes needs G1.
4. **Then in the recomp:** `npm run recomp` (writes the manifest), recomp `tools/import.mts`, add names to
   `recomp/bindings.txt`, regen, build, replay 01, `tools/compare/bindings-proof.mts bisect|mutate`.
   `entity_linked_list_validate_entity` and `companion_breadcrumb_fifo_delete_node` are the first `soe_stp` users,
   `sub_90D6FB` the first 8-bit X row: prove those first.

## Still blocked (115 bindings)

"only through: X": its own C is fine, but it calls X's C, which is blocked.

| File | Bindings | Blocker | Draft |
|---|---|---|---|
| `80/808507_enable_nmi_auto_joypad.c` | enable_nmi_auto_joypad | I/O not soe_io_* |  |
| `80/80859B_random_number_generator.c` | random_number_generator | no marks |  |
| `80/8085FA_cgram_palette_dma_enqueue_or_immediate.c` | cgram_palette_dma_enqueue_or_immediate | I/O not soe_io_* |  |
| `80/808650_vram_dma_upload_tile_block.c` | vram_dma_upload_tile_block | I/O not soe_io_* |  |
| `80/80870C_format_16bit_integer_to_decimal_digits.c` | format_16bit_integer_to_decimal_digits | I/O not soe_io_* | yes |
| `80/808860_vram_dma_stream_rectangular_tile_matrix.c` | vram_dma_stream_rectangular_tile_matrix | I/O not soe_io_* | yes |
| `80/808D4D_wram_game_state_dma_zero_fill.c` | wram_game_state_dma_zero_fill | I/O not soe_io_* | yes |
| `80/808D82_room_temp_ram_dma_zero_clear.c` | room_temp_ram_dma_zero_clear | I/O not soe_io_* |  |
| `80/808E9A_map_decompression_terrain_collision_words_dma.c` | map_decompression_terrain_collision_words_dma | no marks, I/O not soe_io_* |  |
| `80/80AEAC_math_vector_2d_angle_and_distance_calc.c` | math_vector_2d_angle_and_distance_calc | I/O not soe_io_* | yes |
| `80/80B21F_format_32bit_integer_to_decimal_ascii.c` | format_32bit_integer_to_decimal_ascii | no marks |  |
| `80/80B3B0_title_screen_ppu_layer_registers_init.c` | title_screen_ppu_layer_registers_init | I/O not soe_io_* |  |
| `80/80B406_title_screen_background_graphics_and_palette_dma.c` | title_screen_background_graphics_and_palette_dma | no marks, I/O not soe_io_* |  |
| `8C/8C805B_spc700_ipl_stream_uploader.c` | spc700_ipl_stream_uploader | no marks, raw IO8/IO16, I/O not soe_io_* |  |
| `8C/8C818D_spc700_stream_advance_bank_pointer_short.c` | spc700_stream_advance_bank_pointer_short | unmarked targets |  |
| `8C/8C8195_spc700_stream_advance_bank_pointer.c` | spc700_stream_advance_bank_pointer | no marks |  |
| `8C/8C81D4_apu_wait_ready_timeout.c` | apu_wait_ready_timeout | no marks, I/O not soe_io_* |  |
| `8C/8C81FD_spc_handshake.c` | apu_command_handshake | no marks, I/O not soe_io_* |  |
| `8C/8C8619_audio_music_fade_step.c` | audio_music_fade_step | no marks |  |
| `8C/8C9DAF_font_metrics_table_setup.c` | font_metrics_table_setup | I/O not soe_io_* | yes |
| `8C/8CAF2B_window_tilemap_buffer_init.c` | window_tilemap_buffer_init | no marks, raw IO8/IO16, I/O not soe_io_* |  |
| `8C/8CAFE6_mode7_stream_dialogue_window_rows.c` | mode7_stream_dialogue_window_rows | no marks, I/O not soe_io_* | yes |
| `8C/8CAFEB_dialogue_window_arrow_cursor_draw.c` | dialogue_window_arrow_cursor_draw | no marks, I/O not soe_io_* | yes |
| `8C/8CAFFC_mode7_tilemap_row_dma_stream.c` | mode7_tilemap_row_dma_stream | no marks, I/O not soe_io_* |  |
| `8C/8CB5A4_dialogue_window_glyph_vram_buffer_alloc.c` | dialogue_window_glyph_vram_buffer_alloc | no marks, I/O not soe_io_* |  |
| `8C/8CC6CB_field_transient_effects_and_particles_oam_render.c` | field_transient_effects_and_particles_oam_render | no marks |  |
| `8C/8CCEE9_script_stop_all_threads.c` | script_stop_all_threads | no marks |  |
| `8C/8CCF18_script_allocate_slot.c` | script_allocate_slot | no marks |  |
| `8C/8CD428_script_op_05_jump_back.c` | script_op_05_jump_back | no marks |  |
| `8C/8CD434_script_jump_relative.c` | script_jump_relative | unmarked targets |  |
| `8C/8CD6A7_opcode_30_32_play_sound.c` | script_op_30_32_play_sound | no marks |  |
| `8C/8CD71F_script_op_ae_write_local_tile_pair.c` | script_op_ae_write_local_tile_pair | no marks | yes |
| `8C/8CD967_script_window_record_operand.c` | script_window_record_operand | I/O not soe_io_* | yes |
| `8C/8CDA60_opcode_6e_walk_to_tile_direct.c` | script_op_6e_walk_to_tile_direct | no marks | yes |
| `8C/8CDAA6_script_face_target_or_jitter.c` | sub_8CDA69, script_face_target_or_jitter | no marks |  |
| `8C/8CDB25_freeze_boy_and_dog.c` | freeze_boy_and_dog, sub_8CDB31 | no marks |  |
| `8C/8CDC9A_script_op_a2_spawn_at.c` | script_op_a2_spawn_at | no marks |  |
| `8C/8CDDFF_opcode_5d_object_state_by_flag.c` | script_op_5d_set_object_state_by_flag | no marks |  |
| `8C/8CE20F_opcode_82_restore_screen_layers.c` | restore_color_math_snapshot | no marks, I/O not soe_io_* | yes |
| `8D/8DB481_sub_8DB481.c` | sub_8DB481 | no marks |  |
| `8E/8E9A86_init_equipment_screen_slots.c` | init_equipment_screen_slots | no marks |  |
| `8E/8E9B16_sub_8E9B16.c` | sub_8E9AC3, sub_8E9B16 | no marks |  |
| `8E/8EE08B_field_screen_ppu_layers_and_hud_vram_init.c` | field_screen_ppu_layers_and_hud_vram_init | I/O not soe_io_* | yes |
| `8F/8F8398_character_defense_and_buff_rebuild.c` | character_defense_and_buff_rebuild | no marks |  |
| `8F/8F857D_companion_stats_scaling_and_form_rebuild.c` | companion_stats_scaling_and_form_rebuild | no marks |  |
| `8F/8F9210_equipment_weapon_equip_and_buff_sync.c` | equipment_weapon_equip_and_buff_sync | no marks |  |
| `8F/8F9937_companion_waypoint_anchor_init.c` | companion_waypoint_anchor_init | unmarked targets |  |
| `8F/8F9DBD_entity_cardinal_facing_direction_resolve.c` | entity_cardinal_facing_direction_resolve | no marks |  |
| `8F/8F9E49_companion_breadcrumb_fifo_delete_node.c` | companion_breadcrumb_fifo_delete_node | unmarked targets |  |
| `8F/8F9EA3_companion_waypoint_raycast_probe.c` | companion_waypoint_raycast_probe | only through: companion_metatile_raycast_line_stepper |  |
| `8F/8F9F05_companion_metatile_raycast_line_stepper.c` | companion_metatile_raycast_line_stepper | I/O not soe_io_* |  |
| `8F/8FA78A_particle_emitter_bind_entity_coordinates.c` | particle_emitter_bind_entity_coordinates | unmarked targets |  |
| `8F/8FA7AA_waypoint_set_target_coordinates.c` | waypoint_set_target_coordinates | unmarked targets |  |
| `8F/8FA8E2_entity_release_waypoint_node_and_signal.c` | sub_8FA8C0, entity_release_waypoint_node_and_signal | no marks |  |
| `8F/8FA946_elevation_plane_transition_gate.c` | elevation_plane_transition_gate | no marks |  |
| `8F/8FAEEA_sub_8FAEEA.c` | sub_8FAEEA | no marks, I/O not soe_io_* | yes |
| `8F/8FAF48_probe_metatile_collision.c` | probe_metatile_collision | no marks |  |
| `8F/8FB2BE_alloc_entity_slot_from_free_list.c` | alloc_entity_slot_from_free_list | no marks |  |
| `8F/8FB31E_entity_collision_slot_deactivate_and_detach.c` | entity_collision_slot_deactivate_and_detach, entity_wake_up_and_resume_ai | no marks |  |
| `8F/8FB434_opcode_camera_room.c` | spawn_characters_and_position_camera | no marks |  |
| `8F/8FB8F0_combat_weapon_charge_attack_hit_detection.c` | combat_weapon_charge_attack_hit_detection | no marks, raw IO8/IO16, I/O not soe_io_* | yes |
| `8F/8FC02B_scale_damage_by_stamina.c` | scale_damage_by_stamina | no marks |  |
| `8F/8FC06D_calc_damage_with_defense_and_variance.c` | calc_damage_with_defense_and_variance | unmarked targets |  |
| `8F/8FC2D1_entity_set_position.c` | entity_set_position | no marks, I/O not soe_io_* | yes |
| `8F/8FC40F_entity_sleep_wake.c` | entity_sleep_wake | unmarked targets | yes |
| `8F/8FC7C4_sub_8FC7C4.c` | sub_8FC7C4 | no marks |  |
| `8F/8FD879_ai_pick_target.c` | ai_pick_target | no marks |  |
| `8F/8FD9D1_enemy_attack_reach_test.c` | enemy_attack_reach_test | no marks |  |
| `90/90811B_entity_set_flag_0040.c` | entity_set_flag_0040 | no marks | yes |
| `90/908139_anim_record_check_script_ref_matches.c` | anim_record_check_script_ref_matches | unmarked targets |  |
| `90/90824B_entity_anim_set_walk.c` | entity_anim_set_walk | unmarked targets |  |
| `90/908260_sub_908260.c` | sub_908260 | unmarked targets |  |
| `90/908279_sub_908279.c` | sub_908279 | no marks |  |
| `90/90828E_entity_start_default_action_anim.c` | entity_start_default_action_anim | no marks |  |
| `90/9082D8_select_attack_level_by_stamina.c` | select_attack_level_by_stamina | unmarked targets |  |
| `90/908317_anim_select_attack_tier3.c` | anim_select_attack_tier3 | no marks | yes |
| `90/90866C_animation_step_direction_dispatch.c` | animation_step_direction_dispatch | no marks |  |
| `90/908810_entity_trigger_action_animation_sequence.c` | entity_trigger_action_animation_sequence | no marks |  |
| `90/9088F3_animation_script_send_apu_command_30.c` | animation_script_send_apu_command_30 | no marks |  |
| `90/90934B_vram_stream_16x16_tile_column_batch.c` | vram_stream_16x16_tile_column_batch | no marks |  |
| `90/909379_calc_visible_tilemap_bounds_from_scroll.c` | calc_visible_tilemap_bounds_from_scroll | no marks, I/O not soe_io_* |  |
| `90/9093AA_room_tilemap_camera_scroll_seam_update.c` | room_tilemap_camera_scroll_seam_update | no marks, I/O not soe_io_* |  |
| `90/909815_tile_property_at_pixel_xy.c` | tile_property_at_pixel_xy | raw IO8/IO16, I/O not soe_io_* |  |
| `90/9098A5_screen_shake_jitter.c` | screen_shake_jitter | no marks, I/O not soe_io_* |  |
| `90/9098ED_screen_flash_effect_timer_tick.c` | screen_flash_effect_timer_tick | unmarked targets |  |
| `90/909A58_sub_909A58.c` | room_tilemap_layer2_parallax_offset_calc, sub_9099CE, room_collision_word_fetch_at_pixel_coords, sub_909A58 | no marks, I/O not soe_io_* |  |
| `90/90A0B2_room_canopy_terrain_tilemap_row_stride_index.c` | room_canopy_terrain_tilemap_row_stride_index | no marks |  |
| `90/90A1B4_map_anim_tile_channel_tick_and_vram_stream.c` | map_anim_tile_channel_tick_and_vram_stream | only through: vram_dma_upload_tile_block |  |
| `90/90A320_tile_anim_init.c` | map_tile_anim_and_cuttable_terrain_init | I/O not soe_io_* | yes |
| `90/90A4A6_hud_minimap_vram_blit.c` | hud_minimap_vram_blit | no marks |  |
| `90/90A5D0_minimap_cell_stride_and_palette_calc.c` | minimap_cell_stride_and_palette_calc | I/O not soe_io_* |  |
| `90/90A650_minimap_poi_blip_project.c` | minimap_poi_blip_project | no marks, I/O not soe_io_* |  |
| `90/90CBC8_cgram_dma_commit_15_palettes.c` | cgram_dma_commit_15_palettes | I/O not soe_io_* | yes |
| `90/90CD80_sprite_palette_allocator.c` | sprite_palette_allocator | no marks |  |
| `90/90CFB8_sprite_tile_vram_dma_enqueue.c` | sprite_tile_vram_dma_enqueue | only through: cgram_palette_dma_enqueue_or_immediate |  |
| `90/90D020_palette_families.c` | load_up_to_7_tile_families_from_map_palette | no marks, I/O not soe_io_* |  |
| `90/90D2A6_graphics_color_555_linear_blend_lerp.c` | graphics_color_555_linear_blend_lerp | no marks, I/O not soe_io_* |  |
| `90/90D2F4_sub_90D2F4.c` | sub_90D2F4 | no marks, I/O not soe_io_* | yes |
| `90/90D31E_sub_90D31E.c` | sub_90D31E | no marks, I/O not soe_io_* | yes |
| `90/90D34C_memory_block_copy_indirect_words.c` | memory_block_copy_indirect_words | unmarked targets, I/O not soe_io_* |  |
| `90/90D50F_palette_cycle_setup.c` | palette_cycle_setup | no marks |  |
| `90/90D58C_cgram_animated_palette_timer_tick_and_step.c` | cgram_animated_palette_timer_tick_and_step | no marks |  |
| `90/90D6EB_projectile_cluster_inc_decay_timer_if_even.c` | projectile_cluster_inc_decay_timer_if_even | no marks | yes |
| `90/90D732_projectile_particle_frame_tick_or_expire.c` | sub_90D6FB, projectile_particle_frame_tick_or_expire | no marks | yes |
| `90/90DFA9_projectile_motion_and_trail_render_tick.c` | projectile_motion_and_trail_render_tick | no marks |  |
| `91/91CBB1_spell_projectile_polar_to_cartesian_trajectory_calc.c` | spell_projectile_polar_to_cartesian_trajectory_calc | no marks |  |
