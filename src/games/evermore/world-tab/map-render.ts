// Ownership: on-demand composite thumbnail renderer for World tab Map Atlas mode.
// Pure helper consuming ../maps only; downscales large maps to keep webview memory bounded.

import { applyObjectStates, decodeRoom, encodePngDataUri, familiesAt, renderRoomComposite, type PixelBuffer } from '../maps';
import { ScriptRom } from '../script-vm';
import {
    DARK_FOREST_AREAS, DARK_FOREST_CELL_TILES, DARK_FOREST_OBJECT_STATES,
    DARK_FOREST_PART1_ID, DARK_FOREST_PART2_ID, DARK_FOREST_ROOM, DARK_FOREST_TEMPLATES,
    pseudoRoomPart, readDarkForestLayout,
} from '../script-model';

export interface RenderedWorldMap {
    mapId: number;
    imageUri: string | null;
    widthTiles: number;
    heightTiles: number;
    width: number;
    height: number;
    error?: string;
}

/** Box-average downsample `pb` when either dimension exceeds `maxDim`. */
export function downscalePixelBuffer(pb: PixelBuffer, maxDim = 512): PixelBuffer {
    if (pb.width <= maxDim && pb.height <= maxDim) return pb;
    const step = Math.ceil(Math.max(pb.width, pb.height) / maxDim);
    const dw = Math.ceil(pb.width / step);
    const dh = Math.ceil(pb.height / step);
    const dst = new Uint8Array(dw * dh * 4);
    const src = pb.data;
    const sw = pb.width;
    const sh = pb.height;

    for (let dy = 0; dy < dh; dy++) {
        const y0 = dy * step;
        const y1 = Math.min(sh, y0 + step);
        for (let dx = 0; dx < dw; dx++) {
            const x0 = dx * step;
            const x1 = Math.min(sw, x0 + step);
            let r = 0, g = 0, b = 0, a = 0, n = 0;
            for (let sy = y0; sy < y1; sy++) {
                let si = (sy * sw + x0) * 4;
                for (let sx = x0; sx < x1; sx++, si += 4) {
                    r += src[si];
                    g += src[si + 1];
                    b += src[si + 2];
                    a += src[si + 3];
                    n++;
                }
            }
            const di = (dy * dw + dx) * 4;
            dst[di] = Math.round(r / n);
            dst[di + 1] = Math.round(g / n);
            dst[di + 2] = Math.round(b / n);
            dst[di + 3] = Math.round(a / n);
        }
    }
    return { width: dw, height: dh, data: dst };
}

function cropAndScale(pb: PixelBuffer, sx: number, sy: number, sw: number, sh: number, dw: number, dh: number): PixelBuffer {
    const out = new Uint8Array(dw * dh * 4);
    for (let dy = 0; dy < dh; dy++) {
        const y0 = sy + Math.floor((dy * sh) / dh);
        const y1 = Math.min(sy + sh, Math.max(y0 + 1, sy + Math.floor(((dy + 1) * sh) / dh)));
        for (let dx = 0; dx < dw; dx++) {
            const x0 = sx + Math.floor((dx * sw) / dw);
            const x1 = Math.min(sx + sw, Math.max(x0 + 1, sx + Math.floor(((dx + 1) * sw) / dw)));
            let r = 0, g = 0, b = 0, a = 0, n = 0;
            for (let py = y0; py < y1; py++) {
                let si = (py * pb.width + x0) * 4;
                for (let px = x0; px < x1; px++, si += 4) {
                    r += pb.data[si]; g += pb.data[si + 1]; b += pb.data[si + 2]; a += pb.data[si + 3]; n++;
                }
            }
            const di = (dy * dw + dx) * 4;
            out[di] = Math.round(r / n);
            out[di + 1] = Math.round(g / n);
            out[di + 2] = Math.round(b / n);
            out[di + 3] = Math.round(a / n);
        }
    }
    return { width: dw, height: dh, data: out };
}

function renderDarkForestPartThumbnail(rom: Uint8Array, mapId: number): RenderedWorldMap {
    const part: 1 | 2 = mapId === DARK_FOREST_PART1_ID ? 1 : 2;
    const layout = readDarkForestLayout(new ScriptRom(rom));
    if (!layout) {
        return { mapId, imageUri: null, widthTiles: 0, heightTiles: 0, width: 0, height: 0, error: 'Room 0x22 is not a Dark Forest maze.' };
    }
    const bounds = part === 1 ? layout.part1 : layout.part2;
    const cellPx = 32;
    const w = bounds.cols * cellPx;
    const h = bounds.rows * cellPx;
    const dst = new Uint8Array(w * h * 4);
    for (let i = 0; i < dst.length; i += 4) {
        dst[i] = 14; dst[i + 1] = 17; dst[i + 2] = 23; dst[i + 3] = 255;
    }

    const room = decodeRoom(rom, DARK_FOREST_ROOM);
    const tplPics = new Map<number, PixelBuffer>();
    for (const t of DARK_FOREST_TEMPLATES) {
        const a = DARK_FOREST_AREAS[t.area];
        const pb = renderRoomComposite(rom, applyObjectStates(rom, room, DARK_FOREST_OBJECT_STATES[t.id]));
        tplPics.set(t.id, cropAndScale(pb, a.x1 * 16, a.y1 * 16, (a.x2 - a.x1 + 1) * 16, (a.y2 - a.y1 + 1) * 16, cellPx, cellPx));
    }

    for (const [cell, tplId] of layout.cells) {
        if ((part === 1 && cell >= 140) || (part === 2 && cell < 140)) continue;
        const pic = tplPics.get(tplId);
        if (!pic) continue;
        const lc = (((cell % 10) + 10) % 10) - bounds.minCol;
        const lr = Math.floor(cell / 10) - bounds.minRow;
        const ox = lc * cellPx;
        const oy = lr * cellPx;
        for (let py = 0; py < cellPx; py++) {
            const srcStart = py * cellPx * 4;
            dst.set(pic.data.subarray(srcStart, srcStart + cellPx * 4), ((oy + py) * w + ox) * 4);
        }
        // Subtle 1px cell border matching the Forest tab grid.
        for (let i = 0; i < cellPx; i++) {
            const top = ((oy) * w + (ox + i)) * 4;
            const bot = ((oy + cellPx - 1) * w + (ox + i)) * 4;
            const left = ((oy + i) * w + ox) * 4;
            const right = ((oy + i) * w + (ox + cellPx - 1)) * 4;
            for (const p of [top, bot, left, right]) {
                dst[p] = 45; dst[p + 1] = 55; dst[p + 2] = 72; dst[p + 3] = 255;
            }
        }
    }

    const scaled = downscalePixelBuffer({ width: w, height: h, data: dst }, 512);
    return {
        mapId,
        imageUri: encodePngDataUri(scaled),
        widthTiles: bounds.cols * DARK_FOREST_CELL_TILES,
        heightTiles: bounds.rows * DARK_FOREST_CELL_TILES,
        width: scaled.width,
        height: scaled.height,
    };
}

/** Decode and render one room's composite map into a bounded PNG data URI. */
export function renderWorldMapThumbnail(rom: Uint8Array, mapId: number, maxDim = 512): RenderedWorldMap {
    if (mapId === DARK_FOREST_PART1_ID || mapId === DARK_FOREST_PART2_ID) {
        try {
            return renderDarkForestPartThumbnail(rom, mapId);
        } catch (err) {
            return {
                mapId, imageUri: null, widthTiles: 0, heightTiles: 0, width: 0, height: 0,
                error: String(err instanceof Error ? err.message : err),
            };
        }
    }
    try {
        // A pseudo room (pseudo-rooms.ts): its real room in its palette set, cut to its window.
        const pseudo = pseudoRoomPart(mapId);
        let room = decodeRoom(rom, pseudo ? pseudo.realMapId : mapId);
        const palette = pseudo?.part.palettes?.[pseudo.realMapId];
        if (palette && palette < room.tileFamilies.length) room = { ...room, tileFamilies: familiesAt(room.tileFamilies, palette) };
        let pb = renderRoomComposite(rom, room);
        let widthTiles = room.header.widthTiles;
        let heightTiles = room.header.heightTiles;
        const w = pseudo?.part.window;
        if (w) {
            const x = w.x1 * 8, y = w.y1 * 8;
            const cw = Math.min(pb.width, w.x2 * 8) - x, ch = Math.min(pb.height, w.y2 * 8) - y;
            pb = cropAndScale(pb, x, y, cw, ch, cw, ch);
            widthTiles = cw / 16;
            heightTiles = ch / 16;
        }
        const scaled = downscalePixelBuffer(pb, maxDim);
        return {
            mapId,
            imageUri: encodePngDataUri(scaled),
            widthTiles,
            heightTiles,
            width: scaled.width,
            height: scaled.height,
        };
    } catch (err) {
        return {
            mapId,
            imageUri: null,
            widthTiles: 0,
            heightTiles: 0,
            width: 0,
            height: 0,
            error: String(err instanceof Error ? err.message : err),
        };
    }
}
