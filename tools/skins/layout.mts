// A character's frames as a skin layout (docs/open-evermore/skins.md): which metasprites an owner's animations play,
// row by row (one row per animation facing), how each frame is composed from its blocks, and where each frame sits
// on a sheet. Reads an exploded tree only (no ROM), through `read(path)`; export and import both start here, so the
// two always agree on what pixel belongs to which block.
//
// Facts used, all from the tree's own files (docs/open-evermore/animations.md §3):
//   animations/<owner>/<a>.json   facings: script lines (`sprite <metasprite>`, `sprite2 <metasprite>`) or same_as
//   sprites/metasprites/<m>.json  chunks { block, size, x, y, priority?, flip_x?, flip_y? }, bounds? (culling box)
//   sprites/blocks_<n>/<b>.png    grey indexed n×n, index = colour number; <b>.json = an alias (read-only here)
//   paint order                   as composeSprite (maps/sprites.ts): priority ascending, then the later chunk first
import { createRequire } from 'node:module';
import { readText } from '../open-evermore/tree.mts';

const require = createRequire(import.meta.url);
const { decodePng } = require('../../dist/platform/png');

export type Read = (path: string) => Uint8Array | undefined;
export type Layout = 'sheet' | 'animations';

export interface Chunk { block: string; file: string; size: 16 | 8; x: number; y: number; flipX: boolean; flipY: boolean; shared: boolean; pixels: Uint8Array | null }
export interface Frame { name: string; chunks: Chunk[]; order: number[]; bounds?: { x: number; y: number; w: number; h: number }; x0: number; y0: number; x1: number; y1: number }
export interface Row { animation: string; facing: string; palette: string | null; first: number; frames: string[] }
export interface Cell { sheet: number; animation: string; facing: string; frame: number; metasprite: string; x: number; y: number; w: number; h: number; origin: [number, number] }
export interface Sheet { file: string; guide: string; palette: string | null; width: number; height: number }

/** Composed frame: per pixel the colour (0 = none) and the chunk that shows it / the topmost chunk covering it (-1). */
export interface Composed { w: number; h: number; colour: Uint8Array; shown: Int16Array; cover: Int16Array }

const SPRITE_LINE = /^sprite2? (\S+?)!?$/;
/** Frames in one row at most; a longer facing wraps onto the next row. */
export const WRAP = 16;

const parse = (read: Read, path: string): any => { const b = read(path); return b ? JSON.parse(readText(b)) : undefined; };
const strip = (ref: string | null | undefined, folder: string): string | null => ref ? (ref.startsWith(folder) ? ref.slice(folder.length) : ref) : null;

/** The palette each of the owner's animations is drawn in: the owner's record first, then any record or equipment file naming it. */
function paletteOf(read: Read, list: (prefix: string) => string[], owner: string): { record: string | null; by: Map<string, string> } {
    const by = new Map<string, string>();
    const own = parse(read, `characters/records/${owner}.json`);
    const sources = [`characters/records/${owner}.json`, ...list('characters/records/'), ...list('equipment/')].filter(p => p.endsWith('.json'));
    for (const path of sources) {
        const v = parse(read, path);
        const palette = strip(v?.palette, 'palettes/sprites/');
        if (!palette || !v.animations || typeof v.animations !== 'object') continue;
        for (const a of Object.values(v.animations) as (string | null)[]) {
            const name = strip(a, 'animations/');
            if (name && name.startsWith(owner + '/') && !by.has(name)) by.set(name, palette);
        }
    }
    return { record: strip(own?.palette, 'palettes/sprites/'), by };
}

/** The owner's animations in play order: its record's slots first (stand, walk…), then the rest by name. */
export function rows(read: Read, list: (prefix: string) => string[], owner: string): { rows: Row[]; recordPalette: string | null } {
    const files = list(`animations/${owner}/`).filter(p => p.endsWith('.json') && !p.split('/').pop()!.startsWith('_'));
    const names = files.map(p => p.slice('animations/'.length, -'.json'.length));
    const record = parse(read, `characters/records/${owner}.json`);
    const first = (Object.values(record?.animations ?? {}) as (string | null)[]).map(a => strip(a, 'animations/')).filter((a): a is string => !!a && names.includes(a));
    const order = [...new Set([...first, ...names.sort()])];
    const { record: recordPalette, by } = paletteOf(read, list, owner);
    const out: Row[] = [];
    for (const animation of order) {
        const facings = parse(read, `animations/${animation}.json`)?.facings ?? {};
        for (const [facing, lines] of Object.entries(facings)) {
            if (!Array.isArray(lines)) continue;   // { same_as }: drawn where it is defined
            const frames = [...new Set(lines.map(l => SPRITE_LINE.exec(l)?.[1]).filter((m): m is string => !!m))];
            for (let i = 0; i < frames.length; i += WRAP)
                out.push({ animation, facing, palette: by.get(animation) ?? recordPalette, first: i, frames: frames.slice(i, i + WRAP) });
        }
    }
    return { rows: out, recordPalette };
}

/**
 * Blocks someone else draws: every block of a metasprite that is neither in the owner's folder nor played by the
 * owner. (The tree's `shared/` folder is wider: it also holds the owner's own frames another folder's script plays.)
 */
export function foreignBlocks(read: Read, list: (prefix: string) => string[], owner: string, played: Set<string>): Set<string> {
    const out = new Set<string>();
    for (const path of list('sprites/metasprites/')) {
        const name = path.slice('sprites/metasprites/'.length, -'.json'.length);
        if (!path.endsWith('.json') || name.startsWith(owner + '/') || played.has(name) || name.split('/').pop()!.startsWith('_')) continue;
        for (const c of parse(read, path)?.chunks ?? []) out.add(`${c.size}:${c.block}`);
    }
    return out;
}

/** A block's colour numbers (grey indexed PNG; an RGB save is read back by its grey level). */
export function blockPixels(png: Uint8Array): Uint8Array {
    const img = decodePng(png);
    if (img.indices) return Uint8Array.from(img.indices as Uint8Array, v => v & 15);
    return Uint8Array.from({ length: img.width * img.height }, (_, i) => img.rgba[i * 4 + 3] < 128 ? 0 : Math.round(img.rgba[i * 4] / 17) & 15);
}

export function frame(read: Read, foreign: Set<string>, name: string): Frame {
    const v = parse(read, `sprites/metasprites/${name}.json`);
    if (!v) throw new Error(`no metasprite ${name} (sprites/metasprites/${name}.json)`);
    const chunks: Chunk[] = v.chunks.map((c: any) => {
        const file = `sprites/blocks_${c.size}/${c.block}.png`;
        const png = read(file);
        return { block: c.block, file, size: c.size, x: c.x, y: c.y, flipX: !!c.flip_x, flipY: !!c.flip_y,
            shared: foreign.has(`${c.size}:${c.block}`), pixels: png ? blockPixels(png) : null };
    });
    let x0 = 0, y0 = 0, x1 = 1, y1 = 1;   // the origin is always inside the frame
    for (const c of chunks) { x0 = Math.min(x0, c.x); y0 = Math.min(y0, c.y); x1 = Math.max(x1, c.x + c.size); y1 = Math.max(y1, c.y + c.size); }
    const b = v.bounds;
    if (b) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
    // Back to front, as the game draws them (maps/sprites.ts composeSprite).
    const order = v.chunks.map((c: any, i: number) => ({ p: c.priority ?? 0, i })).sort((a: any, b: any) => a.p - b.p || b.i - a.i).map((o: any) => o.i);
    return { name, chunks, order, bounds: b, x0, y0, x1, y1 };
}

/** Pixel (x, y) of a chunk's block, in block coordinates. */
export const blockXY = (c: Chunk, x: number, y: number): number => (c.flipY ? c.size - 1 - y : y) * c.size + (c.flipX ? c.size - 1 - x : x);

/** Compose a frame into a w×h box whose origin is at (ox, oy). */
export function compose(f: Frame, w: number, h: number, ox: number, oy: number): Composed {
    const colour = new Uint8Array(w * h), shown = new Int16Array(w * h).fill(-1), cover = new Int16Array(w * h).fill(-1);
    for (const i of f.order) {
        const c = f.chunks[i];
        for (let y = 0; y < c.size; y++) for (let x = 0; x < c.size; x++) {
            const at = (oy + c.y + y) * w + ox + c.x + x;
            cover[at] = i;
            const v = c.pixels ? c.pixels[blockXY(c, x, y)] : 0;
            if (v) { colour[at] = v; shown[at] = i; }
        }
    }
    return { w, h, colour, shown, cover };
}

/**
 * Place every row's frames. One cell size per animation (the union of its frames around one origin), so every frame
 * of an animation stands on the same feet; a 1-pixel gutter around each cell carries the guide's grid line.
 * Cells are read back by position from skin.json, so any packing imports the same way.
 * `sheet`: all rows on one image (the default); `animations`: one image per animation.
 */
export function place(all: Row[], frames: Map<string, Frame>, layout: Layout, owner: string, recordPalette: string | null): { sheets: Sheet[]; cells: Cell[] } {
    const sheets: Sheet[] = [], cells: Cell[] = [];
    const extent = new Map<string, { x0: number; y0: number; x1: number; y1: number }>();
    for (const r of all) {
        const e = extent.get(r.animation) ?? { x0: 0, y0: 0, x1: 1, y1: 1 };
        for (const m of r.frames) { const f = frames.get(m)!; e.x0 = Math.min(e.x0, f.x0); e.y0 = Math.min(e.y0, f.y0); e.x1 = Math.max(e.x1, f.x1); e.y1 = Math.max(e.y1, f.y1); }
        extent.set(r.animation, e);
    }
    // Facings of one animation share a line while it holds at most WRAP frames, as on a classic sheet (one line per
    // pose, the directions side by side); the next animation starts a new line.
    let sheet = -1, y = 1, line = { animation: '', used: 0, h: 0 };
    for (const r of all) {
        const key = (layout === 'sheet' ? owner : r.animation).replace(/\//g, '_');
        if (sheet < 0 || sheets[sheet].file !== `${key}.png`) {
            sheets.push({ file: `${key}.png`, guide: `${key}.guide.png`, palette: layout === 'sheet' ? (recordPalette ?? r.palette) : r.palette, width: 1, height: 1 });
            sheet = sheets.length - 1; y = 1; line = { animation: '', used: 0, h: 0 };
        }
        const e = extent.get(r.animation)!, w = e.x1 - e.x0, h = e.y1 - e.y0;
        if (line.animation !== r.animation || line.used + r.frames.length > WRAP) { y += line.h; line = { animation: r.animation, used: 0, h: h + 1 }; }
        const x0 = 1 + line.used * (w + 1);
        r.frames.forEach((m, i) => cells.push({ sheet, animation: r.animation, facing: r.facing, frame: r.first + i, metasprite: m, x: x0 + i * (w + 1), y, w, h, origin: [-e.x0, -e.y0] }));
        line.used += r.frames.length;
        const s = sheets[sheet];
        s.width = Math.max(s.width, 1 + line.used * (w + 1));
        s.height = y + line.h;
    }
    return { sheets, cells };
}
