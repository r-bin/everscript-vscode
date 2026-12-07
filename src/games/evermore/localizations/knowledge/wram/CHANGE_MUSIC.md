---
addr: $7E:238D
name: CHANGE_MUSIC
type: u16
tags: [music, door, room]
confidence: verified
evidence: ["cdl", "disasm", "script: door global FADE_OUT_STOP_MUSIC ($92:9E0C) runs music_fade_out (0x59) then CHANGE_MUSIC = 1; global $92:9E12 writes CHANGE_MUSIC = 0 before its 0x58", "script: room enter scripts test it before their song, e.g. room $25 at $94:CE9E `if! (CHANGE_MUSIC) goto` over music(0x12), room $38 at $93:865E over music(JUNGLE_AMBIENT)", "script: a door between two rooms with one song (village $25 <-> $26) calls no fade and leaves it 0, so the song plays on"]
---
The door handshake for music. An exit that leads to a room with another song fades the music out and sets it to
1 (`FADE_OUT_STOP_MUSIC`); the next room's enter script then starts its own song (`music(id)` right behind its
test of this cell). An exit between two rooms with the same song leaves it 0: the song plays on. The door
randomizer reads each room's song from that test and keeps the song playing across a shuffled door when
both rooms share it (`script-model/door-music.ts`, docs/door-randomizer/open-problems.md P4).
