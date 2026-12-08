// Ownership: the pictures of the Dark Forest's 14 templates — room 0x22 rendered with the object
// states a template sets, cut to its area. Pure (the ROM buffer in, PNG data URIs out).

import {
    applyObjectStates,
    characterAnimation,
    characterPalette,
    composeSprite,
    decodeRoom,
    encodePngDataUri,
    geometryMask,
    passability,
    readSpriteInfo,
    renderRoomComposite,
    resolveCharacterSprite,
    tilePlane,
} from '../maps';
import type { PixelBuffer } from '../maps';
import { FOREST_ROOM } from './model/rom';
import { TEMPLATES } from './model/maze';
import { ROOM22_AREAS, ROOM22_OOB_CROP, landingOrigin, walkInTilesOf } from './model/oob';
import type { BoySpritePicture, RoomPictures } from './model/projection';
import type { TemplateCollisionGrid } from './model/trigger-nav';
export type { BoySpritePicture, RoomPictures, TemplateCollisionGrid };

/** The five areas of room 0x22 (16px tiles, inclusive): the camera bounds sub 4 (`$99:AF97`) sets per template. */
const AREAS = ROOM22_AREAS;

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
 * Per-edge tile-space (16px tile) cobble path centers inside each template's cropped area,
 * derived directly from `$99:B0BB`'s landing coordinates (and T8 `SW` Area 2's right-hand south exit).
 * Interpolated across the square tile so adjacent cells align seamlessly on every N/E/S/W doorway.
 */
const EDGE_CENTERS: Record<number, { topCx: number; botCx: number; leftCy: number; rightCy: number }> = {
    1:  { topCx: 12.5, botCx: 12.5, leftCy: 10.5, rightCy: 11.5 },
    6:  { topCx: 12.5, botCx: 12.5, leftCy: 10.5, rightCy: 11.5 },
    7:  { topCx: 14.0, botCx: 14.0, leftCy: 10.5, rightCy: 10.5 },
    2:  { topCx: 7.5,  botCx: 7.5,  leftCy: 11.5, rightCy: 11.5 },
    8:  { topCx: 22.5, botCx: 22.5, leftCy: 12.0, rightCy: 12.0 },
    9:  { topCx: 15.0, botCx: 15.0, leftCy: 11.5, rightCy: 11.5 },
    3:  { topCx: 8.0,  botCx: 9.0,  leftCy: 10.0, rightCy: 10.0 },
    10: { topCx: 8.0,  botCx: 9.0,  leftCy: 10.0, rightCy: 10.0 },
    11: { topCx: 8.0,  botCx: 9.0,  leftCy: 10.0, rightCy: 10.0 },
    4:  { topCx: 9.5,  botCx: 9.5,  leftCy: 19.5, rightCy: 19.5 },
    12: { topCx: 9.5,  botCx: 9.5,  leftCy: 21.0, rightCy: 19.5 },
    5:  { topCx: 9.0,  botCx: 9.0,  leftCy: 19.5, rightCy: 19.5 },
    13: { topCx: 7.0,  botCx: 7.0,  leftCy: 16.0, rightCy: 16.0 },
    14: { topCx: 9.0,  botCx: 9.0,  leftCy: 16.0, rightCy: 16.0 },
};

const SQUARE_SIZE = 64;
const HALF_PATH_X = 24; // 1.5 tiles = 24px half-width -> uniform 48px cobble path band
const HALF_PATH_Y = 24;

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

/** Resample an area crop into a centered 64x64 square tile so paths meet seamlessly across every border. */
function squareTile(pb: PixelBuffer, edges: { topCx: number; botCx: number; leftCy: number; rightCy: number }): PixelBuffer {
    const out = new Uint8Array(SQUARE_SIZE * SQUARE_SIZE * 4);
    for (let y = 0; y < SQUARE_SIZE; y++) {
        for (let x = 0; x < SQUARE_SIZE; x++) {
            const dst = (y * SQUARE_SIZE + x) * 4;
            for (let k = 0; k < 4; k++) {
                let acc = 0;
                for (let sy = 0; sy < 2; sy++) {
                    const v = (y + (sy + 0.5) * 0.5) / SQUARE_SIZE;
                    for (let sx = 0; sx < 2; sx++) {
                        const u = (x + (sx + 0.5) * 0.5) / SQUARE_SIZE;
                        const cx = (edges.topCx * (1 - v) + edges.botCx * v) * 16;
                        const cy = (edges.leftCy * (1 - u) + edges.rightCy * u) * 16;
                        const px = mapAxis(u, cx, HALF_PATH_X, pb.width);
                        const py = mapAxis(v, cy, HALF_PATH_Y, pb.height);
                        acc += sampleBilinear(pb, px, py, k);
                    }
                }
                out[dst + k] = Math.round(acc / 4);
            }
        }
    }
    return { width: SQUARE_SIZE, height: SQUARE_SIZE, data: out };
}

export interface OobMapPicture {
    uri: string;
    width: number;
    height: number;
    fullWidth: number;
    fullHeight: number;
}

/** Render the full five-area OOB view of room 0x22 from the user's ROM (cropped to areas 1–5 + triggers). */
export function oobMapPicture(rom: Uint8Array): OobMapPicture {
    const room = decodeRoom(rom, FOREST_ROOM);
    const pb = renderRoomComposite(rom, room);
    const xPx = ROOM22_OOB_CROP.x1 * 16;
    const yPx = ROOM22_OOB_CROP.y1 * 16;
    const wPx = (ROOM22_OOB_CROP.x2 - ROOM22_OOB_CROP.x1 + 1) * 16;
    const hPx = (ROOM22_OOB_CROP.y2 - ROOM22_OOB_CROP.y1 + 1) * 16;
    const pic = half(crop(pb, xPx, yPx, Math.min(wPx, pb.width - xPx), Math.min(hPx, pb.height - yPx)));
    return {
        uri: encodePngDataUri(pic),
        width: pic.width,
        height: pic.height,
        fullWidth: Math.min(wPx, pb.width - xPx),
        fullHeight: Math.min(hPx, pb.height - yPx),
    };
}

function squareDownsample(pb: PixelBuffer, focusXFrac: number, size = SQUARE_SIZE): PixelBuffer {
    const side = Math.min(pb.width, pb.height);
    const maxX = Math.max(0, pb.width - side);
    const sx0 = Math.round(maxX * Math.max(0, Math.min(1, focusXFrac)));
    const sy0 = Math.round((pb.height - side) / 2);
    const sq = crop(pb, sx0, sy0, side, side);
    const out = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
        const sy = ((y + 0.5) / size) * (side - 1);
        for (let x = 0; x < size; x++) {
            const sx = ((x + 0.5) / size) * (side - 1);
            const dst = (y * size + x) * 4;
            for (let k = 0; k < 4; k++) out[dst + k] = Math.round(sampleBilinear(sq, sx, sy, k));
        }
    }
    return { width: size, height: size, data: out };
}

export interface FullRoomPicture {
    uri: string;
    width: number;
    height: number;
}

/** Render 64x64 square previews for the three forest-adjacent rooms (0x21, 0x1F west/east, 0x20). */
export function roomPictures(rom: Uint8Array): RoomPictures {
    const renderRoomThumb = (roomId: number, focusXFrac: number): string => {
        const pb = renderRoomComposite(rom, decodeRoom(rom, roomId));
        return encodePngDataUri(squareDownsample(pb, focusXFrac, SQUARE_SIZE));
    };
    return {
        waterfall: renderRoomThumb(0x21, 0.5),
        doubles: renderRoomThumb(0x1f, 0.25),
        bridge: renderRoomThumb(0x1f, 0.9),
        timberdrake: renderRoomThumb(0x20, 0.5),
    };
}

/** Render full-aspect half-res previews of the adjacent forest rooms (0x21, 0x1F, 0x20). */
export function fullRoomPictures(rom: Uint8Array): Record<'waterfall' | 'doubles' | 'timberdrake', FullRoomPicture> {
    const renderFull = (roomId: number): FullRoomPicture => {
        const pic = half(renderRoomComposite(rom, decodeRoom(rom, roomId)));
        return { uri: encodePngDataUri(pic), width: pic.width, height: pic.height };
    };
    return {
        waterfall: renderFull(0x21),
        doubles: renderFull(0x1f),
        timberdrake: renderFull(0x20),
    };
}

/** Render the Boy's south-facing idle sprite as a PNG data URI for the interactive map marker. */
export function boySpritePicture(rom: Uint8Array): BoySpritePicture | null {
    try {
        const walk = characterAnimation(rom, 0);
        const addr = walk.frames.length ? walk.frames[0].sprite : resolveCharacterSprite(rom, 0);
        if (addr === null || addr === undefined) return null;
        const info = readSpriteInfo(rom, addr);
        const chunks = info.chunks.filter((c) => c.large || c.block !== 0xd3);
        const sp = composeSprite(rom, { ...info, chunks: chunks.length ? chunks : info.chunks });
        const pal = characterPalette(rom, 0);
        const data = new Uint8Array(sp.width * sp.height * 4);
        for (let i = 0; i < sp.pixels.length; i++) {
            const v = sp.pixels[i];
            if (v <= 0 || !pal[v]) continue;
            const [r, g, b] = pal[v];
            data[i * 4] = r; data[i * 4 + 1] = g; data[i * 4 + 2] = b; data[i * 4 + 3] = 255;
        }
        return {
            uri: encodePngDataUri({ width: sp.width, height: sp.height, data }),
            w: sp.width,
            h: sp.height,
            ox: sp.originX,
            oy: sp.originY,
        };
    } catch {
        return null;
    }
}

export function templatePictures(rom: Uint8Array): TemplatePicture[] {
    const room = decodeRoom(rom, FOREST_ROOM);
    return TEMPLATES.map((t) => {
        const a = AREAS[t.area];
        const pb = renderRoomComposite(rom, applyObjectStates(rom, room, OBJECT_STATES[t.id]));
        const cropped = crop(pb, a.x1 * 16, a.y1 * 16, (a.x2 - a.x1 + 1) * 16, (a.y2 - a.y1 + 1) * 16);
        const sq = squareTile(cropped, EDGE_CENTERS[t.id]);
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

/** Sample 8px sub-tile collision grids per Room 0x22 template (1..14) with template object states applied. */
export function templateCollisionGrids(rom: Uint8Array): Record<number, TemplateCollisionGrid> {
    const room = decodeRoom(rom, FOREST_ROOM);
    const maskCache = new Map<number, Uint8Array>();
    const maskOf = (code: number): Uint8Array => {
        let m = maskCache.get(code);
        if (!m) { m = geometryMask(code); maskCache.set(code, m); }
        return m;
    };

    const out: Record<number, TemplateCollisionGrid> = {};
    for (const t of TEMPLATES) {
        const a = AREAS[t.area];
        const staged = applyObjectStates(rom, room, OBJECT_STATES[t.id]);
        // Pick Boy's plane from a valid landing tile inside this template's area.
        let plane = 0;
        for (const d of [1, 2, 3, 4] as const) {
            const origin = landingOrigin(t.id, d);
            if (!origin) continue;
            const [wx, wy] = walkInTilesOf(d);
            const tx = Math.floor((origin[0] + wx * 16) / 16);
            const ty = Math.floor((origin[1] + wy * 16) / 16);
            const cw = staged.collisionWords[ty]?.[tx];
            if (cw !== undefined) { plane = tilePlane(cw); break; }
        }

        const tilesW = a.x2 - a.x1 + 1;
        const tilesH = a.y2 - a.y1 + 1;
        const w = tilesW * 2;
        const h = tilesH * 2;
        const chars = new Array<string>(w * h);

        for (let ty = 0; ty < tilesH; ty++) {
            const row = staged.collisionWords[a.y1 + ty] ?? [];
            for (let tx = 0; tx < tilesW; tx++) {
                const cw = row[a.x1 + tx] ?? 0x0f;
                const geom = passability(cw, plane, 'boy');
                const mask = maskOf(geom);
                for (let sy = 0; sy < 2; sy++) {
                    for (let sx = 0; sx < 2; sx++) {
                        let blocked = false;
                        for (let py = sy * 8 + 2; py <= sy * 8 + 5 && !blocked; py++) {
                            for (let px = sx * 8 + 2; px <= sx * 8 + 5; px++) {
                                if (mask[py * 16 + px]) { blocked = true; break; }
                            }
                        }
                        chars[(ty * 2 + sy) * w + (tx * 2 + sx)] = blocked ? '1' : '0';
                    }
                }
            }
        }
        out[t.id] = { x1: a.x1, y1: a.y1, w, h, subPx: 8, solid: chars.join('') };
    }
    return out;
}

/** Render per-(templateId:kind) area PNGs with sign or sniff objects active for the in-game Room inspector. */
export function areaExtraPictures(rom: Uint8Array): Record<string, string> {
    const room = decodeRoom(rom, FOREST_ROOM);
    const out: Record<string, string> = {};
    for (const t of TEMPLATES) {
        const a = AREAS[t.area];
        const baseStates = OBJECT_STATES[t.id];
        for (const v of TEMPLATE_VARIATIONS[t.id] ?? []) {
            if (!v.objects) continue;
            const key = `${t.id}:${v.kind}`;
            if (out[key]) continue;
            const pb = renderRoomComposite(rom, applyObjectStates(rom, room, { ...baseStates, ...v.objects }));
            out[key] = encodePngDataUri(half(crop(pb, a.x1 * 16, a.y1 * 16, (a.x2 - a.x1 + 1) * 16, (a.y2 - a.y1 + 1) * 16)));
        }
    }
    return out;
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
