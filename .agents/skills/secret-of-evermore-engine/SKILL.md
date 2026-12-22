---
name: secret-of-evermore-engine
description: "Use for how Evermore runs a room: Boy and Dog control, enter scripts, step-on and B triggers, entity records, the frame loop. An overview that links the detailed docs."
---

# How Evermore runs a room

An overview for writing scripts and rooms. The evidence is in the linked docs and knowledge entries; when this
page and an entry disagree, the entry wins.

## 1. Boy and Dog

- One is controlled, the other follows by AI; SELECT switches. `$7E0F42` points to the controlled record.
- Records are `$AE` bytes, linked by `+$5E`: Dog `$7E4F37` → Boy `$7E4E89`. X `+$1A`, Y `+$1C`, HP `+$2A`
  (`knowledge/wram/ENTITY_PLAYER_BOY.md`, `ENTITY_COMPANION_DOG.md`).
- Enemies, NPCs and other actors: 30 records of `$8E` bytes from `$7E3DE5` (`ENTITY_DYNAMIC_POOL`).
- A script that moves the Boy moves the Dog too, or the Dog stays behind.

## 2. A room's scripts

```
room load ─► enter script (once: camera, music, spawns, story branches)
          ─► field loop ─┬─ step-on trigger  (a character walks onto a box)
                         └─ B trigger        (B pressed or a weapon hits, at a box)
```

- **Enter script**: branches on story flags, so its spawns are candidates, not a fixed list. It tests
  `IN_ANIMATION` (`$7E22EB` bit 5, set by the door that led here): set, the `load_map` position is kept; clear,
  the room falls back to its default position.
- **Step-on**: boxes in 16-px cells, `cell = (pixel >> 4) + origin` with the origin at `$7E0F86`/`$7E0F88`. Checked while
  walking and only on cells with collision bit 14; the box last entered is latched in `$7E2429` (`$FFFF` = none)
  and does not fire twice. `tools/recomp/room-nav.js` prints a room's boxes with their destinations.
- **B trigger**: chests, gourds, sniff spots, signs, NPCs, obstacles.
- Spawn coordinates in enter scripts are 8-px units, no origin.
- Scripts run in 20 thread slots of `$4F` bytes at `$7E28FC` (`VM_SCRIPT_SLOTS`), in rounds with the game loop.

More: `docs/scripts/README.md` (VM, opcodes, loot, doors, spawns), `docs/map-format/map_collision_mechanics.md`,
the `map-entities` skill (boxes, damage, drawing), `docs/entities/off-screen-behaviour.md`.

## 3. The frame

- The field tick ends in `$8F:9817`, a spare-time loop: until the NMI bumps `$7E0100` it runs entity tasks
  round-robin, then `$80:8F85` finishes the frame. So **any change in cycles changes how much runs per frame**, and
  a vanilla recording drifts (`sample-playbacks` skill).
- 8×8 sprite tiles live in an LRU cache of 128 slots (slot = OBJ tile number): two linked lists at `$7E9727` (next)
  and `$7E96A5` (previous), sentinels `$80` (cache) and `$81` (used this frame). `$80:A4B5` allocates and queues
  uploads at `$7E15D6`; the NMI uploads only while `$7E00D9` is not 0. Tiles from `$80` up (HUD portrait) are not
  slots; a broken list hands one out anyway.
