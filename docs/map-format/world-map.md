# The world map and the rooms

The flights (opcode `0x99`, [mode7-overworld-engine.md](../disassembly/engine-core/mode7-overworld-engine.md)) go over one picture of 1024 x 1024 dots, 128 x 128 tiles of
8 dots, that goes round at its edges. This page says where each room lies on it. The game never says so itself, except for eight places; the rest is read from
the drawing and from the doors.

**How sure:** *ROM*: the game's own numbers. *drawn*: a symbol on the map that can be nothing else. *placed*: no symbol, put where its neighbours want it, good to some 20 to 40 dots.

**Do the rooms fit?** 116 exits near the edge of a room lead to a room with another place on the map: 103 of them leave on the side where the map has the neighbour (the World tab's
door graph, `tools/door-graph/dump.mts`, 2026-12-27). The *placed* ones were put to fit, so this shows that map and rooms can agree, not that the authors measured. Positions are x, y from the north-west corner.

## The eight places the ROM names

| Place | Dots | Where from |
|---|---|---|
| Fire pit of the jungle, `0x36` from `0x5B` | 580, 380 | landing table `$80:E061`, landing id 0 (`$237D`), the middle of its box, where the drawing has the fire |
| Fire pit of the swamp, `0x36` from `0x66` | 612, 324 to 331 | id 1 |
| Fire pit of Crustacia, `0x04` | 803, 677 | id 2 |
| Fire pit of Nobilia, `0x3A` | 884, 284 | id 3; start of scene `0x16` |
| Fire pit of Ebon Keep, `0x39` | 396, 300 | id 4; start of scenes `0x14` and `0x17` |
| Volcano's top, `0x52` | 564, 332 | departure of the throw out of the volcano (scene 2); the crater is drawn at 559, 327 |
| Where they fall into the river | 668, 420 | its arrival, inside Prehistoria's eastern mountains |
| Where the Boy and the Dog come down, `0x38` | 548, 452 | arrival of the opening's fall (scene 4) |

The ship to Omnitopia (scene 1) leaves over Ebon Keep's fire pit too. On the way back (scene 5) nobody sets a place: it comes down at 128, 224, over the open sea west of Gothica, where one cannot land.
A scene's x, y operands are tiles, counted to the left upper corner of the view: dots = operand x 8 + 4 + 128 across, + 224 down.

## Prehistoria: the ring of cliffs in the middle

| Rooms | Dots | How sure |
|---|---|---|
| Fire Eyes' village `0x25`, huts `0x51` | 545, 377 | drawn: six little huts in a clearing |
| Jungle south `0x38` (start), raptors `0x5C` | 548, 452 and 415 | ROM and placed; a trail leads from there to the huts |
| Strong Heart's hut `0x33` `0x34`; the west `0x26` | 520, 440; 520, 372 | placed |
| Jungle east `0x5B` | 585, 397 | placed, round the southern fire pit |
| Quicksand Field `0x59`, its side room `0x5A` | 605, 400; 628, 402 | drawn: the bare ground north of the tar |
| Bugmuck outside `0x67` | 600, 440 | drawn: the black pool |
| Inside the bug `0x16` `0x17` `0x18` | 600, 425 | drawn: the bug |
| Jungle north `0x41`, mammoth graveyard `0x27` | 552, 352; 585, 350 | placed; the graveyard fits a pale clearing below the mountain |
| Volcano: path `0x69`, inside `0x3C` `0x3B` `0x3D` `0x3E` `0x3F`, top `0x52`, sky `0x50` | 585, 335; 559, 327 | placed; drawn: the only mountain with a crater |
| Swamp west `0x66`, swamp `0x65`, Blimp's hut `0x01` | 618, 350; 645, 370; 655, 340 | drawn: the lakes in the east; the hut placed |

## Antiqua: the southern land and the desert's arc

| Rooms | Dots | How sure |
|---|---|---|
| Arrival `0x53` `0x6A`, waterfall `0x6B` | 628, 500 | drawn: the river leaves Prehistoria through a gate in the cliffs |
| Halls of Collosia: outside `0x2B`, inside `0x29` `0x23` `0x24` `0x2C` `0x2D` `0x28` `0x2A` | 604, 620 | drawn: the grey temple |
| Horace's camp `0x2F` | 528, 677 | drawn: two tents |
| Desert between pyramid and halls `0x05` | 600, 665 | placed; the drawing has woods there |
| Pyramid `0x06` `0x55` `0x56` `0x57` `0x58`, cave below `0x64` | 560, 719 | drawn. The dark strip from the river's end (576, 636) west, south and round the pyramid is the river's dry bed (the owner, 2026-12-27), no road |
| Crustacia: `0x68`, the ship `0x30` | 751, 686 | drawn: the ship before the cliff at the river's mouth, a roof on either side of it (741, 692; 762, 691). In the room the homes are doorways in the cliff, none stands on the ground |
| West shore `0x07`, east shore `0x4F`, Blimp's cave `0x2E` | 715, 700; 780, 690; 785, 680 | placed |
| Desert of Doom `0x1B` | 800, 480 | drawn: everything sandy between Crustacia and Nobilia |
| Nobilia: market `0x0A`, north of it `0x1C` | 812, 278; 812, 256 | drawn: the stalls |
| Square `0x08` `0x09`, inn `0x0C` | 857, 285; 838, 290 | drawn: the paved corner |
| Fountain `0x4C`, palace `0x0B` `0x4D` | 851, 262; 851, 236 | drawn: the middle one of three temples |
| Colosseum `0x1D` `0x1E` | 800, 236 | drawn: the arena |

## Gothica: the western land

Ivor Tower is the **western** castle, Ebon Keep the **eastern** one: the board `0x19` has Ivor Tower's bridges in the west and Ebon Keep in the east, and Ebon Keep's fire pit lies east of its castle.

| Rooms | Dots | How sure |
|---|---|---|
| Ivor Tower: hall and floors `0x6E` `0x6F` `0x71` `0x72` `0x73` `0x75` `0x77` `0x78`, bridges `0x70` | 268, 298; 290, 300 | drawn: the western keep |
| Its town `0x4E` `0x62` `0x63`, `0x7B` `0x7C` `0x7D` | 250, 330 | drawn: the paved yard. The same three rooms are Ebon Keep's town too |
| South gate `0x76` | 252, 372 | placed, on the path that leaves the yard |
| The well `0x6C` | 308, 460 | drawn: a round basin with a brick rim, south-east of the castle as the room's name says |
| Ebon Keep: `0x5D` `0x5E` `0x5F` `0x60` `0x0D` `0x0E` `0x0F` `0x10` `0x11`, Tinker `0x14`, town `0x7B` `0x7C` `0x7D` | 372, 298; town 392, 335 | drawn: the eastern keep with its green yard |
| Chessboard `0x19`, below it `0x1A` | 320, 303 | drawn: a board on a rock, a river runs under it |
| Dark Forest `0x21` `0x22` `0x1F` `0x20` | 330, 345 to 420 | placed: woods on both banks south of the board, where `0x1A` leads |
| Sewer exit `0x13` | 355, 392 | placed, east of the forest |
| The tower the ship to Omnitopia is launched from, in `0x39` | about 414, 300 | placed: the room has it east of the fire pit, beyond a wooden bridge; the map shows no tower there. The ring high on its front is the mouth of the launching tube, no clock (the owner, 2026-12-27) |
| Gomi's tower `0x37`, swamp `0x40` | 255, 133; 255, 165 | drawn: three broken towers over a marsh. **Does not fit:** the swamp's southern exit is the sewer exit, 250 dots away on the far side of the castles |
| Sewers and dungeons `0x12` `0x74` `0x79`, outlet `0x7A` | below the castles | placed |

## Tiles and colours

- **One tile, two meanings:** `0x05` is the stone dog on Nobilia's square (856, 280) and Gomi's third tower (272, 128). `0x46` is the dry river bed by the pyramid and a road in the castles' yards.
- `0x47` fire pit: (392, 296), (608, 328), (576, 376), (800, 672), (880, 280). `0x7E` the great bug (592, 416). `0x20` the well (304, 456). `0x6E` `0x6F` `0x76` `0x77` the ship of Crustacia.
- **Cliffs** are twelve tiles. South `0xD9`, north `0xE1`, west `0xD3`, east `0xDB`; the corners are pairs: south-west `0xD8` + `0xD0`, south-east `0xD2` + `0xDA`, north-west `0xE0` + `0xE8`, north-east
  `0xEA` + `0xE2`. `0xD1` and `0xE9` are the edge of the land above.
- `0x06` below `0x5B`, at (624, 496): the waterfall of room `0x6B`, drawn pale in the gate of the cliffs. `0x80` the arena, `0x28` the keeps and the palace, `0x50` the palace's two pools (840 and 872, 244 in the middle).
- **Colours that take turns:** CGRAM 101 to 103, the yellows of the fires, and twice three blues of the water, 104 to 106 and 109 to 111 (seen in recorded flights, 2026-12-27). One dot of the map glitters by it.
  Whoever paints a whole wall or pool with one of these entries makes it blink.
- **Colours of an ordinary day:** 128 raw colours at file offset `0x5555F`, copied to CGRAM 0 to 127 (free flight, compared with the emulator's CGRAM on 2026-12-27).

## Steering's lean

`$14C6` is the lean of the picture, 0 to 30, level at 15 (`$80:CE35`). It changes only while Up is held: Up + Left lets it grow, Up + Right fall. The table at `$80:E293` has a row
of 32 column shifts for each step; row 30 moves the sky's left column by 30 and its right one by 1. So a left turn shows the horizon higher on the left: the machine leans into the curve.

## Where the map goes round

The matrix's centre jumps by 1024 at the map's edge; the scroll registers follow only 96 dots later (four recorded pictures of a flight north of the Colosseum, 2026-12-27). In between their difference is right in the ten
bits the PPU keeps of it and in no more: whoever works out where the camera stands has to cut it to these.

## Nobilia, as its rooms have it

- **Market `0x0A`:** the houses with orange roofs stand along the edges, most of them in the south and the east; the middle belongs to stalls with cloths, carts and wares, none in line with the next. The way to the square leaves in the east.
- **Palace `0x0B`:** two storeys behind columns, golden doors, a golden comb along the roof. Before it, on either side, a long pool with lilies and a fountain.
- **Square `0x08`:** the stone dog crouches on a throne with a canal round it. The room shows its front only.

## In the rooms, not on the map

- **Omnitopia** (`0x46` to `0x4A`, `0x42` to `0x45`, `0x00`, `0x54`, `0x7E`): up in space. **Podunk**: on Earth.
- **The Oglin cave** `0x4B` `0x6D`: begins behind the waterfall (628, 500) and ends in the well (308, 460), 320 dots further west with the sea between.
- **The caves** `0x35`: one room for four caves, at the Quicksand Field, at Bugmuck, on the volcano's path and at Crustacia's west shore.

## On the map, not in the rooms

The wooded island in the north (585, 130); the ring of mountains with a clearing in the south-west (230, 855); the high wood that fills Gothica's west (170, 250); the clearing in Antiqua's
great wood (668, 710); the mountains between Nobilia's desert and the sea.

## Scale

There is none. One dot of the map is 26 dots of the way from Fire Eyes' village to where the game starts, 12 of the way across Nobilia or from
Crustacia to the pyramid, and not quite 4 of the Desert of Doom: a sixth of what the jungle gets.
