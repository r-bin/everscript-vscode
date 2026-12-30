# Secret of Evermore Map Collision Mechanics

How the engine decides whether an entity can enter a metatile, decoded from the
ROM routine that does it.

> **Status.** §2–§5 are a line-by-line reading of `$909DE8` and `$8FA914`,
> cross-checked against a Mesen2 CPU trace and against all 390 584 collision
> words in the 127 vanilla rooms. Anything not established that way is marked
> **UNVERIFIED**. See `AGENTS.md` §1.
>
> **This document replaces an earlier version that was wrong** about the upper
> bits. If you remember "bits 15..12 = elevation plane", "bit 4 = active flag",
> or per-room drift/pipe/slide word lists, discard them — [§8](#8-what-the-previous-version-got-wrong)
> explains why.

---

## 1. Storage

Payload Block 3 decompresses into three planar slices of `W × H` words:

- **Slice 0** — Layer 1 (canopy) tilemap words
- **Slice 1** — Layer 2 (terrain) tilemap words
- **Slice 2** — **collision words**

In WRAM the three are interleaved into 8-byte metatile records, so a metatile
ID doubles as its own byte offset: `$7F0000 + id` is the Layer 1 word, `+2`
Layer 2, and **`+4` the collision word**. Every read in §3 is a `LDA $7F0004,X`
with `X` = the metatile ID.

The same structure is used by all 127 rooms.

---

## 2. Anatomy of the 16-bit collision word

```
 15  14  13  12  11  10   9   8   7   6   5   4   3   2   1   0
┌───┬───┬───┬───┬───────────────┬───┬───┬───────┬───────────────┐
│ I │ T │AW │ P │  Entity Gate  │ 0 │PT │ Plane │ Geometry/Drift│
└───┴───┴───┴───┴───────────────┴───┴───┴───────┴───────────────┘
```

| Field | Bits | Meaning |
|---|---|---|
| **geometry** | 3..0 | Sub-tile passability and slope (if bit 13 = 0), see §5 |
| **drift** | 3..0 | Drift / conveyor vector (if bit 13 = 1), see §6 |
| **plane** | 5..4 | **Elevation plane, 0..3** |
| **PT** | 6 | Plane-transparent — walkable from any *other* plane |
| — | 7 | Never set in any vanilla tile (always 0) |
| **entity gate** | 11..8 | Active when bit 8 is set, see §4 |
| **P (Priority)** | 12 | Sprite priority / depth flag (`$8FC773` / `$8FC780`). 1 = character drawn in front of canopy (OAM pri 3); 0 = drawn behind canopy (OAM pri 2) |
| **AW** | 13 | Always-walkable override — geometry forced to 0, and bits 3..0 become a **drift direction** instead (§6) |
| **S (Step-on)** | 14 | **Step-on trigger cell**: the step-on table is searched only while the player stands on a bit-14 tile (`$8FB07B`); elsewhere the current trigger `$2429` resets. See §7.2 |
| **I (Interact)** | 15 | **Interactive Target Gate** (`$8FCE43`). 1 = B-button checks B-trigger bounding boxes (`$8FAC84`); 0 = B-button swings weapon (`$8FCE9C`). Default is 0. See §7.1. |

---

## 3. The evaluator, `$909DE8`

Input: the collision word in `$50`, the entity's current plane in `$44`
(as bits 5..4, i.e. `$00`/`$10`/`$20`/`$30`). Output: a 4-bit geometry code,
`$00` fully open through `$0F` fully solid.

```asm
909DE8  LDA $50
909DEA  BIT #$0100        ; entity gate active?
909DED  BEQ $909E22
        ...               ; §4
909E22  BIT #$0040        ; plane-transparent?
909E25  BNE $909E44
909E27  SEC
909E28  SBC $44           ; compare the tile's plane against the entity's
909E2A  AND #$0030
909E2D  BNE $909E53       ; plane mismatch
909E2F  LDA $50
909E31  BIT #$2000        ; always-walkable?
909E34  BNE $909E3A
909E36  AND #$000F        ; normal: the tile's own geometry
909E39  RTL
909E3A  AND #$000F
909E3D  ASL
909E3E  TAX
909E3F  LDA $909E73,X     ; table is 32 bytes of 00 -> always returns 0
909E43  RTL
909E44  EOR $44           ; plane-transparent path
909E46  AND #$0030
909E49  BNE $909E51
909E4B  LDA $50
909E4D  AND #$000F        ; same plane -> normal geometry
909E50  RTL
909E51  TDC               ; other plane -> A = 0, fully open
909E52  RTL
909E53  BIT #$0020        ; plane mismatch
909E56  BEQ $909E68
909E58  BIT #$0010
909E5B  BEQ $909E64
909E5D  LDA $44
909E5F  BIT #$0040
909E62  BNE $909E2F
909E64  LDA #$000F        ; solid
909E67  RTL
909E68  LDA $50
909E6A  BIT #$2000
909E6D  BNE $909E3A
909E6F  LDA #$000F        ; solid
909E72  RTL
```

Three rules fall out:

1. **Plane must match.** Bits 5..4 of the tile must equal the entity's plane,
   or the tile is solid. This is what lets a bridge and the tunnel beneath it
   occupy the same coordinates.
2. **Bit 13 forces the tile open.** `$909E73` is 32 bytes of `00` in the ROM
   (`$909E73..$909E92`; code resumes at `$909E93`), so the lookup returns 0 for
   every low nibble. Sewer pipes, volcano slides and desert quicksand are
   geometry `0xF` tiles made walkable this way — no room-specific knowledge is
   needed to find them.
3. **Bit 6 makes a tile transparent to other planes.** Same plane → the tile's
   own geometry; different plane → fully open, you walk straight through.

### 3.1 Who sets the entity's plane

`$8FA914` is the only writer. It has three ends (re-read in full 2026-12-30; an earlier version of this page
stopped after the first):

```asm
8FA910  BIT #$2040        ; bit 13 or bit 6 set?
8FA913  BNE $8FA91B
8FA915  AND #$0030        ; ordinary tile: its plane, nothing else
8FA918  STA $44
8FA91A  RTL
8FA91B  BIT #$0040        ; plane-transparent?
8FA91E  BNE $8FA929
8FA920  AND #$0030        ; always walkable: its plane, and bit 6 = "may step down"
8FA923  ORA #$0040
8FA926  STA $44
8FA928  RTL
8FA929  LDA #$0040        ; plane-transparent: the plane stays, bit 6 goes
8FA92C  TRB $44
8FA92E  RTL
```

`$44` is then stored into the entity record at `+$18` (`$8FC2E8`). So:

| Tile | The entity's plane afterwards |
|---|---|
| ordinary | the tile's |
| bit 6, plane-transparent | the one it had; the step-down bit is cleared |
| bit 13 without bit 6, always walkable | the tile's, with bit 6 of `+$18` set |

**The step-down bit is how one leaves a rope or a ladder.** On a plane mismatch the evaluator (§3) looks at how many
planes the tile lies above the entity, going round: `(tile - entity) & 3`.

| Difference | Open when |
|---|---|
| 1 | the tile has bit 13 (`$909E68`) |
| 2 | never |
| 3, i.e. the next lower plane | the entity's bit 6 is set: it stands on an always-walkable tile (`$909E5D`); then the tile's own form decides |

That explains the measurement in §6.1: from `$2020` (plane 2, bit 13) onto `$0010` (plane 1) works, from `$0060` it does not,
and a plane-0 `$2000` seen from plane 2 has difference 2 and stays shut.

`tools/collision.py::plane_transition_tiles` marks where two ordinary walkable tiles of different planes meet. It knows nothing
of the step-down bit.

**Which plane is on top: the smaller number.** `$8FC773` draws a character in front of a tile whose plane is greater than its own
and behind the front half of one whose plane is smaller (`docs/entities/sprite_priority.md`). A plane is an order, no height: most rooms use
plane 1 at every height.

---

## 4. Entity gates (bits 11..8)

When bit 8 is set, `$909DEF..$909E1F` folds the nibble with `EOR #$0300`,
`EOR #$0600`, `EOR #$0200` and compares the current entity pointer `$4C`
against two hardcoded slots — `$4E89` (the boy) and `$4F37` (the dog):

| Nibble | Effect |
|---|---|
| `3` | Solid for everything **except** the boy and the dog |
| `5` | Solid for **the dog** |
| `7` | Solid for **the boy and the dog** (enemies and NPCs pass) |
| `1`, `9` | No gate; falls through to the plane logic |

Across all vanilla rooms the nibble only ever takes the values 1, 3, 5, 7, 9.

Nibble `4` (bit 8 clear, so no movement gate) is read by the sprite depth code
`$8FC780`: with bit 12 clear it splits a character in two by each chunk's own
priority bits — the wading effect no vanilla room uses.
See `docs/entities/sprite_priority.md`.

---

## 5. Sub-tile geometry (bits 3..0)

Unchanged and still correct. `0x0` is fully open, `0xF` fully solid; the rest
are 45° slopes and half-tile barriers:

| Code | Solid where |
|---|---|
| `0x02`, `0x06` | `py >= px` (SW) |
| `0x01`, `0x05` | `px + py >= 15` (SE) |
| `0x0A`, `0x0E` | `px + py <= 15` (NW) |
| `0x09`, `0x0D` | `py <= px` (NE) |
| `0x03`, `0x04` | `py >= 8` (top barrier) |
| `0x0C`, `0x0B` | `py < 8` (bottom barrier) |
| `0x08` | `px >= 8` (west barrier) |
| `0x07` | `px < 8` (east barrier) |

---

## 6. Drift and sliding — the low nibble is the direction

When bit 13 is set the low nibble is **not** geometry. `$8FAD9F` uses it as an
index into a direction jump table:

```asm
8FAD9F  LDA $003C,Y       ; the tile's collision word
8FADA2  BIT #$2000
8FADA5  BNE $8FADAA
8FADA7  JMP $8FAE46       ; no drift
8FADAA  AND #$000F        ; <-- the low nibble IS the direction
8FADAD  ASL
8FADAE  TAX
8FADAF  JMP ($AF28,X)     ; table at $8FAF28
```

Each handler adds to the pending velocity (`$1A` = dx, `$1C` = dy):

| Low nibble | Handler | Δ(dx, dy) | Direction |
|---|---|---|---|
| `0`, `3`..`7` | `$8FAE46` | — | no drift, just forced walkable |
| `1` | `$8FADB2` | vertical shear | moving east pushes north, west pushes south |
| `2` | `$8FADD1` | vertical shear | moving east pushes south, west pushes north |
| `8` | `$8FAE16` | `(0, -2)` | north |
| `9` | `$8FAE1C` | `(+1, -1)` | north-east |
| `A` | `$8FAE22` | `(+2, 0)` | east |
| `B` | `$8FAE28` | `(+1, +1)` | south-east |
| `C` | `$8FAE40` | `(-1, -1)` | north-west |
| `D` | `$8FAE3A` | `(-2, 0)` | west |
| `E` | `$8FAE34` | `(-1, +1)` | south-west |
| `F` | `$8FAE2E` | `(0, +2)` | south |

The two shear handlers gate on `(entity_x ^ entity_y) & 4` and on the sign of
the entity's own `dx`, so their push is motion-dependent rather than a fixed
map direction.

This is also *why* `$909E73` is a table of zeros: with the low nibble spent on
direction there is no geometry left to evaluate, so bit-13 tiles must be forced
open.

### 6.1 Evidence

- Trace `drift.txt`: the dispatch at `$8FADAF` was taken 49 times with
  `X = $10`, `$12`, `$14` — low nibbles 8, 9, A — entering `$8FAE16`,
  `$8FAE1C`, `$8FAE22`. North, then north-east, then east: the corner the
  player was carried around.
- ROM-wide: of the 2 132 bit-13 tiles carrying a direction, **93% point at a
  walkable neighbour**. The remainder are run ends, where the drift delivers
  the entity into a room or against a wall.
- Room `0x79`'s two conveyor belts decode to opposite directions (east on one,
  west on the other), matching the animated belt graphics.

**UNVERIFIED:** how momentum is maintained between tiles, and the exact speed
ramp (`$8FAD51`'s `$0064,Y` cap).

**Measured** (v0.406.0, the converted Potos Falls in the bundled snes9x core, `tests/mana/mana-play.test.js`):

- A shear tile (nibble 1, moving east) lifts the Boy about one pixel per pixel walked.
- A walker changes plane by stepping from an always-walkable (bit 13) tile onto an ordinary tile of
  another plane: from `$2020` onto a plane-1 `$0010` worked; from a plane-transparent `$0060` it
  did not, and an always-walkable plane-0 `$2000` could not be entered from plane 2. The step-down bit
  of the entity's plane word explains all three (§3.1).
- A drift tile (`$200F`, south) carries a standing Boy along a run of such tiles; he stops where the
  run turns and his box meets the bank: there is no corner sliding.

---

## 7.1 The Interact Gate: Bit 15 (`0x8000`) and the B-Button Dispatcher

Every metatile in Block 3 Slice 2 carries a 16-bit collision word. While bits 0..13 govern physical movement passability, **Bit 15 (`0x8000`, "I") is the engine-wide gate for controller interaction**.

### The Dispatch Routine (`$8FCE39..$8FCE49`)
When the player presses the **B** button, before any B-trigger bounding boxes are checked, the engine inspects the collision word of the tile directly in front of the boy:
```asm
8FCE3A  LDA $7F0000,X       ; X = coordinate offset in WRAM metatile grid
8FCE3E  TAX                 ; Metatile ID
8FCE3F  LDA $7F0004,X       ; Read Block 3 Slice 2: The Collision Word
8FCE43  BIT #$8000          ; TEST BIT 15: Interactive Object Flag
8FCE46  BEQ $8FCE9C         ; IF 0 -> NOT INTERACTIVE! Branch to weapon attack!
8FCE49  JSL $8FAC84         ; IF 1 -> INTERACTIVE! Check B-trigger rectangles!
```

### Key Properties & Invariants
1. **Default is 0 (Off):**
   Over 99% of all map tiles (floors, walls, trees, water, cliffs) have Bit 15 = 0. This ensures pressing B anywhere in ordinary space immediately swings or charges the weapon without wasting CPU cycles scanning trigger tables.
2. **Opt-in for Interactions (1):**
   Bit 15 is set on all tiles designed to intercept B:
   - **Containers:** Closed gourds, chests, urns, pots, pods (`$9019`, `$901F`).
   - **Sniff spots:** Active alchemy ingredient tiles (`$801F`, `$821F`).
   - **Machinery:** Levers, wall switches, pressure plates, airlock terminals.
   - **Dialogue props:** Signposts, shop counters, altars, save monuments.
3. **State Transitions Clear Bit 15:**
   When an object is looted or toggled, the engine applies an XOR delta stamp (`$90A4E8`). This stamp swaps the Closed metatile (Bit 15 = 1) for the Open metatile (Bit 15 = 0). Once Bit 15 is cleared, subsequent B-presses fail `BIT #$8000` and swing the weapon.
4. **Step-On Triggers Ignore Bit 15:**
   Step-on triggers (doorways, warp pads, stairs, floor cutscenes) are evaluated on entity movement into coordinate bounding boxes (`$8FAC..`). They operate on walkable floor tiles (e.g. `0x1010`) where Bit 15 is 0. Bit 15 has no effect on step-on triggers.
5. **Editor Tooling:**
   The Map Editor provides:
   - **Special tab -> Interact group:** Allows painting **Force 1** (sets Bit 15) or **Force 0** (clears Bit 15) overrides on any tile.
   - **Bottom bar -> Interact toggle:** Visual overlay (default off) displaying the state of each cell: `forced 1` (green F1), `forced 0` (red F0), natural `1` (amber 1), or default `0` (faint 0).
6. **A check before the bit-15 test (measured 2026-12-07, headless snes9x, US).**
   Before the tile test, `$8F:CE15 JSR $ABED` returns carry; clear skips to `$8F:CE89` and no B-box is
   searched. In the Metroplex hub `0x48`, pressing B next to or inside a terminal's box never reached
   `$8F:CE43`. What `$ABED` checks there is open. The door walk fires those boxes through the step-on
   search instead (`$1064` pointed at the record, `tools/door-randomizer/walk-emu.mts` `stepRunningTrigger`).

---

## 7.2 The Step-On Gate: Bit 14 (`0x4000`)

> Read off the ROM's code (v0.117.2 audit). An earlier line here called bit 14
> "target tracking" and cited `$90812A`. That address is the *animation* record's
> facing test (`BIT #$4000` on a different word, `src/games/evermore/maps/character-record.ts`),
> so it has nothing to do with collision.

Every frame, the player's tile is checked before the step-on table is walked:

```
8FB070  LDA $0010,Y      ; entity flags
8FB073  BIT #$0021       ; inactive / invincible: skip
8FB078  LDA $003C,Y      ; the collision word under the entity
8FB07B  BIT #$4000       ; bit 14
8FB07E  BNE $8FB088      ; set: walk the step-on table
8FB080  LDA #$FFFF
8FB083  STA $2429        ; clear: no current trigger
8FB088  JSL $8FACB1      ; $1064/$1062: the step-on records, origin-relative
```

`$8FACB1` tests each box (`y1 ≤ Y < y2`, `x1 ≤ X < x2`, cells plus the header
origin) and runs a script only when its id differs from `$2429`. Leaving the
bit-14 cells resets `$2429`, which is what lets a door fire again on the way
back.

**Measured over all 127 rooms:** 4878 of the 4895 bit-14 cells lie inside a
step-on box, and 1095 of the 1205 boxes contain at least one. A box with no
bit-14 cell under it never fires by walking onto it. **Anything that writes or
moves a step-on trigger must set bit 14 on the cells under it.** In the editor
it is a special like Interact: Special tab → Step-on (Force 1 / Force 0), the
Special menu's Step-on overlay, and an Info → Map check for boxes with no
bit-14 cell (`src/games/evermore/rooms/webview/map-editor-flag-overlays.js`).

---

## 7. ROM-wide consistency

Checked over all 127 rooms / 390 584 tiles:

- Bit 7 is never set, consistent with bits 6..4 being the whole plane field.
- **104 of 127 rooms use exactly one plane** (plane 1). The multi-plane rooms
  are precisely the ones with bridges, overpasses and tunnels: `0x06` uses all
  four; `0x69` uses 1/2/3; `0x3B` (volcano), `0x17`, `0x19`, `0x2F`, `0x3C`,
  `0x4F`, `0x59`, `0x65` use 1/2; `0x1B` (desert), `0x28`, `0x2D`, `0x31`,
  `0x3D` (sewers), `0x46`, `0x54`, `0x77` use 0/1.
- Every tile the old per-room "pipe" hardcode listed for room `0x3D` — all 676
  of them — is exactly the bit-13 set. Eight of the nine hand-listed
  drift/slide words are bit-13 tiles; the ninth, `0x5010`, is plain open floor
  and was a mistake in that list.

---

## 8. What the previous version got wrong

| Old claim | Reality |
|---|---|
| Bits 15..12 are the elevation plane, `(cw >> 12) >= 1` means "elevated" | The plane is bits 5..4. The old test put 84% of all tiles on "plane 1"; a single-floor room like `0x34` had 13% of its walkable neighbour pairs "changing elevation", which is impossible |
| Bit 4 is an "active/interactive terrain" flag | Bit 4 is the low bit of the plane field |
| `(cw >> 4) & 0x0F in (5, 6)` identifies stairs | That tests plane + bit 6, i.e. it selects *plane-transparent* tiles. This is why the old renderer drew "stair rungs" across corridor intersections |
| Drift/pipe/slide tiles need per-room word lists | Bit 13 identifies all of them, everywhere |
| `0x4010` is not a doorway opcode | Still true — warps come from step-on trigger records, not the collision word |

---

## 9. Tooling

`tools/collision.py` is a faithful port of §3–§5 with no room-specific
knowledge:

| Symbol | Purpose |
|---|---|
| `passability(cw, entity_plane, entity="boy")` | Port of `$909DE8` |
| `tile_plane(cw)` | Bits 5..4 |
| `is_always_walkable(cw)` / `is_plane_transparent(cw)` | Bits 13 / 6 |
| `drift_vector(cw)`, `DRIFT_VECTORS`, `DRIFT_SHEAR` | §6 |
| `holds_plane(cw)` | Port of the `BIT #$2040` test in `$8FA914` |
| `entity_gate(cw)`, `GATE_BLOCKS` | §4 |
| `GEOMETRY_MASKS`, `GEOMETRY_ROWS` | §5, as 16×16 pixel masks |
| `planes_used(grid)`, `plane_transition_tiles(grid)` | Room-level helpers |

`tools/render_map.py --layer composition` draws every plane's contour in its
own colour — the dominant plane solid, the others dashed — so a tunnel and the
bridge above it appear as two crossing outlines rather than one merged blob.
Plane-transparent tiles, elevation changes and entity gates each get their own
shading; drift tiles are shaded and carry an arrow for their direction, with a
double-headed glyph for the two motion-dependent shear handlers. The header
banner lists the counts.

**The Rooms tab draws the contours differently**, because it also draws the
room's foreground and has a second thing to say. Passing
`CollisionOverlayOptions.hidden` switches `drawContours` to: every plane
**solid in its own colour**, and **dotted only where the foreground hides
the boundary**. The dash stops meaning "secondary plane" and starts meaning
"you cannot see this", which is the thing a reader of the map actually wants
to know. Without `hidden` the drawing is upstream's, byte for byte, which is
what `checkOverlayParity` compares.

`hiddenTileMask(room, foreground)` builds that mask, and it takes **two**
tests per metatile, not one:

1. `renderRoomForeground` covers at least half the tile. Asked per pixel
   this flickers along a wall, because foreground art is full of small
   holes — and collision is per-tile anyway.
2. The tile's collision word has **bit 12 clear**, so `$8FC773` would draw a
   character standing there behind that art.

The second test is what separates a canopy from a floor. Rooms scatter
ordinary ground across both layers with the priority bit set purely so the
art layers nicely; 32% of room `0x06` renders into the foreground pass that
way and none of it hides anything. Bit 12 is the game's own statement about
which art a character passes behind, and adding it takes `0x06` from 32%
covered to 1% while leaving the jungle in `0x76` at 20%.

**The dash is cut along the contour, not across the screen.** Upstream's
pattern is `floor((x + y) / 3) % 2`, a stripe that is constant along the
45-degree diagonal — which is the direction half the geometry codes draw,
so a diagonal boundary came out fully solid beside a correctly dotted
horizontal one. Under `hidden`, `dashAlongContour` breadth-first walks the
1px edge and cuts the pattern from each pixel's distance along it, so a
dash is the same length whichever way the wall runs. Components are entered
in raster order, which keeps it deterministic — the map raster and the
canopy layer each draw the contour once and have to agree pixel for pixel.
