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

export type VariationKind = 'sign' | 'sniff' | 'npc';

export interface TemplatePicture {
    id: number;
    area: number;
    sides: string;
    /** Uniform 64x64 centered square tile PNG for seamless grid alignment. */
    uri: string;
    /** Real aspect-ratio room area crop PNG (halved) for the Templates inspector. */
    roomUri: string;
    width: number;
    height: number;
    badges: VariationKind[];
}

export interface TemplateVariation {
    kind: VariationKind | 'base';
    label: string;
    detail: string;
    cells: number[];
    uri?: string;
}

interface VariationDef {
    kind: VariationKind;
    label: string;
    detail: string;
    cells: number[];
    /** Extra object state overrides on top of OBJECT_STATES[t.id] (for sign/sniff previews). */
    objects?: Record<number, number>;
}

/**
 * Verified per-template variations from room 0x22 sub 5 ($99:B3BF) and sub 6 ($99:B7DF).
 * Sniff spots and signs use object indices 2, 18, 20-23; Vendor and Oglin are NPC spawns in sub 6.
 */
const TEMPLATE_VARIATIONS: Record<number, VariationDef[]> = {
    1: [{ kind: 'sign', label: 'Sign', detail: 'Wooden sign post (object 18)', cells: [15, 106, 153], objects: { 18: 0 } }],
    2: [
        { kind: 'sign', label: 'Sign', detail: 'Wooden sign post (object 2 = state 0)', cells: [20, 42, 64, 66, 124, 176], objects: { 2: 0 } },
        { kind: 'sniff', label: 'Sniff · Roots', detail: 'Sniff spot (object 21)', cells: [152], objects: { 21: 0 } },
    ],
    3: [{ kind: 'sniff', label: 'Sniff · Mushroom', detail: 'Sniff spot (object 22)', cells: [12], objects: { 22: 0 } }],
    6: [{ kind: 'sign', label: 'Sign', detail: 'Wooden sign post (object 18)', cells: [46], objects: { 18: 0 } }],
    7: [
        { kind: 'sniff', label: 'Sniff · Iron / Mushroom / Feather', detail: 'Sniff spot (object 20)', cells: [18, 101, 175, 188], objects: { 20: 0 } },
        { kind: 'npc', label: 'Oglin NPC', detail: 'Spawns in sub 6 when story flags match (no object change)', cells: [155] },
    ],
    8: [{ kind: 'sniff', label: 'Sniff · Brimstone', detail: 'Sniff spot (object 21)', cells: [47], objects: { 21: 0 } }],
    9: [{ kind: 'npc', label: 'Alchemy Vendor', detail: 'Spawns in sub 6 (no object change)', cells: [95] }],
    10: [{ kind: 'sniff', label: 'Sniff · Mushroom', detail: 'Sniff spot (object 22)', cells: [92], objects: { 22: 0 } }],
    11: [{ kind: 'sniff', label: 'Sniff · Roots / Feather / Ash', detail: 'Sniff spot (object 22)', cells: [52, 61, 107], objects: { 22: 0 } }],
    13: [{ kind: 'sniff', label: 'Sniff · Brimstone', detail: 'Sniff spot (object 23)', cells: [78], objects: { 23: 0 } }],
    14: [{ kind: 'sniff', label: 'Sniff · Feather / Roots / Acorns', detail: 'Sniff spot (object 23)', cells: [75, 131, 136], objects: { 23: 0 } }],
};

/**
 * Tile-space (16px tile) path center (cx, cy) inside each template's cropped area.
 * Anchored from room 0x22's render and step-trigger door bounds so every adjacent square tile aligns its cobble path.
 */
const PATH_CENTER_TILES: Record<number, { cx: number; cy: number }> = {
    1: { cx: 13.5, cy: 10.5 },
    6: { cx: 12.0, cy: 10.5 },
    7: { cx: 14.5, cy: 10.5 },
    2: { cx: 7.5, cy: 11.0 },
    8: { cx: 7.5, cy: 11.0 },
    9: { cx: 15.0, cy: 11.0 },
    3: { cx: 9.0, cy: 9.5 },
    10: { cx: 9.0, cy: 9.5 },
    11: { cx: 9.0, cy: 9.5 },
    4: { cx: 9.5, cy: 19.5 },
    12: { cx: 9.5, cy: 19.5 },
    5: { cx: 9.5, cy: 19.5 },
    13: { cx: 7.5, cy: 16.0 },
    14: { cx: 9.5, cy: 16.0 },
};

const SQUARE_SIZE = 64;
const HALF_PATH_PX = 32; // 2 tiles = 32px half-width -> 64px cobble path band

function crop(pb: PixelBuffer, x: number, y: number, w: number, h: number): PixelBuffer {
    const out = new Uint8Array(w * h * 4);
    for (let r = 0; r < h; r++) out.set(pb.data.subarray(((y + r) * pb.width + x) * 4, ((y + r) * pb.width + x + w) * 4), r * w * 4);
    return { width: w, height: h, data: out };
}

/** Halve a picture (2x2 average) for full-aspect template previews. */
function half(pb: PixelBuffer): PixelBuffer {
    const w = pb.width >> 1, h = pb.height >> 1, out = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) {
        const at = (sy: number, sx: number) => pb.data[(sy * pb.width + sx) * 4 + k];
        out[(y * w + x) * 4 + k] = (at(2 * y, 2 * x) + at(2 * y, 2 * x + 1) + at(2 * y + 1, 2 * x) + at(2 * y + 1, 2 * x + 1)) >> 2;
    }
    return { width: w, height: h, data: out };
}

/**
 * 3-segment piecewise-linear axis warp: maps normalized [0..1] onto [0..totalPx] so that
 * [0.375..0.625] (uniform 25% path band centered at 0.5) samples [centerPx - halfBand .. centerPx + halfBand].
 */
function mapAxis(u: number, centerPx: number, halfBand: number, totalPx: number): number {
    const lo = Math.max(8, centerPx - halfBand);
    const hi = Math.min(totalPx - 8, centerPx + halfBand);
    if (u <= 0.375) return (u / 0.375) * lo;
    if (u <= 0.625) return lo + ((u - 0.375) / 0.25) * (hi - lo);
    return hi + ((u - 0.625) / 0.375) * (totalPx - hi);
}

function sampleBilinear(pb: PixelBuffer, sx: number, sy: number, ch: number): number {
    const x0 = Math.max(0, Math.min(pb.width - 1, Math.floor(sx)));
    const y0 = Math.max(0, Math.min(pb.height - 1, Math.floor(sy)));
    const x1 = Math.min(pb.width - 1, x0 + 1);
    const y1 = Math.min(pb.height - 1, y0 + 1);
    const fx = sx - x0, fy = sy - y0;
    const p00 = pb.data[(y0 * pb.width + x0) * 4 + ch];
    const p10 = pb.data[(y0 * pb.width + x1) * 4 + ch];
    const p01 = pb.data[(y1 * pb.width + x0) * 4 + ch];
    const p11 = pb.data[(y1 * pb.width + x1) * 4 + ch];
    return (p00 * (1 - fx) + p10 * fx) * (1 - fy) + (p01 * (1 - fx) + p11 * fx) * fy;
}

/** Resample an area crop into a centered 64x64 square tile so paths meet across cell borders. */
function squareTile(pb: PixelBuffer, centerTiles: { cx: number; cy: number }): PixelBuffer {
    const out = new Uint8Array(SQUARE_SIZE * SQUARE_SIZE * 4);
    const cx = centerTiles.cx * 16, cy = centerTiles.cy * 16;
    for (let y = 0; y < SQUARE_SIZE; y++) {
        for (let x = 0; x < SQUARE_SIZE; x++) {
            const dst = (y * SQUARE_SIZE + x) * 4;
            for (let k = 0; k < 4; k++) {
                let acc = 0;
                for (let sy = 0; sy < 2; sy++) {
                    const v = (y + (sy + 0.5) * 0.5) / SQUARE_SIZE;
                    const py = mapAxis(v, cy, HALF_PATH_PX, pb.height);
                    for (let sx = 0; sx < 2; sx++) {
                        const u = (x + (sx + 0.5) * 0.5) / SQUARE_SIZE;
                        const px = mapAxis(u, cx, HALF_PATH_PX, pb.width);
                        acc += sampleBilinear(pb, px, py, k);
                    }
                }
                out[dst + k] = Math.round(acc / 4);
            }
        }
    }
    return { width: SQUARE_SIZE, height: SQUARE_SIZE, data: out };
}

export function templatePictures(rom: Uint8Array): TemplatePicture[] {
    const room = decodeRoom(rom, FOREST_ROOM);
    return TEMPLATES.map((t) => {
        const a = AREAS[t.area];
        const pb = renderRoomComposite(rom, applyObjectStates(rom, room, OBJECT_STATES[t.id]));
        const cropped = crop(pb, a.x1 * 16, a.y1 * 16, (a.x2 - a.x1 + 1) * 16, (a.y2 - a.y1 + 1) * 16);
        const sq = squareTile(cropped, PATH_CENTER_TILES[t.id]);
        const roomPic = half(cropped);
        const badges = [...new Set((TEMPLATE_VARIATIONS[t.id] ?? []).map((v) => v.kind))];
        return {
            id: t.id,
            area: t.area,
            sides: t.sides,
            uri: encodePngDataUri(sq),
            roomUri: encodePngDataUri(roomPic),
            width: sq.width,
            height: sq.height,
            badges,
        };
    });
}

/** Render full-aspect ROM room variations (base, signs, sniff spots, NPC notes) per template. */
export function templateVariations(rom: Uint8Array): Record<number, TemplateVariation[]> {
    const room = decodeRoom(rom, FOREST_ROOM);
    const out: Record<number, TemplateVariation[]> = {};
    for (const t of TEMPLATES) {
        const a = AREAS[t.area];
        const baseStates = OBJECT_STATES[t.id];
        const renderCut = (states: Record<number, number>): string => {
            const pb = renderRoomComposite(rom, applyObjectStates(rom, room, states));
            return encodePngDataUri(half(crop(pb, a.x1 * 16, a.y1 * 16, (a.x2 - a.x1 + 1) * 16, (a.y2 - a.y1 + 1) * 16)));
        };
        const list: TemplateVariation[] = [
            { kind: 'base', label: 'Standard', detail: `Area ${t.area} · open ${t.sides}`, cells: [], uri: renderCut(baseStates) },
        ];
        for (const v of TEMPLATE_VARIATIONS[t.id] ?? []) {
            list.push({
                kind: v.kind,
                label: v.label,
                detail: v.detail,
                cells: v.cells,
                uri: v.objects ? renderCut({ ...baseStates, ...v.objects }) : undefined,
            });
        }
        out[t.id] = list;
    }
    return out;
}
