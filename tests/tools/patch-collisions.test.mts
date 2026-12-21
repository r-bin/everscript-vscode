// The patch collision finder (tools/patch-collisions) and the BPS reader (src/platform/bps.ts): two patches
// that change different bytes do not collide; different values, a byte written back clean by an IPS record,
// and the same value each come out as their own kind; the checksum is set apart. No ROM: synthetic bytes.
// Run: node tests/tools/patch-collisions.test.mts
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { busOf, findCollisions } from '../../tools/patch-collisions/collisions.mts';
import type { AppliedPatch } from '../../tools/patch-collisions/collisions.mts';

const require = createRequire(import.meta.url);
const { applyBps, applyIps, crc32, ipsDiff, readIps } = require('../../dist/platform') as typeof import('../../src/platform/index.ts');

let x = 7;
const rnd = () => (x = (x * 1103515245 + 12345) >>> 0) >>> 24;
const clean = Uint8Array.from({ length: 0x20000 }, rnd);
// A HiROM header at $FFC0 with a matching checksum pair, so the map and the checksum bytes are known.
clean.set([...'TEST ROM'].map((c) => c.charCodeAt(0)), 0xffc0);
clean.fill(0x20, 0xffc8, 0xffd5);
clean[0xffd5] = 0x21;
clean.set([0x34, 0x12, 0xcb, 0xed], 0xffdc);

const edit = (writes: Array<[number, number[]]>) => {
    const t = clean.slice();
    for (const [at, bytes] of writes) t.set(bytes, at);
    return t;
};
const asIps = (name: string, target: Uint8Array): AppliedPatch => {
    const ips = ipsDiff(clean, target);
    return { name, image: applyIps(clean, ips), writes: readIps(ips).records.map((r) => [r.at, r.at + r.bytes.length]) };
};
const asDiff = (name: string, image: Uint8Array): AppliedPatch => ({ name, image, writes: null });
const flip = (at: number) => clean[at] ^ 0xff;

// Apart: no collision.
let r = findCollisions(clean, [asDiff('a', edit([[0x100, [flip(0x100)]]])), asDiff('b', edit([[0x200, [flip(0x200)]]]))]);
assert.deepStrictEqual(r.collisions, [], 'different bytes do not collide');
assert.strictEqual(r.map, 'hirom');

// Different values over a run: one conflict, with each patch's bytes.
r = findCollisions(clean, [
    asDiff('a', edit([[0x300, [1, 2, 3, 4]]])),
    asDiff('b', edit([[0x302, [9, 9, 9, 9]]])),
]);
const conflict = r.collisions.filter((c) => c.kind === 'conflict');
assert.strictEqual(conflict.length, 1);
assert.strictEqual(conflict[0].at, 0x302);
assert.strictEqual(conflict[0].length, 2);
assert.deepStrictEqual(conflict[0].patches.map((p) => p.bytes), [[3, 4], [9, 9]]);

// A same-value byte inside a conflict does not split it: one run, the worst kind.
r = findCollisions(clean, [asDiff('a', edit([[0x380, [1, 7, 3]]])), asDiff('b', edit([[0x380, [2, 7, 4]]]))]);
assert.deepStrictEqual(r.collisions.map((c) => [c.kind, c.at, c.length]), [['conflict', 0x380, 3]]);

// Same value: 'same', not a conflict.
r = findCollisions(clean, [asDiff('a', edit([[0x400, [flip(0x400)]]])), asDiff('b', edit([[0x400, [flip(0x400)]]]))]);
assert.deepStrictEqual(r.collisions.map((c) => c.kind), ['same']);

// An IPS record that spans a byte another patch changes writes the clean value back: 'revert'.
// ipsDiff joins changes fewer than 5 bytes apart into one record, so $501 is inside a's record.
const a = asIps('a.ips', edit([[0x500, [flip(0x500)]], [0x503, [flip(0x503)]]]));
assert.ok(a.writes!.some(([s, e]) => s <= 0x501 && e > 0x501), 'the record covers $501');
r = findCollisions(clean, [a, asDiff('b', edit([[0x501, [flip(0x501)]]]))]);
assert.deepStrictEqual(r.collisions.map((c) => [c.kind, c.at]), [['revert', 0x501]]);

// Both fix the checksum: set apart as 'checksum'.
r = findCollisions(clean, [asDiff('a', edit([[0xffdc, [0, 0, 0xff, 0xff]]])), asDiff('b', edit([[0xffdc, [1, 0, 0xfe, 0xff]]]))]);
assert.ok(r.collisions.length > 0 && r.collisions.every((c) => c.kind === 'checksum'));

// Grown ROMs: both put code in the same new space.
const grown = (v: number) => { const t = new Uint8Array(0x30000); t.set(clean); t.fill(v, 0x20000, 0x20010); return t; };
r = findCollisions(clean, [asDiff('a', grown(0xea)), asDiff('b', grown(0x60))]);
assert.deepStrictEqual(r.collisions.map((c) => [c.kind, c.at, c.length]), [['conflict', 0x20000, 0x10]]);

assert.strictEqual(busOf(0x1384d9, 'hirom'), 0xd384d9);
assert.strictEqual(busOf(0x8000, 'lorom'), 0x818000);
assert.strictEqual(busOf(0x400000, 'exhirom'), 0x400000);

// BPS: a hand-built patch (SourceRead, TargetRead, TargetCopy run, SourceCopy back) gives its target back.
const num = (v: number) => { const o: number[] = []; for (;;) { const b = v & 0x7f; v = Math.floor(v / 128); if (!v) { o.push(b | 0x80); return o; } o.push(b); v--; } };
const src = clean.subarray(0, 64);
const target = new Uint8Array(64);
target.set(src.subarray(0, 16), 0);                // SourceRead 16
target.set([1, 2, 3, 4], 16);                      // TargetRead 4
target.set([1, 2, 3, 4, 1, 2, 3, 4], 20);          // TargetCopy 8 from 16
target.set(src.subarray(0, 36), 28);               // SourceCopy 36 from 0
const body = [
    ...'BPS1'.split('').map((c) => c.charCodeAt(0)), ...num(64), ...num(64), ...num(0),
    ...num((15 << 2) | 0), ...num((3 << 2) | 1), 1, 2, 3, 4,
    ...num((7 << 2) | 3), ...num(16 * 2),
    ...num((35 << 2) | 2), ...num(0),
];
const le = (v: number) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, v >>> 24];
const withCrcs = [...body, ...le(crc32(src)), ...le(crc32(target))];
const bps = Uint8Array.from([...withCrcs, ...le(crc32(withCrcs))]);
assert.deepStrictEqual(applyBps(src, bps), target, 'BPS round trip');
assert.throws(() => applyBps(clean.subarray(1, 65), bps), /another ROM/);

console.log('patch-collisions: ok');

// --autocorrect: B's code sits where A's does, past the clean ROM's end. B moves a whole bank up; its hook
// (JSL), its pointer (dl) and its data bank set-up (LDA #bank : PHA : PLB) follow; its JSR inside the bank stays.
{
    const { autocorrect } = await import('../../tools/patch-collisions/relocate.mts');
    const { mergePatches } = await import('../../tools/patch-collisions/collisions.mts');
    const grow = (code: number[], hookAt: number, hook: number[]) => {
        const t = new Uint8Array(0x20000 + 0x100);
        t.set(clean);
        t.set(code, 0x20000);
        t.set(hook, hookAt);
        return t;
    };
    const A = asDiff('a', grow([0xea, 0xea, 0x6b], 0x1000, [0x22, 0x00, 0x00, 0xc2]));
    const bCode = [0xa9, 0xc2, 0x48, 0xab, 0x20, 0x20, 0x00, 0x6b, 0x04, 0x00, 0xc2];
    const B = asDiff('b', grow(bCode, 0x2000, [0x22, 0x00, 0x00, 0xc2]));
    assert.ok(findCollisions(clean, [A, B]).collisions.some((c) => c.kind === 'conflict'), 'they collide first');
    const fix = autocorrect(clean, [A, B], 'hirom', []);
    assert.deepStrictEqual(fix.stuck, []);
    assert.strictEqual(fix.moves.length, 1);
    assert.deepStrictEqual([fix.moves[0].patch, fix.moves[0].from, fix.moves[0].to], ['b', 0x20000, 0x30000]);
    const b = fix.patches[1].image;
    assert.deepStrictEqual([...b.subarray(0x2000, 0x2004)], [0x22, 0x00, 0x00, 0xc3], 'the hook follows');
    assert.deepStrictEqual([...b.subarray(0x30000, 0x3000b)], [0xa9, 0xc3, 0x48, 0xab, 0x20, 0x20, 0x00, 0x6b, 0x04, 0x00, 0xc3],
        'bank set-up and pointer follow, JSR stays');
    assert.ok(b.subarray(0x20000, 0x20100).every((v) => v === 0), 'the old place is empty');
    assert.deepStrictEqual(findCollisions(clean, fix.patches).collisions.filter((c) => c.kind !== 'same'), [], 'no collision left');
    const merged = mergePatches(clean, fix.patches);
    assert.deepStrictEqual([...merged.subarray(0x20000, 0x20003)], [0xea, 0xea, 0x6b], "A's code stays");
    assert.strictEqual(merged[0x30001], 0xc3);

    // A collision in the game's own memory does not move.
    const inGame = autocorrect(clean, [asDiff('a', edit([[0x600, [1]]])), asDiff('b', edit([[0x600, [2]]]))], 'hirom', []);
    assert.strictEqual(inGame.moves.length, 0);
    assert.strictEqual(inGame.stuck.length, 1);
}

// The checksum writer gives a pair the header reader accepts.
{
    const { writeChecksum, readHeader } = require('../../dist/platform');
    const rom = clean.slice();
    rom.set([0, 0, 0, 0], 0xffdc);
    writeChecksum(rom, 0xffdc);
    assert.ok(readHeader(rom).checksumPairOk);
}

console.log('patch-collisions autocorrect: ok');
