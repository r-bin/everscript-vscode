---
addr: $7E:2358
name: PYRAMID_ENTRANCE_SECTOR
type: u8
tags: [map, pyramid, party]
confidence: verified
evidence: ["cdl", "script: the doors of rooms 6, 0x55, 0x56 write it when the Dog walks in and $2357 when the Boy does; the enter scripts compare each with the room's own floor", "play: tests/debugger/party/stability-one-character.test.mts"]
see: [knowledge/wram/PYRAMID_CURRENT_LEVEL.md, docs/2p/one-character-scenes.md]
---
The Dog's floor in the Antiqua pyramid: 0 outside, 1 bottom, 2 top (the Boy's: `$7E:2357`).
Previously believed: an entrance index word.
