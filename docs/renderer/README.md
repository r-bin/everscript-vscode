# Rooms in 3D: a renderer for the recomp

Can the recomp draw Evermore's 2D rooms in 3D? **Yes, for rooms like the huts, and most of the work is already in the
ROM.** A prototype turns Strong Heart's hut (`0x34`) into a model that can be seen from any side and follows object
states. What does not come for free is shape: each kind of room needs a small profile, and outdoor maps are much harder.

Status, open questions and next steps: [progress.md](progress.md). Code: `tools/renderer/`.

```
node tools/renderer/render.mts                  # out/renderer/34-*.png
node tools/renderer/render.mts --open 0,1,2     # the same room with both gourds and the pot opened
```

The pictures contain the game's art, so they stay in `out/` and never enter the repo.

## 1. Why this is possible

The room is drawn in two layers, and the artists used them the way we need:

| Layer | In `0x34` | In 3D |
|---|---|---|
| BG2 (terrain) | the **empty** hut: floor and wall, complete behind the furniture | the shell |
| BG1 (canopy), priority set | furniture, rug, the black surround | decoration |
| BG1, priority clear, under BG2 | the window's glow, added by colour math | stays on the wall as light |

So nothing has to be cut out or painted in: the floor under the table exists. Room `0x51` proves the shell is a
template: across its nine huts, BG2 differs in the window cells only (measured cell by cell, rows 3-6).

## 2. The projection

The game draws a point at east `x`, height `y`, south `z` at picture pixel **`(x, z - y)`**: the ground is not
shortened, and height goes straight up the picture at full size. Two things follow:

- **No UV maps.** A surface only needs a shape; its texture coordinate is that formula.
- **A free check.** Drawing the model through the same formula must give the game's picture back. For `0x34`, 96 % of
  the shell's pixels are identical; the rest are the outer wall ends, replaced on purpose (§4).

The formula is a choice, not a fact of the engine. The hut's floor is 222 px wide and about 180 px deep; if the artists
meant a true circle, they drew it shortened to 80 %. We keep the drawn footprint, because characters walk on it.

## 3. Taking a room apart (`scene.mts`)

Canopy cells that touch and share a palette form one part. Its kind follows from data the map editor decodes:

| Test, in order | Kind |
|---|---|
| touches the map's border | `mask`: the black surround, not drawn |
| BG1 priority clear and BG2 priority set on every cell | `light` |
| any cell blocks walking (`passability`) | `standing` |
| otherwise | `flat`: painted on the floor (a rug) |

All nine parts of `0x34` come out right with no hint about the room. Known limits: two touching things of one palette
merge into one, and furniture drawn in BG2 is not found.

## 4. Building the shell (`mesh.mts`)

Per pixel column of BG2: the first and last wall colour give the wall's top and foot, the last floor colour gives the
front edge. The median height is 76 px, **4.8 tiles**, which matches the estimate of five by eye.

- **Floor:** everything between foot and front edge, at height 0.
- **Wall:** the outline extruded to that height, all the way round. The game never shows the front half, so it repeats a
  clean stretch of the back wall. The outermost columns do too: there the surround cuts the drawn wall short.
- **Near walls open up:** walls are visible from inside only, so any camera angle looks into the room.
- **Ceiling:** the game has none. The outside view (`0x33`) shows the thatched roof and could supply one.

## 5. Standing things

Gourds, pots, bowls and the stump table are round, so their outline gives the radius at every height. A picture cannot
say how far its circles are flattened or whether the top is a flat surface, so `profiles.mts` holds those numbers
**per tile graphic**, not per room. The four things of this hut already occur in at least 13 of the 127 rooms.

Crates, beds and counters need a box shape instead (not built). Things without an entry fall back to a round body.
Characters are cards that turn to the camera.

## 6. Changing tiles

The model is built from the tile grid, so a changed tile is a rebuilt model. `--open 0,1,2` applies the object states
as the engine does: the opened gourds and the pot get a different shape, nothing else is touched. A full rebuild takes
about 30 ms in unoptimised TypeScript (28,000 triangles). That is too slow for every frame, but fine for an event;
rebuilding only the parts whose cells changed is the obvious next step.

Palette cycles and tile animation change the texture only, not the shape.

## 7. In the recomp

Nothing in snesrecomp has to change (read in the checkout of 2026-12-05, not yet tried):

| Need | What exists |
|---|---|
| The live room | the whole room stays in WRAM at `$7F:0000`: the grid of metatile ids, then each metatile's BG1 word, BG2 word and collision word. Compare the grid each frame, rebuild on a change |
| Pixels | VRAM and CGRAM, already decoded by the PPU |
| Drawing triangles | `runner/src/host_mesh.h`: textured, depth-tested, on the CPU, made for this (a Star Fox port uses it) |
| Showing the result | the host's optional `draw_frame` hook hands the game an empty frame to fill |
| HUD, dialogue | the overlay capture the HUD mod uses (`docs/mods/hud.md` there) |
| Characters | entity positions in WRAM; their pixels through the same capture, or decoded from the ROM |

It would be a presentation mod: it only reads game memory, so replays stay identical. Rooms without a profile, Mode 7
and menus fall back to the normal picture.

## 8. How hard are the other rooms?

| Kind | Rooms | Why |
|---|---|---|
| **Same as here** | `0x51` nine huts | same shell and furniture; needs splitting into nine |
| **Easiest new kind** | `0x0C` Nobilia inn | rectangular rooms, flat back wall, windows built the same way, boxes and barrels |
| Medium | `0x58` pyramid boss room, `0x63` trailers | side walls are drawn at an angle, stepped back wall, walls and floor share a layer |
| Hard | `0x33` hut outside, villages | whole buildings with roofs in one picture |
| Hardest | jungles, cliffs, bridges | ground height is not stored: 105 of 127 rooms use one collision plane, and a plane says what connects, not how high it is |

**Collision is a footprint, not a height map.** It says where things stand; heights come from the art or a profile.

## 9. How others do it

- **3dSen** (NES) supports [over 100 games](https://80.lv/articles/play-your-favorite-nes-games-in-3d-with-this-emulator)
  and calls its support [hand-tuned](https://geod.itch.io/3dsenpc). We found no description of how it maps tiles to shapes.
- **A Link Between Worlds** keeps a top-down look in real 3D. A
  [developer article](https://gamedeveloper.com/programming/adding-some-perspective-to-your-unity-2d-game-) builds such a
  view with a camera matrix that keeps "up" pointing up the screen: the same idea as §2, in the other direction.
- **The Zelda recomp video** that prompted this: we found no code or write-up, and have not read its description, so
  nothing here relies on it. Its thumbnail shows an outdoor town with real shadows, the hard class in §8.

The lesson we take: automatic splitting plus a small hand-made profile per kind, not a filter that works everywhere.
