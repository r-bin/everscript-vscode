// Ownership: on-demand composite thumbnail renderer for World tab Map Atlas mode.
// Pure helper consuming ../maps only; downscales large maps to keep webview memory bounded.

import { decodeRoom, encodePngDataUri, renderRoomComposite, type PixelBuffer } from '../maps';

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

/** Decode and render one room's composite map into a bounded PNG data URI. */
export function renderWorldMapThumbnail(rom: Uint8Array, mapId: number, maxDim = 512): RenderedWorldMap {
    try {
        const room = decodeRoom(rom, mapId);
        const pb = renderRoomComposite(rom, room);
        const scaled = downscalePixelBuffer(pb, maxDim);
        return {
            mapId,
            imageUri: encodePngDataUri(scaled),
            widthTiles: room.header.widthTiles,
            heightTiles: room.header.heightTiles,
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
