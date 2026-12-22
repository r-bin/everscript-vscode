---
addr: 8EE124
size: 762
end: 8EE41D
kind: code
category: ⚙️
name: field_cutscene_freeze_init_and_entities_deactivate
title: Cutscene freeze initializer and entity slots deactivator
confidence: likely
tags: [field, engine, freeze, cutscene, entities]
evidence: ["disasm: invoked by per_frame_field_tick ($8E:E458) when $143C triggers; sets $143C = $FFFF; clears active flags for all 16 entity slots ($7E:3378..$7E:38B2); clears $0B29 bit 0; resets dialogue queue via $8C:C4F6; pauses background sound/cutscenes via $8C:C543; backs up palette buffer $7E:6187 to $7F:B400 (REA dossier 0x8ee124)"]
---
The game over: runs when $143C names a dead Boy ([PLAYER_DAMAGE_REACTION_ACTOR](../wram/PLAYER_DAMAGE_REACTION_ACTOR.md)), fades to black, lays the two down, shows "Sadly, ... never came back" and resets the game (`$8E:E3C3`), unless `$22EA` bit `$40` is set. Disables execution for all 16 entity slots, pauses dialog queues, saves palette buffers, and suspends standard field gameplay.
