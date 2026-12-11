// Skins (docs/open-evermore/skins.md, the `character-skins` skill): an owner's frames out of an exploded tree as editable sheets with their
// boundaries, and the painted sheets back into the tree's sprite blocks.
//   export  tree → <owner>.png (indexed, the palette's colour 0 as an opaque background), <owner>.guide.png (the
//           boundaries: cells, the paintable area, every block, the culling box, the origin), <owner>.preview.png
//           (both flattened, to look at), skin.json, README.md
//   import  painted sheets + skin.json → the blocks that changed, written into the tree; nothing else changes
// The rule a pixel follows on import: a changed pixel goes to the block that shows it (else the topmost block covering
// it; outside every block it is dropped and counted). An unchanged copy of a block never undoes an edit made in
// another frame; two different edits of one block pixel are a conflict (the first in sheet order wins).
import { createRequire } from 'node:module';
import { json, readText } from '../open-evermore/tree.mts';
import { blockXY, compose, foreignBlocks, frame, place, rows } from './layout.mts';
import type { Cell, Frame, Layout, Read, Sheet } from './layout.mts';

const require = createRequire(import.meta.url);
const { decodePng, encodePng, encodeIndexedPng } = require('../../dist/platform/png');

export const FORMAT = 'open-evermore/skin';
const GREY = Array.from({ length: 16 }, (_, i) => [i * 17, i * 17, i * 17]);   // as the sprite_blocks kind writes blocks
const BLOCK_ALPHA = [0, ...Array(15).fill(255)];
/** Guide colours (RGBA). */
export const GUIDE = {
    grid: [96, 96, 96, 255], outside: [0, 0, 0, 120], block16: [0, 200, 0, 255], block8: [230, 220, 0, 255],
    shared: [255, 64, 255, 255], bounds: [0, 224, 255, 255], origin: [255, 32, 32, 255],
} as const;

export interface SkinJson { format: string; version: number; owner: string; layout: Layout; sheets: Sheet[]; cells: Cell[] }
export interface ImportReport {
    blocks: string[]; shared: string[]; pixels: number; conflicts: { block: string; cell: string }[];
    dropped: { cell: string; pixels: number }[]; approximated: number; aliases: string[]; palettes: string[]; files: Map<string, Uint8Array>;
}

type Rgb = [number, number, number];
const rgbOf = (hex: string): Rgb => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const hexOf = (c: number[]): string => '#' + c.slice(0, 3).map(v => ((v >> 3) << 3).toString(16).padStart(2, '0')).join('');

/** A sprite palette's 16 colours from the tree (`<name>.json`, or the 128×8 stripe `<name>.png`); grey without one. */
export function paletteColours(read: Read, name: string | null): Rgb[] {
    const j = name ? read(`palettes/sprites/${name}.json`) : undefined;
    if (j) return JSON.parse(readText(j)).colours.map(rgbOf);
    const p = name ? read(`palettes/sprites/${name}.png`) : undefined;
    if (p) { const img = decodePng(p); return Array.from({ length: 16 }, (_, c) => Array.from(img.rgba.subarray(c * 32, c * 32 + 3)) as Rgb); }
    return GREY as Rgb[];
}

/** Rows, frames and placement for an owner: what export draws and import reads back. */
function build(read: Read, list: (prefix: string) => string[], owner: string, layout: Layout) {
    const r = rows(read, list, owner);
    if (!r.rows.length) throw new Error(`no animations play a metasprite under animations/${owner}/`);
    const played = new Set(r.rows.flatMap(row => row.frames)), foreign = foreignBlocks(read, list, owner, played);
    const frames = new Map<string, Frame>();
    for (const m of played) frames.set(m, frame(read, foreign, m));
    return { frames, ...place(r.rows, frames, layout, owner, r.recordPalette) };
}

/** The original colour numbers of one sheet, and per pixel which cell (−1: gutter) it belongs to. */
function drawSheet(sheet: Sheet, index: number, cells: Cell[], frames: Map<string, Frame>) {
    const px = new Uint8Array(sheet.width * sheet.height);
    for (const c of cells) {
        if (c.sheet !== index) continue;
        const k = compose(frames.get(c.metasprite)!, c.w, c.h, c.origin[0], c.origin[1]);
        for (let y = 0; y < c.h; y++) px.set(k.colour.subarray(y * c.w, (y + 1) * c.w), (c.y + y) * sheet.width + c.x);
    }
    return px;
}

function drawGuide(sheet: Sheet, index: number, cells: Cell[], frames: Map<string, Frame>): Uint8Array {
    const W = sheet.width, rgba = new Uint8Array(W * sheet.height * 4);
    const put = (x: number, y: number, c: readonly number[]) => { if (x >= 0 && y >= 0 && x < W && y < sheet.height) rgba.set(c, (y * W + x) * 4); };
    const box = (x: number, y: number, w: number, h: number, c: readonly number[]) => {
        for (let i = 0; i < w; i++) { put(x + i, y, c); put(x + i, y + h - 1, c); }
        for (let i = 0; i < h; i++) { put(x, y + i, c); put(x + w - 1, y + i, c); }
    };
    for (const c of cells) {
        if (c.sheet !== index) continue;
        const f = frames.get(c.metasprite)!, k = compose(f, c.w, c.h, c.origin[0], c.origin[1]);
        box(c.x - 1, c.y - 1, c.w + 2, c.h + 2, GUIDE.grid);
        for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) if (k.cover[y * c.w + x] < 0) put(c.x + x, c.y + y, GUIDE.outside);
        const ox = c.x + c.origin[0], oy = c.y + c.origin[1];
        for (const i of f.order) {
            const b = f.chunks[i];
            box(ox + b.x, oy + b.y, b.size, b.size, b.shared ? GUIDE.shared : b.size === 16 ? GUIDE.block16 : GUIDE.block8);
        }
        if (f.bounds) box(ox + f.bounds.x, oy + f.bounds.y, f.bounds.w, f.bounds.h, GUIDE.bounds);
        for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) put(ox + dx, oy + dy, GUIDE.origin);
    }
    return rgba;
}

/** The sheet with its guide laid over it: to look at, never read back. */
function preview(sheet: Sheet, px: Uint8Array, colours: Rgb[], guide: Uint8Array): Uint8Array {
    const out = new Uint8Array(px.length * 4);
    for (let i = 0; i < px.length; i++) {
        const a = guide[i * 4 + 3] / 255, c = colours[px[i]];
        for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.round(c[k] * (1 - a) + guide[i * 4 + k] * a);
        out[i * 4 + 3] = 255;
    }
    return new Uint8Array(encodePng(sheet.width, sheet.height, out));
}

/** Export: every file of the skin folder, by name. */
export function exportSkin(read: Read, list: (prefix: string) => string[], owner: string, layout: Layout = 'sheet'): Map<string, Uint8Array> {
    const { frames, sheets, cells } = build(read, list, owner, layout);
    const out = new Map<string, Uint8Array>();
    sheets.forEach((s, i) => {
        const px = drawSheet(s, i, cells, frames), colours = paletteColours(read, s.palette), guide = drawGuide(s, i, cells, frames);
        // Opaque: colour 0 is the background a sprite never shows, as on a classic sprite sheet.
        out.set(s.file, new Uint8Array(encodeIndexedPng(s.width, s.height, px, colours)));
        out.set(s.guide, new Uint8Array(encodePng(s.width, s.height, guide)));
        out.set(s.file.replace(/\.png$/, '.preview.png'), preview(s, px, colours, guide));
    });
    const skin: SkinJson = { format: FORMAT, version: 1, owner, layout, sheets, cells };
    out.set('skin.json', json(skin));
    out.set('README.md', new TextEncoder().encode(readme(owner, sheets, frames)));
    return out;
}

function readme(owner: string, sheets: Sheet[], frames: Map<string, Frame>): string {
    const shared = new Set([...frames.values()].flatMap(f => f.chunks.filter(c => c.shared).map(c => c.block)));
    return [`# Skin: ${owner}`, '',
        'Made by `open-evermore skin export` from your own ROM: do not share these images, share the tool. How to paint',
        'and import: docs/open-evermore/skins.md in the Everscript repository.', '',
        '- Paint the `.png` sheets; keep them 16 colours, indexed (or RGB with only the sheet\'s colours). Colour 0 (the',
        '  background) is transparent in the game. Keep every frame where it is: `skin.json` says which pixel is which.',
        '- Lay the `.guide.png` of the same name over it as a layer; do not paint it. Grey: cells. Dark: no block there,',
        '  so nothing painted there reaches the game. Green: 16×16 block, yellow: 8×8 block, magenta: a block other',
        '  characters draw too (changing it changes them). Cyan: the culling box. Red cross: the origin (the feet).',
        '- The `.preview.png` is both flattened, to look at; import never reads it.',
        `- ${sheets.length} sheet(s), ${frames.size} distinct frames, ${shared.size} blocks shared with other characters.`, ''].join('\n');
}

/** The painted image as colour numbers: indexed as is; RGB by exact colour (an unchanged pixel keeps its number), else nearest. */
function paintedIndices(png: Uint8Array, sheet: Sheet, colours: Rgb[], original: Uint8Array): { px: Uint8Array; approximated: number; plte: number[][] | null } {
    const img = decodePng(png);
    if (img.width !== sheet.width || img.height !== sheet.height) throw new Error(`${sheet.file}: ${img.width}×${img.height}, exported ${sheet.width}×${sheet.height}; frames must stay where they are`);
    // Indexed with only the first 16 entries used (editors often save 256): the numbers are the colours.
    if (img.indices && (img.indices as Uint8Array).every((v: number) => v < 16)) return { px: Uint8Array.from(img.indices as Uint8Array), approximated: 0, plte: img.palette?.slice(0, 16) ?? null };
    let approximated = 0;
    const px = new Uint8Array(sheet.width * sheet.height);
    for (let i = 0; i < px.length; i++) {
        const [r, g, b, a] = img.rgba.subarray(i * 4, i * 4 + 4);
        if (a < 128) continue;
        const same = (c: Rgb) => c[0] === r && c[1] === g && c[2] === b;
        if (same(colours[original[i]])) { px[i] = original[i]; continue; }
        const exact = colours.findIndex(same);
        if (exact >= 0) { px[i] = exact; continue; }
        let best = 0, dist = Infinity;
        colours.forEach((c, k) => { const d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2; if (d < dist) { dist = d; best = k; } });
        px[i] = best; approximated++;
    }
    return { px, approximated, plte: null };
}

/**
 * Import: the painted sheets (`painted(file)`) against the tree as it is now. Returns the tree files to write (block
 * PNGs; with `palettes`, the palette JSON an indexed sheet recoloured) and what happened.
 */
export function importSkin(read: Read, list: (prefix: string) => string[], skin: SkinJson, painted: (file: string) => Uint8Array | undefined, palettes = false): ImportReport {
    if (skin.format !== FORMAT) throw new Error(`skin.json: format ${skin.format}, expected ${FORMAT}`);
    const { frames, sheets, cells } = build(read, list, skin.owner, skin.layout);
    const key = (c: Cell) => `${c.metasprite}@${c.x},${c.y}`;
    if (JSON.stringify(sheets) !== JSON.stringify(skin.sheets) || cells.map(key).join() !== skin.cells.map(key).join())
        throw new Error('the tree\'s frames no longer match skin.json (an animation or metasprite changed since export): export again and repaint');
    const report: ImportReport = { blocks: [], shared: [], pixels: 0, conflicts: [], dropped: [], approximated: 0, aliases: [], palettes: [], files: new Map() };
    const edits = new Map<string, { pixels: Uint8Array; set: Map<number, number>; shared: boolean; alias: boolean }>();
    sheets.forEach((s, si) => {
        const png = painted(s.file);
        if (!png) return;   // a sheet left out is unchanged
        const colours = paletteColours(read, s.palette), original = drawSheet(s, si, cells, frames);
        const { px, approximated, plte } = paintedIndices(png, s, colours, original);
        report.approximated += approximated;
        if (palettes && plte && s.palette && plte.some((c, i) => hexOf(c) !== hexOf(colours[i]))) {
            const path = `palettes/sprites/${s.palette}.json`, old = read(path);
            if (!old) throw new Error(`--palettes: ${s.palette} is not a JSON palette in this tree; edit its stripe instead`);
            const v = JSON.parse(readText(old));
            v.colours = colours.map((c, i) => hexOf(plte[i] ?? c));
            report.files.set(path, json(v)); report.palettes.push(s.palette);
        }
        for (const c of cells) {
            if (c.sheet !== si) continue;
            const f = frames.get(c.metasprite)!, k = compose(f, c.w, c.h, c.origin[0], c.origin[1]);
            let dropped = 0;
            for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) {
                const at = (c.y + y) * s.width + c.x + x, v = px[at] & 15;
                if (v === original[at]) continue;
                const who = k.shown[y * c.w + x] >= 0 ? k.shown[y * c.w + x] : k.cover[y * c.w + x];
                if (who < 0) { if (v) dropped++; continue; }
                const b = f.chunks[who];
                let e = edits.get(b.file);
                if (!e) edits.set(b.file, e = { pixels: b.pixels ?? new Uint8Array(b.size * b.size), set: new Map(), shared: b.shared, alias: !b.pixels });
                const i = blockXY(b, x - c.origin[0] - b.x, y - c.origin[1] - b.y), had = e.set.get(i);
                if (had === undefined) e.set.set(i, v);
                else if (had !== v) report.conflicts.push({ block: b.block, cell: `${c.metasprite} (${c.animation} ${c.facing} #${c.frame})` });
            }
            if (dropped) report.dropped.push({ cell: `${c.metasprite} (${c.animation} ${c.facing} #${c.frame})`, pixels: dropped });
        }
    });
    for (const [file, e] of edits) {
        const name = file.replace(/^sprites\/blocks_\d+\/|\.png$/g, '');
        if (e.alias) { report.aliases.push(name); continue; }   // its bytes are other blocks' (sprite-blocks.mts): not paintable here
        const next = Uint8Array.from(e.pixels);
        for (const [i, v] of e.set) next[i] = v;
        const changed = next.reduce((n, v, i) => n + (v !== e.pixels[i] ? 1 : 0), 0);
        if (!changed) continue;
        const size = Math.sqrt(next.length);
        report.files.set(file, new Uint8Array(encodeIndexedPng(size, size, next, GREY, BLOCK_ALPHA)));
        report.pixels += changed;
        (e.shared ? report.shared : report.blocks).push(name);
    }
    return report;
}
