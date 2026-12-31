# Fluids in Secret of Evermore & the Fluids Plugin

How *Secret of Evermore* draws liquids and hazard surfaces across its 127 rooms, and how the standalone **Fluids** plugin (`src/games/evermore/fluids/`) lets you inspect, compare, and live-override each fluid category without modifying the ROM.

## 1. How Evermore Encodes Fluids

Evermore does not have a dedicated "water" or "lava" engine layer. Every fluid surface is built from three standard SNES systems:

1. **Tile families & sub-palettes** — each room selects up to 7 tile families mapped to CGRAM sub-palettes 1–7 (BG palette slots `$10–$7F`). Because each fluid uses a distinctive, tightly constrained color ramp, a frame-level classifier can isolate fluid pixels reliably per room.
2. **Section 2 animated tiles** (`docs/map-format/map_animated_tiles.md`) — 95 of 127 vanilla rooms animate tiles by swapping graphics in a VRAM slot on a timer (e.g., water ripples, lava bubbles, waterfall foam, sewer ooze).
3. **CGRAM palette cycling** (`$7E:7321` `LAVA_PALETTE_ROTATION`, `palette_transfer_stream_block` at `$80:A100`) — shifts palette entries inside sub-palettes during V-Blank to create slow glowing/flowing motion.
4. **Wading (unused in vanilla)** (`docs/map-format/wading.md`) — collision nibble `0x0400` splits sprite priority per OAM chunk so legs render behind priority-1 water tiles.

## 2. Fluid Categories & Room Census

Measured directly from the US ROM via `maps.decodeRoom` and `maps.buildRoomCgramPalettes`:

| Category | Priority | Dominant Tile Families | Representative Rooms | Doc |
|---|---|---|---|---|
| **Water** | Highest (most occurrences) | `31`, `56`, `137`, `253`, `308`, `325` | `0x04`, `0x05`, `0x06`, `0x07`, `0x0b`, `0x1f`, `0x21`, `0x2f`, `0x4c`, `0x4f`, `0x53`, `0x5a`, `0x68`, `0x69`, `0x6b`, `0x6d` | [water.md](water.md) |
| **Lava** | High (iconic Volcano Core) | `198`, `200`, `208` | `0x3b`, `0x3c`, `0x3d`, `0x3f`, `0x52` | [lava.md](lava.md) |
| **Waterfalls & Rapids** | Medium | `316`, `311`, `312`, `253`, `308` | `0x6b`, `0x6a`, `0x4c`, `0x69`, `0x0b` | [waterfalls-and-rapids.md](waterfalls-and-rapids.md) |
| **Swamp / Mud / Quicksand / Sludge** | Medium | `10`, `216`, `8`, `277`, `359`, `84` | `0x65`, `0x66`, `0x40`, `0x59`, `0x5a`, `0x12`, `0x79` | [swamp-and-sludge.md](swamp-and-sludge.md) |

## 3. Standalone Fluids Plugin (`src/games/evermore/fluids/`)

The plugin is an independently removable feature domain (`AI_ARCHITECTURE_GUIDE.md` §3.1):

- **Pure model (`model/`)** — shared preset catalog (`catalog.ts`), allocation-free noise/Worley/dither math (`noise.ts`), Lava shaders (`lava-shaders.ts`), Water/Waterfall/Swamp shaders (`other-shaders.ts`), and the world-space frame processor (`processor.ts`). Zero Node, DOM, or VS Code imports.
- **Radar **Fluids** tab (`render-fluids-tab.ts`, `webview/fluids-tab.*`)** — dropdown selector for every fluid category (defaulting to **Lava: V20 Painterly HD-2D Volcanic Lake** and **Water: HD-2D Cerulean Lake**), live toggle switches (*Enable live emulator override*, *Animate fluids*, *Shoreline shadows & foam*), room switcher, and Vanilla / Active / Split-wipe live animated preview canvas. Works with a decoded ROM room or a clean procedural rock-and-fluid preview when no ROM is loaded.
- **Live emulator bridge (`webview/emulator-fluids.dom.ts`)** — hooks into the game-agnostic `gamePostProcessScreen` callback inside the emulator render loop (`src/core/emulator/webview/page/03b-render-loop.js`), reads `preState.mapId`, `preState.camX`, and `preState.camY`, protects the bottom HUD bars, and shades matching fluid pixels in world space so textures stay anchored to the map as the camera scrolls.
- **Settings persistence** — saved in VS Code `globalState` under `everscript.fluidsConfig`, validated by `readFluidConfig`, and pushed live to the emulator whenever changed.
- **Per-room gating** — `ROOM_FLUID_CATEGORIES` ensures the live emulator only classifies fluid categories that actually occur in the current room, avoiding false positives in towns, dungeons, or menus.
