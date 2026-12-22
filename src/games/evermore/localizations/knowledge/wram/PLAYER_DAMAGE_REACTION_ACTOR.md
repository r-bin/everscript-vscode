---
addr: 7E143C
end: 7E143D
kind: pointer
name: PLAYER_DAMAGE_REACTION_ACTOR
title: The character whose death ends the game (0 none, the Boy's record, then $FFFF while the game over plays)
lifetime: room
confidence: confirmed
tags: [engine, entity, combat, damage]
evidence: ["disasm: the death command ($90:84A7) stores Y here at $90:8554 for the Boy only; for the Dog (cpy #$4F37 at $90:854C) it skips the store", "disasm: the field tick reads it at $8E:E44E: 0 goes on, $FFFF skips the scripts, anything else calls the game-over scene $8E:E124, which stores $FFFF first; $80:8D49 clears it", "played 2026-12-22 (tests/debugger/party/death.test.mts): the Boy beaten with the Dog well: $FFFF and 'Sadly, ... never came back'; the Dog beaten: stays 0, the Dog gets up without HP"]
see: [routines/enemy_death_and_loot_drop_processor.md, routines/field_cutscene_freeze_init_and_entities_deactivate.md, docs/disassembly/engine-core/wram-map.md]
---
Set when the Boy's death animation reaches its end; the next field tick then plays the game over (black room, the two lying there, the text) and
restarts the game. It takes any value: the scene does not look at who it was. The name is older than this finding. The two-player mode notes the
second boy here as well (`FALLEN` in the party tab's `.asm`).
