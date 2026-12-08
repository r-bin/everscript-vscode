---
addr: 7E14EC
size: 2
kind: var
name: WEATHER_CAMERA_CURR_Y
title: Ambient weather current camera Y (from PPU_SHADOW_BG1VOFS)
lifetime: room
confidence: confirmed
tags: [weather, graphics]
evidence: ["disasm: ambient_weather_particles_frame_tick ($91:BE05) copies $14EC -> $14EE and PPU_SHADOW_BG1VOFS -> $14EC; read by projectile_bounding_box_offset_and_translate"]
see: [knowledge/wram/WEATHER_CAMERA_CURR_X.md, knowledge/wram/WEATHER_CAMERA_PREV_Y.md]
---
Current frame BG1 vertical scroll shadow (`PPU_SHADOW_BG1VOFS`) latched for ambient weather particle parallax/wrapping (`$7E:14EC`). Sibling of `WEATHER_CAMERA_CURR_X`.

Previously believed: `WEATHER_PARAMS_ALIGN_PAD` (alignment pad).
