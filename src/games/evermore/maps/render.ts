// Ownership: turn a decoded room into RGBA pixels — VRAM tilemap layers and
// SNES Mode 1 compositing. Pure: no filesystem, no VS Code API, no canvas.
//
// Ported from everscript/tools/render_map.py (RoomRenderer).
// See docs/map-format/map_rendering_pipeline.md.

import type { RoomData } from './room';
import { buildRoomCgramPalettes, Rgba } from './palette';
import { decompressTile16x16, decodeTilePixels } from './chr';
import { spriteDrawsInFront } from './collision';

/** An RGBA pixel buffer with its dimensions. */
export interface PixelBuffer {
    width: number;
    height: number;
    /** `width * height * 4` bytes, RGBA. */
    data: Uint8Array;
}

export interface RenderOptions {
    /** Backdrop colour for pixels no enabled layer covers. Defaults to opaque black. */
    backdrop?: Rgba;
    /** Keep only the pixels that are drawn **in front of sprites**, leaving the rest transparent. */
    foregroundOnly?: boolean;
    /** Skip tiles with tilemap priority bit 13 (`0x2000`) set. */
    hidePriority1?: boolean;
}

const DEFAULT_BACKDROP: Rgba = [0, 0, 0, 255];
const TRANSPARENT: Rgba = [0, 0, 0, 0];

/**
 * SNES tilemap word layout:
 *   bits 0..9   character index
 *   bits 10..12 palette
 *   bit 13      priority
 *   bit 14      horizontal flip
 *   bit 15      vertical flip
 */
const CHAR_MASK = 0x03ff;
const PRIORITY = 0x2000;
const HFLIP = 0x4000;
const VFLIP = 0x8000;

/**
 * Map a SNES character index to an index into the room's Block 1 tile palette.
 * Characters are laid out 0x20 per row, two per 16x16 metatile.
 */
function charIndexToPaletteSlot(charIdx: number): number {
    return Math.floor(charIdx / 0x20) * 8 + Math.floor((charIdx % 0x20) / 2);
}

/** Caches decompressed graphics and decoded/flipped pixel arrays for one room. */
class TileCache {
    private readonly tiles = new Map<number, Uint8Array>();
    private readonly pixels = new Map<number, Uint8Array>();

    constructor(private readonly rom: Uint8Array) {}

    /** 256 palette indices for a metatile, with flips applied. */
    get(tileId: number, hflip: boolean, vflip: boolean): Uint8Array {
        const key = (tileId << 2) | (hflip ? 1 : 0) | (vflip ? 2 : 0);
        let px = this.pixels.get(key);
        if (px) return px;

        let raw = this.tiles.get(tileId);
        if (!raw) {
            try {
                raw = decompressTile16x16(this.rom, tileId);
            } catch {
                raw = new Uint8Array(128); // unreadable graphic renders as transparent
            }
            this.tiles.set(tileId, raw);
        }
        px = decodeTilePixels(raw, hflip, vflip);
        this.pixels.set(key, px);
        return px;
    }
}

/** The tile IDs a room can draw: Block 1's palette plus Section 2's animated tiles. */
function paletteTileIds(room: RoomData): number[] {
    return room.tilePalette.concat(room.animatedTiles);
}

/** Render one VRAM tilemap layer to RGBA. Uncovered pixels stay fully transparent. */
export function renderVramLayer(rom: Uint8Array, room: RoomData, vramWords: number[][], opts?: { hidePriority1?: boolean }): PixelBuffer {
    const wTiles = room.header.widthTiles;
    const hTiles = room.header.heightTiles;
    const width = wTiles * 16;
    const height = hTiles * 16;
    const data = new Uint8Array(width * height * 4);
    const hideP1 = opts?.hidePriority1 === true;

    const palettes = (room.cgramPalettes as Rgba[][]) || buildRoomCgramPalettes(rom, room.tileFamilies);
    const tileIds = paletteTileIds(room);
    const cache = new TileCache(rom);

    for (let r = 0; r < hTiles; r++) {
        for (let c = 0; c < wTiles; c++) {
            const w = vramWords[r][c];
            if (hideP1 && (w & PRIORITY) !== 0) continue;
            const slot = charIndexToPaletteSlot(w & CHAR_MASK);
            const tileId = slot >= 0 && slot < tileIds.length ? tileIds[slot] : 0;
            const pixels = cache.get(tileId, (w & HFLIP) !== 0, (w & VFLIP) !== 0);
            const palette = palettes[(w >> 10) & 0x07];

            const baseY = r * 16;
            const baseX = c * 16;
            for (let py = 0; py < 16; py++) {
                let off = ((baseY + py) * width + baseX) * 4;
                const rowBase = py * 16;
                for (let px = 0; px < 16; px++, off += 4) {
                    const color = palette[pixels[rowBase + px]];
                    if (color[3] === 0) continue; // colour 0 is transparent
                    data[off] = color[0];
                    data[off + 1] = color[1];
                    data[off + 2] = color[2];
                    data[off + 3] = color[3];
                }
            }
        }
    }

    return { width, height, data };
}

/**
 * Composite BG1 (layer 2 / terrain) and BG2 (layer 1 / canopy) under SNES Mode 1
 * rules: main-screen enables from TM, per-tile priority bits, subscreen
 * selection from TS, and CGADSUB colour math (add / half-add / subtract).
 *
 * Priority order on the main screen: BG1 P1 > BG2 P1 > BG1 P0 > BG2 P0.
 */
export function compositeLayers(room: RoomData, l1: PixelBuffer, l2: PixelBuffer, opts: RenderOptions = {}): PixelBuffer {
    const { widthTiles: wTiles, heightTiles: hTiles, displayTm, subscreenTs, colorMath } = room.header;
    const width = l1.width;
    const height = l1.height;
    const out = new Uint8Array(width * height * 4);
    const backdrop = opts.foregroundOnly ? TRANSPARENT : (opts.backdrop || DEFAULT_BACKDROP);
    const foregroundOnly = opts.foregroundOnly === true;

    const bg1Main = (displayTm & 0x01) !== 0;
    const bg2Main = (displayTm & 0x02) !== 0;
    const bg1Sub = (subscreenTs & 0x01) !== 0;
    const bg2Sub = (subscreenTs & 0x02) !== 0;
    const subMath = (colorMath & 0x80) !== 0;
    const halfMath = (colorMath & 0x40) !== 0;
    const bg1Math = (colorMath & 0x01) !== 0;
    const bg2Math = (colorMath & 0x02) !== 0;

    const a = l1.data;
    const b = l2.data;

    for (let ty = 0; ty < hTiles; ty++) {
        for (let tx = 0; tx < wTiles; tx++) {
            const p1 = (room.layer1VramWords[ty][tx] & PRIORITY) !== 0;
            const p2 = (room.layer2VramWords[ty][tx] & PRIORITY) !== 0;

            for (let py = 0; py < 16; py++) {
                const y = ty * 16 + py;
                let i = (y * width + tx * 16) * 4;
                for (let px = 0; px < 16; px++, i += 4) {
                    const a1 = a[i + 3];
                    const a2 = b[i + 3];

                    // Main screen selection.
                    let mainLayer = 0;
                    let mr = 0;
                    let mg = 0;
                    let mb = 0;
                    if (bg1Main && p1 && a1 > 0) { mainLayer = 1; mr = a[i]; mg = a[i + 1]; mb = a[i + 2]; }
                    else if (bg2Main && p2 && a2 > 0) { mainLayer = 2; mr = b[i]; mg = b[i + 1]; mb = b[i + 2]; }
                    else if (bg1Main && !p1 && a1 > 0) { mainLayer = 1; mr = a[i]; mg = a[i + 1]; mb = a[i + 2]; }
                    else if (bg2Main && !p2 && a2 > 0) { mainLayer = 2; mr = b[i]; mg = b[i + 1]; mb = b[i + 2]; }

                    if (mainLayer === 0) {
                        out[i] = backdrop[0];
                        out[i + 1] = backdrop[1];
                        out[i + 2] = backdrop[2];
                        out[i + 3] = backdrop[3];
                        continue;
                    }

                    // Foreground pass: only the priority half of the layer that
                    // won, which is the half an ordinary sprite goes behind.
                    if (foregroundOnly && !((mainLayer === 1 && p1) || (mainLayer === 2 && p2))) {
                        out[i + 3] = 0;
                        continue;
                    }

                    // Subscreen selection, excluding whichever layer won the main screen.
                    let hasSub = false;
                    let sr = 0;
                    let sg = 0;
                    let sb = 0;
                    if (bg1Sub && p1 && a1 > 0 && mainLayer !== 1) { hasSub = true; sr = a[i]; sg = a[i + 1]; sb = a[i + 2]; }
                    else if (bg2Sub && p2 && a2 > 0 && mainLayer !== 2) { hasSub = true; sr = b[i]; sg = b[i + 1]; sb = b[i + 2]; }
                    else if (bg1Sub && !p1 && a1 > 0 && mainLayer !== 1) { hasSub = true; sr = a[i]; sg = a[i + 1]; sb = a[i + 2]; }
                    else if (bg2Sub && !p2 && a2 > 0 && mainLayer !== 2) { hasSub = true; sr = b[i]; sg = b[i + 1]; sb = b[i + 2]; }

                    const mathEnabled = (mainLayer === 1 && bg1Math) || (mainLayer === 2 && bg2Math);

                    if (mathEnabled && hasSub) {
                        if (subMath) {
                            out[i] = Math.max(0, mr - sr);
                            out[i + 1] = Math.max(0, mg - sg);
                            out[i + 2] = Math.max(0, mb - sb);
                        } else if (halfMath) {
                            out[i] = (mr + sr) >> 1;
                            out[i + 1] = (mg + sg) >> 1;
                            out[i + 2] = (mb + sb) >> 1;
                        } else {
                            out[i] = Math.min(255, mr + sr);
                            out[i + 1] = Math.min(255, mg + sg);
                            out[i + 2] = Math.min(255, mb + sb);
                        }
                    } else {
                        out[i] = mr;
                        out[i + 1] = mg;
                        out[i + 2] = mb;
                    }
                    out[i + 3] = 255;
                }
            }
        }
    }

    return { width, height, data: out };
}

/** Render a room to a composited RGBA image, the way the SNES would display it. */
export function renderRoomComposite(rom: Uint8Array, room: RoomData, opts: RenderOptions = {}): PixelBuffer {
    const lOpts = opts.hidePriority1 ? { hidePriority1: true } : undefined;
    const l1 = renderVramLayer(rom, room, room.layer1VramWords, lOpts);
    const l2 = renderVramLayer(rom, room, room.layer2VramWords, lOpts);
    return compositeLayers(room, l1, l2, opts);
}

/**
 * The part of a room that is drawn **over** the characters standing in it.
 *
 * In Mode 1 the layer order is `OBJ.3 > BG1.1 > BG2.1 > OBJ.2 > BG1.0 >
 * BG2.0`, and `$8FC773` gives an entity priority 3 or 2 from the tile it is
 * standing on — 3 when that tile's collision word has bit 12, otherwise 2.
 * So a priority-2 character goes behind exactly the pixels this renders: the
 * priority half of whichever layer won.
 *
 * Everything else comes out transparent, so the result can be laid straight
 * over the composite and its characters.
 */
export function renderRoomForeground(rom: Uint8Array, room: RoomData): PixelBuffer {
    return renderRoomComposite(rom, room, { foregroundOnly: true });
}

/** One BG layer cut into the half under the characters (`low`) and the half over them (`high`). */
export interface LayerHalves {
    low: PixelBuffer;
    high: PixelBuffer;
}

/**
 * Each BG layer on its own, split by tile priority, for a room whose layers
 * scroll apart (parallax: the engine feeds BG1 from its own position instead
 * of the camera, `$D09B7A`). One composite cannot be right at two scrolls, so
 * the caller stacks these as the PPU does — `BG2.0, BG1.0, OBJ.2, BG2.1,
 * BG1.1, OBJ.3` — each at its own scroll. Colour math is not applied; a layer
 * the main screen (TM) hides comes out transparent.
 */
export function renderRoomLayers(rom: Uint8Array, room: RoomData): { bg1: LayerHalves; bg2: LayerHalves } {
    const split = (words: number[][], shown: boolean): LayerHalves => {
        const full = renderVramLayer(rom, room, words);
        const low = { width: full.width, height: full.height, data: new Uint8Array(full.data.length) };
        const high = { width: full.width, height: full.height, data: new Uint8Array(full.data.length) };
        if (!shown) return { low, high };
        for (let ty = 0; ty < room.header.heightTiles; ty++) {
            for (let tx = 0; tx < room.header.widthTiles; tx++) {
                const dst = (words[ty][tx] & PRIORITY) ? high.data : low.data;
                for (let py = 0; py < 16; py++) {
                    const start = ((ty * 16 + py) * full.width + tx * 16) * 4;
                    dst.set(full.data.subarray(start, start + 64), start);
                }
            }
        }
        return { low, high };
    };
    const tm = room.header.displayTm;
    return {
        bg1: split(room.layer1VramWords, (tm & 0x01) !== 0),
        bg2: split(room.layer2VramWords, (tm & 0x02) !== 0),
    };
}

/**
 * One byte per pixel, 1 where the buffer is not fully transparent.
 *
 * Over a `renderRoomForeground` result this is "the player cannot see what is
 * under here", which is what turns a collision contour from a solid line into
 * a dashed one.
 */
export function opaqueMask(img: PixelBuffer): Uint8Array {
    const out = new Uint8Array(img.width * img.height);
    for (let i = 0; i < out.length; i++) out[i] = img.data[i * 4 + 3] > 0 ? 1 : 0;
    return out;
}

/** Metatile side, in pixels — the granularity collision is stored at. */
const TILE_PX = 16;

/**
 * The tiles whose ground the player genuinely cannot read, one byte per
 * pixel, uniform within each metatile.
 *
 * Two tests, and **both are needed**:
 *
 * 1. `renderRoomForeground` covers at least `threshold` of the tile. Asked
 *    per pixel this flickers along a wall, because foreground art is full
 *    of small holes; collision is a per-tile property anyway.
 * 2. The tile's collision word has **bit 12 clear**, so `$8FC773` would draw
 *    a character standing there *behind* that art.
 *
 * The second test is what separates a canopy from a floor. Rooms scatter
 * ordinary ground across both layers with the priority bit set, purely so
 * the art layers nicely — 35% of room `0x06` renders into the foreground
 * pass that way, and none of it hides anything. Bit 12 is the game's own
 * statement about which of it a character passes behind, and adding it
 * takes `0x06` from 35% covered to 1% while leaving the jungle in `0x38` at
 * 24%.
 */
export function hiddenTileMask(room: RoomData, foreground: PixelBuffer, threshold = 0.5): Uint8Array {
    const { width, height } = foreground;
    const out = new Uint8Array(width * height);
    const need = threshold * TILE_PX * TILE_PX;
    for (let r = 0; r < room.header.heightTiles; r++) {
        for (let c = 0; c < room.header.widthTiles; c++) {
            if (spriteDrawsInFront(room.collisionWords[r][c])) continue;
            const ty = r * TILE_PX;
            const tx = c * TILE_PX;
            let n = 0;
            for (let y = ty; y < ty + TILE_PX && y < height; y++) {
                for (let x = tx; x < tx + TILE_PX && x < width; x++) {
                    if (foreground.data[(y * width + x) * 4 + 3] > 0) n += 1;
                }
            }
            if (n < need) continue;
            for (let y = ty; y < ty + TILE_PX && y < height; y++) {
                out.fill(1, y * width + tx, y * width + Math.min(tx + TILE_PX, width));
            }
        }
    }
    return out;
}

/** Scale a pixel buffer 2x (nearest neighbour). */
export function scale2x(pb: PixelBuffer): PixelBuffer {
    const w = pb.width, h = pb.height;
    const src = pb.data;
    const dst = new Uint8Array(w * 2 * h * 2 * 4);
    for (let y = 0; y < h; y++) {
        const srcRow = y * w * 4;
        const dstRow0 = (y * 2) * (w * 2) * 4;
        const dstRow1 = (y * 2 + 1) * (w * 2) * 4;
        for (let x = 0; x < w; x++) {
            const si = srcRow + x * 4;
            const r = src[si], g = src[si + 1], b = src[si + 2], a = src[si + 3];
            const di0 = dstRow0 + (x * 2) * 4;
            dst[di0] = r; dst[di0 + 1] = g; dst[di0 + 2] = b; dst[di0 + 3] = a;
            dst[di0 + 4] = r; dst[di0 + 5] = g; dst[di0 + 6] = b; dst[di0 + 7] = a;
            const di1 = dstRow1 + (x * 2) * 4;
            dst[di1] = r; dst[di1 + 1] = g; dst[di1 + 2] = b; dst[di1 + 3] = a;
            dst[di1 + 4] = r; dst[di1 + 5] = g; dst[di1 + 6] = b; dst[di1 + 7] = a;
        }
    }
    return { width: w * 2, height: h * 2, data: dst };
}
