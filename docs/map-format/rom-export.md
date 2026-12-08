# Export ROM

The map editor's **Export button** (the room's header, custom maps and converted
rooms) builds a playable ROM. It starts from the vanilla ROM, moves the custom map
into Brian's Test Ground's slot (`0x15`), and makes the game start there. The
button is the one every ROM-building tab shares (`src/core/webview/ui/export-button.*`,
host side `src/core/roms/export.ts`):

- **▶ Play in emulator** (the default) loads the ROM into the embedded emulator
  panel (`openEmulatorPanel`), the same snes9x core the export was boot-tested on.
- **Export IPS patch** writes `<map>.ips` (the ROM against the user's ROM) and
- **Export ROM** writes `<map>.sfc`, both into `exports/` in the extension's own folder (its global
  storage, beside the ROM library; no dialog), and open that folder with the file selected.

Code: `src/games/evermore/maps/encode.ts` (a port of `everscript/tools/encode_room.py`),
`src/games/evermore/maps/custom-room.ts`, `src/games/evermore/rooms/rendering/rom-export.ts`,
`src/games/evermore/rooms/webview/map-editor-rom-export.js`. Tests:
`tests/memory/rom-export.test.js`.

## What gets written

| # | Where | What | Source of the convention |
|---|---|---|---|
| 1 | `0x300000..0x3FFFFF` | ROM grows from 3 MB to 4 MB, filled with zeroes. The header already says 4 MB (`$FFD7 = 0x0C`). | everscript `linker.py`: extension = `0x300000..0x3fffff` |
| 2 | `0x3D8000` = `$BD:8000` | The room blob, up to 32 KB | `encode_room.write_room_into_rom(at_offset=…)` |
| 3 | `$9FFDE7 + 0x15*4` | Room 0x15's map pointer, set to `$BD8000` | the map pointer table |
| 4 | `0x3C8000` = `$BC:8000` | `14 E9 01 E8 A3 36 00`: `MEMORY.GAIN_WEAPON = GAIN_WEAPON.SPEAR_4; fade_in(); end` | core `fade_in()` = `call_id(0x36)`; `$2441` is `GAIN_WEAPON`, `0x18` the Laser Lance |
| 5 | `$92801B + 0x15*5` | Room 0x15's enter-script pointer (packed), set to `$BC8000` | `linker.py` `MapData.trigger_enter` |
| 6 | `$92E0CA` | `22 x y 15 00 00`: `load_map(0x15, x, y); end` | `ADDRESS.INTRO_FIRST_CODE_EXECUTED`, the practice ROM's `intro_skip()` |
| 7 | `$FFDC..$FFDF` | Header checksum recomputed | |

`x` and `y` are in 8px units, the unit opcode `0x22` takes. The export uses
the centre of the Boy's start marker: `2·tile + 1`.

**Why Brian's enter script needs replacing.** Its vanilla pointer is 0, which
resolves to `$928000`. That address is the head of the script pointer table,
not a script. Without a fade-in, the room stays black.

**Why upper bank halves.** All 127 vanilla blobs sit at `$8000..$FFFF` of a
`$9C..$AD` bank. `0x800000 | offset` is a ROM address only there, so
`writeRoomAt` refuses the lower half. Like upstream, it also refuses a blob
that crosses a bank boundary.

**Why `$BC`/`$BD`.** They were chosen as clear of the everscript repo's
extension use, but they are not fully clear. Its linker fills text and scripts
from the start of the `#memory` range (`$F0` lower and upper halves first). Its
`.evs` patches declare ranges from `0x3c0000` (`connect_acts`), `0x3e0000` and
`0x3f0000`. Its asm patches use `$F0:0000` (`room_timer`), `$FD:0000`
(`auto_save` hotkeys), `$FE:0000` (debug menu), `$FE:5000` (hooks) and
`$FE:8000+` (`scale_enemies`, whose tables run to about `$FF:9000`). Full bank
plan: [docs/table-hack.md](../table-hack.md) §1.

## How the map becomes a blob

`buildCustomRoomBlob` takes every cell's three words (Layer 1, Layer 2,
collision) from the editor:

- **Dictionary:** one entry per distinct word triple, numbered by first
  appearance, row by row. That is the one order the Markov encoder always
  accepts (see `map_encoding.md`).
- **Block 1:** the donor's tile list, then the donor's animated tiles as
  ordinary tiles, then the draft's adopted graphics. This is the slot
  numbering the editor drew with (`tiles.count` includes animated tiles),
  minus the graphics that animate.
- **Section 2 (`maps/custom-animation.ts`):** every placed graphic that
  vanilla animates gets a channel. Its slot moves past Block 1, where the
  engine appends each channel's frame 0, and every word naming it is
  renumbered to the new slot. The mirror, palette and priority bits are kept.
  - The channel plays the vanilla cycle from the frame placed, with vanilla's
    delays and an initial countdown of 0.
  - Vanilla runs some cycles at several phases. A custom map doesn't: one
    channel per placed graphic.
  - At most 255 channels, Section 2's one-byte count (vanilla runs at most
    42; more is untested in game). More than that stay still, and the export
    says so.
  - The export check compares the renumbered words and each channel's frames.
- **Families:** the draft's own, or the donor's when the draft has none.
- **Header:** the donor's display registers, the map's size, and trigger
  origin 0.
- **Triggers:** the editor's B-triggers and step-on triggers, as drawn. See
  below for the collision bit each one needs.

## At least one screen: 16×14

A room must be at least one screen, **16×14 tiles** (256×224 pixels). Every
vanilla room is bigger: the smallest is 17×15 (`0x50`). The format itself
would encode down to 2×2, so this limit comes from the engine, not the format.

**What goes wrong below it.** A smaller room loads. Its grid and dictionary in
WRAM and its graphics in VRAM are all correct. But the first full-screen
tilemap upload reads outside the grid whenever the Boy starts away from the
top-left corner. BG2 keeps one stale tile everywhere, and BG1 gets bytes from
the dictionary, so the screen comes out scrambled. The export's read-back
check decodes the blob, not the screen, so it cannot see this.

**How it was measured.** Exports were booted headlessly in the bundled snes9x
core, and the VRAM tilemaps were compared with the draft. Every size from
4×4 to 15×14, and 16×13, broke at some start position. Every size from 16×14
up drew correctly at every start tried.

**What enforces it:**

- **The editor.** A custom map never gets smaller than 16×14. The resize grip
  stops there, and its label says one screen is the smallest
  (`map-editor-newroom.js`).
- **The host.** It drafts every room at 16×14 or larger (`blank-room.ts`
  `MIN_WIDTH`/`MIN_HEIGHT`). A map saved smaller by an older version opens
  grown to 16×14: its cells are kept, and the new cells right and below are
  empty.
- **The encoder.** `buildCustomRoomBlob` refuses a smaller grid, so Export ROM
  and Play in emulator fail with a message instead of writing a scrambled ROM.
- **Widgets are exempt.** A widget's canvas is never encoded as a room, so it
  still goes down to 1×1 (`minTiles: 1`).

## The cuttable layer

The editor's **Cuttable** toggle, next to Collision, draws on a second layer
over the map. A cuttable cell shows its own tile until the player cuts it,
and then the map's tile beneath (`src/games/evermore/rooms/webview/map-editor-cutlayer.js`).
The export turns that layer into the room's grass table, following the rules
in `cuttable_grass_mechanics.md`:

- Each distinct pair of cuttable tile and tile beneath becomes one **source**,
  and the sources take dictionary entries `0…N−1`. The same grass over two
  different floors is two sources, because a source can only be cut to one
  tile.
- Section 4 is `[N]` followed by one vanilla-shaped 7-byte record per source,
  `01 <source> <beneath> 00 00`. That same `N` is the `$0FC4` counter the
  Markov encoder starts from.
- The grid holds the source id at each cuttable cell. The tile beneath goes
  in the dictionary even when it isn't placed anywhere else.
- Cutting swaps the metatile id only, so the collision after cutting is the
  tile beneath's own.

The read-back check also confirms that there are no invariant warnings, and
that each cuttable cell cuts to exactly the words of the tile beneath it.

**Seen working in the game** (v0.69.1). A headless boot of an export with
grass directly north of the Boy's start went like this: face north, one B
press. The grass cell's metatile id in WRAM changed from the source (`1c0`)
to exactly the tile beneath (`1d0`). That needed a weapon that cuts. With
only the Bone Crusher the Boy starts with after the intro skip, the same
presses cut nothing, including vanilla grass in five rooms. So the enter
script now gives him the Laser Lance
(`MEMORY.GAIN_WEAPON = GAIN_WEAPON.SPEAR_4;`, `14 E9 01 E8`) before fading
in.

## Verification

Before a ROM is handed back, the export decodes it again. The result must
show room 0x15 at the draft's size with every cell's words matching. The
enter script must decode as `CALL 0x36; END`, and the intro as
`CHANGE MAP 0x15` at the marker. The tests also confirm, for all 127 rooms,
that the ported encoder reproduces upstream's `--verify` (byte-exact
container) and `--verify-rebuild` (re-encoded blocks decode back).

Also checked by hand for v0.65.0:

- Upstream `tools/dump_room.py --rom <export>` decodes room 0x15 correctly.
- The bundled snes9x core boots the export straight into the custom map,
  with the Boy on his marker.

## Triggers need their collision bit

A trigger rectangle alone never fires. The engine gates each trigger kind on
a bit in the collision word:

- **B-triggers: bit 15 (`0x8000`).** On a B press, the engine reads the tile
  the Boy faces. Without bit 15 he swings his weapon, and the B-trigger table
  is never read (`$8FCE43`, `gourds-and-map-objects.md` §6).
- **Step-on triggers: bit 14 (`0x4000`).** The step-on table is only searched
  while the Boy stands on a bit-14 tile (`$8FB07B`,
  `map_collision_mechanics.md` §7.2).

So the export sets the bit on every cell a trigger covers, in the map as it
loads (`withTriggerGates`). An object's later states keep their own words. An
opened gourd, whose open frame has no bit 15, stops answering B, like
vanilla's (`$9019` → `$1019`).

**Seen working in the game** (v0.142.1). A headless boot of a gourd copied
from room 0x34 behaved like this. With collision `0x1F`/`0x19` as drawn,
facing it and pressing B did nothing. With the export's bit 15 (`$901F`/
`$9019`), the same press ran script `0x73E` (1854): the gourd opened
(`$7E107E = 1`), and the prize and flag were written.

**A trigger with no script** gets mapscript id `477` (`0x1DD`), which is a
bare `END` at `$92A42F` (`map-editor-rom-export.js`). It fires but does
nothing visible. It also starts and ends inside one frame, so the emulator's
script trace, which compares slots once per frame, never shows it.

## A converted map (a room with its own graphics)

A converted Secret of Mana room (`docs/mana/evermore-rooms.md`) borrows nothing from a vanilla
room: it brings its own graphics and colours. `rooms/rendering/rom-export-own.ts` builds its ROM
with the same entry patches (`patchEntry`, `verifyEntry` in `rom-export.ts`), and places its
parts where the game can reach them: graphics in bank `$F0` with the highest vanilla graphic ids
repointed at them (the pointer offset `3·id` is 16-bit, and the table cannot grow), colours over
the highest vanilla families (`32·id + $C322`, 16-bit, bank `$9C`). Its check decodes the result
and draws it with the editor's renderer: every cell, every pixel, the palette cycles and the
channel count must equal the editor's room. `tests/mana/mana-play.test.js` boots it and compares
the game's screen with the editor's picture.

## Not exported (yet)

- Script bodies: a trigger can only name an existing vanilla mapscript id.
- Entrances other than the start marker.
- Drafts over a vanilla room. That room's slot is its own, and writing one
  into Brian's slot raises different questions.
