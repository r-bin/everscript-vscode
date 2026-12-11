---
addr: 9080D2
size: 67
end: 908114
kind: code
category: ⚙️
name: entity_anim_frame_advance_step
title: Entity sprite animation frame counter step
confidence: likely
tags: [sprites, animation, entity, engine]
evidence: ["disasm: called by 13 routines across menus, cutscenes, and entity ticks ($8E:B33D, $8E:E124, $8E:E41E, $8F:AFFF); increments animation frame counter +$0E,X in target entity record; updates frame delay metrics and returns updated sprite pointer in X (REA dossier 0x9080d2)"]
---
Core sprite animation step routine that increments the frame counter in the entity record, advancing the animation playback position for characters, NPCs, and visual effects.

The field loop calls it once per tick and character at `$8F:B05F`, after the charge and AI tick (`$8F:CC1E`), with Y = `$4C` = the
character and A/X/Y 16 bits. Moving a character just before it, through `$8F:AD51` with the pixels in `$02` and the facing in `$04`,
is the same as a `step` command in its script: the Party tab's ROM slides the Boy this way (v0.556.0).
