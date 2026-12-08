---
addr: 7E0F42
size: 2
kind: var
name: CONTROLLED_CHARACTER_PTR
title: Entity the player controls (Boy $4E89 or Dog $4F37)
lifetime: room
confidence: confirmed
tags: [boy, dog, entity, widescreen, widescreen.camera, script-vm]
evidence: ["disasm: $8F:80B4 stores #$4E89 to $0F3E and $0F42 at party setup", "disasm: $8C:CE99 sets room enter script owner to $0F42; $8C:E5A1 (opcode 0x98) and $8C:F17C (Select switch) read/update $0F42", "disasm: $90:94AB reads entity +$1A/+$1C through $0F42 for camera tracking"]
see: [knowledge/wram/ENTITY_PTR_BOY.md, knowledge/wram/ENTITY_PTR_DOG.md, knowledge/wram/CAMERA_SCRIPTED_TARGET_X.md]
---
Address of the entity record of the character the player is currently steering (`$7E:4E89` Boy or `$7E:4F37` Dog). The camera, room enter scripts, and targeting all follow this pointer. Sibling of `ENTITY_PTR_BOY` (`$0F3E`) and `ENTITY_PTR_DOG` (`$0F40`).

Previously believed: `CAMERA_TARGET_ACTOR_PTR` (named only for its camera-tracking read).
