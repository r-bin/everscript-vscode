// Ownership: the pictures of the Dark Forest's 14 templates — room 0x22 rendered with the object
// states a template sets, cut to its area. Pure (the ROM buffer in, PNG data URIs out).

import { applyObjectStates, decodeRoom, encodePngDataUri, renderRoomComposite } from '../maps';
import type { PixelBuffer } from '../maps';
import { FOREST_ROOM } from './model/rom';
import { TEMPLATES } from './model/maze';

/** The five areas of room 0x22 (16px tiles, inclusive): the camera bounds sub 4 (`$99:AF97`) sets per template. */
const AREAS: Record<number, { x1: number; y1: number; x2: number; y2: number }> = {
    1: { x1: 0, y1: 0, x2: 26, y2: 15 }, 2: { x1: 28, y1: 0, x2: 55, y2: 15 },
    3: { x1: 0, y1: 18, x2: 17, y2: 42 }, 4: { x1: 19, y1: 18, x2: 36, y2: 42 }, 5: { x1: 38, y1: 18, x2: 55, y2: 42 },
};

/**
 * The object states each template leaves (object index -> state), as sub 5 (`$99:B3BF`) sets them
 * on a cell with no extras (no sniff spot, no sign). Objects 0-8 and 19 open and close the ways out;
 * 18, 20-23 are the sniff spots and the sign, shown off. Indices: room 0x22's object table.
 */
const OBJECT_STATES: Record<number, Record<number, number>> = {
    1: { 0: 0, 1: 0, 18: 1, 20: 1 }, 6: { 0: 1, 1: 0, 18: 1, 20: 1 }, 7: { 0: 0, 1: 1, 18: 1, 20: 1 },
    2: { 3: 0, 2: 1, 18: 1, 21: 1 }, 8: { 2: 3, 3: 1, 21: 1 }, 9: { 2: 2, 3: 0, 21: 1 },
    3: { 4: 0, 5: 0, 22: 1 }, 10: { 4: 0, 5: 1, 22: 1 }, 11: { 4: 1, 5: 0, 22: 1 },
    4: { 6: 0, 7: 0 }, 12: { 6: 0, 7: 1 },
    5: { 8: 0, 19: 0, 23: 1 }, 13: { 8: 1, 19: 1, 23: 1 }, 14: { 8: 2, 19: 0, 23: 1 },
};

export interface TemplatePicture { id: number; area: number; sides: string; uri: string; width: number; height: number }

function crop(pb: PixelBuffer, x: number, y: number, w: number, h: number): PixelBuffer {
    const out = new Uint8Array(w * h * 4);
    for (let r = 0; r < h; r++) out.set(pb.data.subarray(((y + r) * pb.width + x) * 4, ((y + r) * pb.width + x + w) * 4), r * w * 4);
    return { width: w, height: h, data: out };
}

/** Halve a picture (2x2 average): an area is 288-448 px, a maze cell is drawn at about 50. */
function half(pb: PixelBuffer): PixelBuffer {
    const w = pb.width >> 1, h = pb.height >> 1, out = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) {
        const at = (sy: number, sx: number) => pb.data[(sy * pb.width + sx) * 4 + k];
        out[(y * w + x) * 4 + k] = (at(2 * y, 2 * x) + at(2 * y, 2 * x + 1) + at(2 * y + 1, 2 * x) + at(2 * y + 1, 2 * x + 1)) >> 2;
    }
    return { width: w, height: h, data: out };
}

export function templatePictures(rom: Uint8Array): TemplatePicture[] {
    const room = decodeRoom(rom, FOREST_ROOM);
    return TEMPLATES.map((t) => {
        const a = AREAS[t.area];
        const pb = renderRoomComposite(rom, applyObjectStates(rom, room, OBJECT_STATES[t.id]));
        const pic = half(crop(pb, a.x1 * 16, a.y1 * 16, (a.x2 - a.x1 + 1) * 16, (a.y2 - a.y1 + 1) * 16));
        return { id: t.id, area: t.area, sides: t.sides, uri: encodePngDataUri(pic), width: pic.width, height: pic.height };
    });
}
