---
addr: 7E10CE
end: 7E111D
kind: table
name: TERRAIN_THRESHOLDS
title: Room object state shown now (1 byte per object, 80 objects)
lifetime: room
confidence: confirmed
tags: [room, objects, triggers]
evidence: ["read: src/games/evermore/emulator/webview/menu-tabs/01-menu-local-obj-states.js reads 0x7E10CE + objIndex for all room objects", "read: src/games/evermore/resources/map-files.ts reads 0x7E10CE across d.objects.length", "read: src/games/evermore/emulator/webview/overlays/05-idle-sprites.js reads 160 bytes at 0x7E10CE, so its second half is TERRAIN_COUNTDOWNS", "poke in the running game (MesenCE-checked recomp, 2026-12-30): writing the wanted state at $7E:107E and the active word $7E:0FB0 moves $7E:10CE there one state at a time, and the grid follows cell for cell what the ROM's stamps say, in rooms 05, 4F, 67"]
see: [docs/disassembly/engine-core/wram-map.md]
---
One byte for each of up to 80 map objects: the state whose tiles are in the room's grid now. Indexed as `$7E:10CE + objIndex`.
The state a script asked for is `$7E:107E + objIndex` (TERRAIN_FRAME_INDICES); as long as the two differ, `$90:A36D`'s queue applies one stamp after the other.
In all it does one step a frame, whatever the number of objects under way. The next array, `$7E:111E`, counts each object's wait (TERRAIN_COUNTDOWNS).
Room scripts and player interactions modify these bytes (e.g. chests opened, doors unlocked, switches toggled, destructibles smashed) which determines which sprite frame or metatile graphic to render.

