---
addr: 7E14EA
size: 2
kind: var
name: WEATHER_CAMERA_PREV_Y
title: Ambient weather previous camera Y
lifetime: room
confidence: confirmed
tags: [weather, graphics]
evidence: ["disasm: ambient_weather_particles_frame_tick ($91:BE05) copies WEATHER_CAMERA_CURR_Y ($14EC) -> $14EA alongside WEATHER_CAMERA_CURR_X -> WEATHER_CAMERA_PREV_X"]
see: [knowledge/wram/WEATHER_CAMERA_CURR_Y.md, knowledge/wram/WEATHER_CAMERA_PREV_X.md]
---
Previous frame BG1 vertical scroll latched for ambient weather particle parallax/wrapping (`$7E:14EA`). Sibling of `WEATHER_CAMERA_PREV_X`.

Previously believed: `WEATHER_PARTICLE_PREV_Y`.
