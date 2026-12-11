// Character skins (tools/skins, docs/open-evermore/skins.md) on a tiny made-up tree, no ROM: what export draws,
// and that import puts each painted pixel into the block that shows it (flips, priority, shared copies), refuses
// nothing it should keep and keeps nothing it should refuse.
// Run: node tests/tools/skins.test.mts   (npm run build:ts first)
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { json, readText } from '../../tools/open-evermore/tree.mts';
import { exportSkin, importSkin } from '../../tools/skins/skin.mts';
import type { SkinJson } from '../../tools/skins/skin.mts';

const require = createRequire(import.meta.url);
const { decodePng, encodePng, encodeIndexedPng } = require('../../dist/platform/png');

let passed = 0;
const test = (name: string, fn: () => void) => { fn(); passed++; console.log('  ✓ ' + name); };
console.log('\nCharacter skins:');

const GREY = Array.from({ length: 16 }, (_, i) => [i * 17, i * 17, i * 17]);
const block = (size: number, f: (x: number, y: number) => number) =>
    new Uint8Array(encodeIndexedPng(size, size, Uint8Array.from({ length: size * size }, (_, i) => f(i % size, (i / size) | 0)), GREY, [0, ...Array(15).fill(255)]));
// Colours 12 and 13 are the same green on purpose (the Boy's own palette has that): an RGB save must keep them apart.
const colours = ['#008080', ...Array.from({ length: 11 }, (_, i) => `#${(i * 20 + 16).toString(16)}0000`), '#08f808', '#08f808', '#202020', '#000000'];

function tree(): Map<string, Uint8Array> {
    const t = new Map<string, Uint8Array>();
    t.set('characters/records/hero.json', json({ palette: 'hero', animations: { stand: 'hero/stand' } }));
    t.set('palettes/sprites/hero.json', json({ format: 'open-evermore/palette', version: 1, colours }));
    t.set('animations/hero/stand.json', json({ facings: { north: ['sprite hero/stand_0', 'sleep 4!', 'sprite hero/stand_1!', 'loop'], south: { same_as: 'north' } } }));
    // Frame 0: the body (16×16) and, on top, a flipped 8×8 hand. Frame 1: the body alone.
    t.set('sprites/metasprites/hero/stand_0.json', json({ chunks: [
        { block: 'hero/body', size: 16, x: -8, y: -16 },
        { block: 'hero/hand', size: 8, x: 0, y: -8, priority: 1, flip_x: true },
    ], bounds: { x: -8, y: -16, w: 16, h: 16 } }));
    t.set('sprites/metasprites/hero/stand_1.json', json({ chunks: [{ block: 'hero/body', size: 16, x: -8, y: -16 }] }));
    t.set('sprites/metasprites/villain/pose.json', json({ chunks: [{ block: 'hero/hand', size: 8, x: 0, y: 0 }] }));   // someone else draws the hand
    t.set('sprites/blocks_16/hero/body.png', block(16, (x, y) => x === 8 && y === 8 ? 0 : (x + y) % 2 ? 3 : 12));   // one hole, under the hand
    t.set('sprites/blocks_8/hero/hand.png', block(8, (x) => x < 4 ? 5 : 0));   // left half filled, right half transparent
    return t;
}
const io = (t: Map<string, Uint8Array>) => ({
    read: (p: string) => t.get(p),
    list: (prefix: string) => [...t.keys()].filter(k => k.startsWith(prefix)).sort(),
});
const indices = (png: Uint8Array): Uint8Array => Uint8Array.from(decodePng(png).indices);
const repaint = (png: Uint8Array, edit: (px: Uint8Array, w: number) => void): Uint8Array => {
    const img = decodePng(png), px = Uint8Array.from(img.indices);
    edit(px, img.width);
    return new Uint8Array(encodeIndexedPng(img.width, img.height, px, img.palette));
};

const t = tree(), { read, list } = io(t);
const files = exportSkin(read, list, 'hero');
const skin: SkinJson = JSON.parse(readText(files.get('skin.json')!));
const c0 = skin.cells.find(c => c.metasprite === 'hero/stand_0')!, c1 = skin.cells.find(c => c.metasprite === 'hero/stand_1')!;
const W = skin.sheets[0].width;
/** Sheet position of frame-local (x, y) in cell c (the origin is the feet). */
const at = (c: typeof c0, x: number, y: number) => (c.y + c.origin[1] + y) * W + c.x + c.origin[0] + x;
const run = (sheet: Uint8Array, palettes = false) => importSkin(read, list, skin, (f) => f === 'hero.png' ? sheet : undefined, palettes);

test('export: one sheet, one cell per frame, same_as facings not repeated, the frames drawn as the game draws them', () => {
    assert.deepStrictEqual([...files.keys()].sort(), ['README.md', 'hero.guide.png', 'hero.png', 'hero.preview.png', 'skin.json']);
    assert.deepStrictEqual(skin.cells.map(c => `${c.facing}#${c.frame}`), ['north#0', 'north#1']);
    const px = indices(files.get('hero.png')!);
    assert.strictEqual(px[at(c0, 5, -1)], 5, 'the flipped hand: its filled left half lands on the right');
    assert.strictEqual(px[at(c0, 1, -1)], 12, 'where the hand is transparent the body shows through');
    assert.strictEqual(px[at(c1, 1, -1)], 12);
    assert.strictEqual(px[at(c1, 0, -1)], 3);
    assert.strictEqual(decodePng(files.get('hero.png')!).palette[0].join(), '0,128,128', 'colour 0 is the background, opaque');
});

test('guide: dark outside every block, a grid line in the gutter, the origin red', () => {
    const g = decodePng(files.get('hero.guide.png')!).rgba, px = (i: number) => Array.from(g.subarray(i * 4, i * 4 + 4)).join();
    assert.strictEqual(px(c0.y * W + c0.x - 1), '96,96,96,255');
    assert.strictEqual(px(at(c0, 0, 0)), '255,32,32,255');
    assert.strictEqual(px(at(c0, 5, 0)), '0,0,0,120', 'the feet row: no block');
});

test('import of an untouched sheet changes nothing, indexed or saved as RGB (the twin greens stay apart)', () => {
    assert.strictEqual(run(files.get('hero.png')!).files.size, 0);
    const img = decodePng(files.get('hero.png')!);
    const r = run(new Uint8Array(encodePng(img.width, img.height, img.rgba)));
    assert.strictEqual(r.files.size, 0);
    assert.strictEqual(r.approximated, 0);
});

test('a pixel painted in one frame reaches the block; the untouched copy in the other frame does not undo it', () => {
    const r = run(repaint(files.get('hero.png')!, px => { px[at(c1, -8, -16)] = 7; }));
    assert.deepStrictEqual(r.blocks, ['hero/body']);
    assert.strictEqual(r.pixels, 1);
    assert.strictEqual(indices(r.files.get('sprites/blocks_16/hero/body.png')!)[0], 7);
    assert.strictEqual(r.conflicts.length, 0);
});

test('a flipped block on top takes the pixel at its own (unflipped) place, and counts as shared', () => {
    const r = run(repaint(files.get('hero.png')!, px => { px[at(c0, 7, -8)] = 9; }));   // the hand's top-right pixel → its x 0
    assert.deepStrictEqual(r.shared, ['hero/hand']);
    assert.strictEqual(indices(r.files.get('sprites/blocks_8/hero/hand.png')!)[0], 9);
});

test('paint where nothing shows goes to the top block; a visible pixel, even under a transparent top, to the block showing it', () => {
    let r = run(repaint(files.get('hero.png')!, px => { px[at(c0, 0, -8)] = 4; }));   // hand x 7 and the body's hole: both transparent
    assert.deepStrictEqual([...r.files.keys()], ['sprites/blocks_8/hero/hand.png']);
    assert.strictEqual(indices(r.files.get('sprites/blocks_8/hero/hand.png')!)[7], 4);
    r = run(repaint(files.get('hero.png')!, px => { px[at(c0, 2, -8)] = 0; }));
    assert.strictEqual(indices(r.files.get('sprites/blocks_16/hero/body.png')!)[8 * 16 + 10], 0);
});

test('one block pixel painted two ways is a conflict; paint outside every block is dropped', () => {
    const r = run(repaint(files.get('hero.png')!, px => { px[at(c0, -8, -16)] = 7; px[at(c1, -8, -16)] = 8; px[at(c1, 5, 0)] = 15; }));
    assert.strictEqual(r.conflicts.length, 1);
    assert.strictEqual(indices(r.files.get('sprites/blocks_16/hero/body.png')!)[0], 7, 'the first in sheet order wins');
    assert.deepStrictEqual(r.dropped.map(d => d.pixels), [1]);
});

test('--palettes: a recoloured indexed sheet writes the palette, as SNES colours', () => {
    const img = decodePng(files.get('hero.png')!);
    const plte = img.palette.map((c: number[], i: number) => i === 3 ? [255, 7, 1] : c);
    const r = run(new Uint8Array(encodeIndexedPng(img.width, img.height, img.indices, plte)), true);
    assert.deepStrictEqual(r.palettes, ['hero']);
    assert.strictEqual(JSON.parse(readText(r.files.get('palettes/sprites/hero.json')!)).colours[3], '#f80000');
    assert.strictEqual(run(new Uint8Array(encodeIndexedPng(img.width, img.height, img.indices, plte))).files.size, 0, 'not without --palettes');
});

test('a tree whose frames changed since export is refused, not imported into the wrong blocks', () => {
    const t2 = tree();
    t2.set('sprites/metasprites/hero/stand_1.json', json({ chunks: [{ block: 'hero/body', size: 16, x: -4, y: -20 }] }));
    const { read: r2, list: l2 } = io(t2);
    assert.throws(() => importSkin(r2, l2, skin, () => files.get('hero.png')), /no longer match/);
});

console.log(`\n${passed} passed`);
