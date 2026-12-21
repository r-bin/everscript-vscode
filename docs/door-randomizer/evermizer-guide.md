# Guide: which Evermizer item each entrance reaches

Back to [README.md](README.md). For anyone who has an Evermizer seed and wants to know, room by
room, what the Boy needs to reach each item and exit. This is the groundwork for shuffling doors
without making the seed unbeatable ([evermizer-logic.md](evermizer-logic.md)). How the tool decides
each answer, and its traps: [evermizer-checks.md](evermizer-checks.md).

## 1. What you need

- **The Evermizer ROM** you play (made at evermizer.com from your own US ROM).
- **Its spoiler log.** Evermizer only writes one when you ask for it (§2). The log says *what* lies
  where; the tool works out *which room* and *how to get there* from the game's own maps and scripts.
- **Your vanilla US ROM** (`Secret of Evermore (U) [!]`), in the ROM library or given with `--vanilla`.

None of these files belong in the repository; the tool reads them where they are.

## 2. Make the spoiler log

On evermizer.com, generate the seed again with the log switched on:

1. Keep the same Evermizer version as your ROM (the ROM's name says it, e.g. `v051`).
2. Load the same vanilla ROM.
3. Type the seed from your ROM's name (e.g. `10e17e7a96b70f8a`) into the Seed field yourself; a
   greyed-out seed is only a suggestion. Leave Mystery off.
4. Leave every other setting as it was. The letters after the version in the ROM's name are the
   settings string (`n` = Normal, all defaults).
5. Under **General**, set **Spoiler Log** to **On**. Change nothing else.
6. Generate, and allow both downloads: a ROM and `…_SPOILER.txt`.

Turning the log on does not change the settings string (measured on v051). For the owner's seed the
log fitted the ROM made without it: every one of its 286 pickup rows matched that ROM's pickups. The tool refuses a log whose seed, version or settings
differ from the ROM's.

## 3. Run the tool

```sh
npm run evermizer:access -- ~/Downloads/Evermizer_v051_n_<seed>_SPOILER.txt \
                            ~/Downloads/Evermizer_v051_n_<seed>.sfc
```

Options: `--vanilla <rom>` (else the ROM library's US ROM), `--out <dir>` (else
`out/evermizer-logic/`). It takes about 20 s and prints `339/339 checks placed in 70 rooms → …`.
Fewer than all rows placed means a log the tool has not seen before: the unplaced rows are listed
in the report.

Output: `<seed>.md` to read, `<seed>.json` for programs (every check with room and spot, every
room's matrix).

## 4. Read the report

### 4.1 The words

| Word | Meaning (from that entrance, on foot, inside that room) |
|---|---|
| **free** | reachable with nothing |
| **cut** | needs a weapon that cuts grass |
| **levitate** | needs Levitate to lift the stones away |
| **cut + levitate** | needs both; **a or b** means either set works |
| **not on foot** | the walk does not get there: a scripted passage, a gate, a ledge, another part of the room, or something not modelled (Revealer bridges) |

A **check** is one place that gives an item: a gourd (any pickup: gourds, chests, urns, items on
the floor), a boss drop, or an alchemist's formula. Entrances are named by the room you come from
and the tile you arrive on (`from 0x3d pipe maze @55,13`); `no door (scene)` is an arrival by a
cutscene.

### 4.2 The sections

1. **The main loop.** The game is won by finding the rocket parts (Diamond Eyes, Wheel, Gauge)
   and the Energy Core, then flying to Omnitopia. This table lists those checks, plus what opens
   the way (Levitate, Revealer, the weapons), with each one's room, act, and need per entrance.
2. **Placed by a pick.** Rows where the tool had to choose between rooms. Check these in the game
   before trusting them.
3. **One section per act**, a block per room with a check: its grass, stones and Revealer bridges,
   then a table *From* (entrance) | *Reaches* (checks and exits) | *Needs*. Exits behind a story
   gate show the gate (`[gate: …]`).

## 5. Worked example (the owner's seed `10e17e7a96b70f8a`, v051, `n`)

| Role | Where | From its entrances |
|---|---|---|
| Levitate | Cure alchemist, `0x34` Strong Heart's hut | free from `0x33` |
| Revealer | Slow Burn alchemist, `0x14` Ebon Keep, Tinker's room | free from all three doors |
| Gauge | gourd in `0x3e` volcano pipe-maze side rooms | free only from the pipe maze `0x3d` @55,13 |
| Diamond Eyes | bosses Rimsala `0x58`, Mungola `0x77`, Volcano Viper `0x3b` | free (boss rooms) |
| Wheel | boss Sons of Sth., `0x06` pyramid outside | free (a pick, check in-game) |
| Energy Core | gourd in `0x1e` colosseum holding room | free from `0x08`; not on foot from `0x1c` |

Read as a door shuffle: the door `0x3d` @55,13 must stay reachable from the act's start, or the
Gauge is lost; the holding room `0x1e` must keep its door from `0x08`. The room `0x5b` (east
jungle) shows the owner's original example: west to north and back needs **cut**, so a shuffle
that puts the start west of it and the only way on north of it needs a cutting weapon earlier.

## 6. What it does not know yet

- Revealer bridges, story gates inside a room, one-way ledges and quicksand read **not on foot**.
- Whether every weapon cuts grass is assumed (the report marks weapons "cuts grass?").
- The Levitate stones are found by their entity names, not yet proven in the game.
- Six rows are picks ([evermizer-checks.md](evermizer-checks.md) §2).
- Only v051 with settings `n` has been measured; other versions or settings may list bosses
  differently.
