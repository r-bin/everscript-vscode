// The Patcher panel's model and session (src/core/patcher): the same bytes twice are refused, names stay
// unique, off patches do not count, conflicts mark red cells, writing past the game's end grows the map by a
// whole MB in extension cells, Autocorrect clears a clash in extension memory, the checksum cell follows
// Fix checksum, and the merged ROM carries a valid checksum. No ROM: synthetic bytes.
// Run: node tests/tools/patcher-model.test.mts
import assert from 'node:assert';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { ipsDiff, readHeader } = require('../../dist/platform') as typeof import('../../src/platform/index.ts');
const { patcherView, buildMerged } = require('../../dist/core/patcher/model') as typeof import('../../src/core/patcher/model.ts');
const { CELL, CELLS_PER_ROW } = require('../../dist/core/patcher/cells') as typeof import('../../src/core/patcher/cells.ts');
const { PatcherSession } = require('../../dist/core/patcher/session') as typeof import('../../src/core/patcher/session.ts');

// A 1.5 MB HiROM with a header at $FFC0, so the map, the MB and the checksum cell are known.
const clean = new Uint8Array(0x180000);
for (let i = 0; i < clean.length; i++) clean[i] = (i * 7 + (i >> 9)) & 0xff;
clean.set([...'PATCHER TEST'].map((c) => c.charCodeAt(0)), 0xffc0);
clean.fill(0x20, 0xffcc, 0xffd5);
clean[0xffd5] = 0x21;
clean[0xffd7] = 0x0b;
clean.set([0x34, 0x12, 0xcb, 0xed], 0xffdc);

const ips = (writes: Array<[number, number[]]>, grow = 0) => {
    const t = new Uint8Array(clean.length + grow);
    t.set(clean);
    for (const [at, bytes] of writes) t.set(bytes, at);
    return ipsDiff(clean, t);
};
const flip = (at: number) => clean[at] ^ 0xff;

const s = new PatcherSession(clean);
const a = s.add('a.ips', ips([[0x1000, [flip(0x1000)]]]), null).added!;
assert.ok(a && !a.error, 'an IPS patch is added and applied');
assert.strictEqual(s.add('copy.ips', ips([[0x1000, [flip(0x1000)]]]), null).added, null, 'the same bytes twice are refused');
const b = s.add('a.ips', ips([[0x1000, [0x55 === flip(0x1000) ? 0x56 : 0x55]]]), null).added!;
assert.strictEqual(b.name, 'a (2).ips', 'a second file with the same name gets a unique one');
assert.strictEqual(s.add('notes.txt', new Uint8Array([1]), null).added, null, 'an unknown type is refused');

let v = patcherView(clean, 'test.sfc', s.entries, s.options);
assert.strictEqual(v.layout.bankBytes, 0x10000);
assert.strictEqual(v.layout.rows, 24, '1.5 MB: 24 banks, no extension');
assert.strictEqual(v.counts.conflict, 1);
assert.strictEqual(v.cells[(0x1000 / v.layout.cellBytes) | 0] & 7, CELL.conflict, 'the clash is a red cell');
assert.ok(v.blocked, 'export is blocked while a conflict is left');
assert.strictEqual(v.patches[0].clashes, 1);

// Off: the second patch no longer counts.
s.toggle(b.id, false);
v = patcherView(clean, 'test.sfc', s.entries, s.options);
assert.strictEqual(v.counts.conflict, 0);
assert.strictEqual(v.cells[(0x1000 / v.layout.cellBytes) | 0] & 7, CELL.written, 'a written byte is a green cell');
assert.strictEqual(v.blocked, null);
assert.strictEqual(v.checksum, 'fixed', 'Fix checksum is on by default');
const sumCell = (0xffdc / v.layout.cellBytes) | 0;
assert.strictEqual(v.cells[sumCell] & 7, CELL.checksum);
s.options = { ...s.options, fixChecksum: false };
assert.strictEqual(patcherView(clean, 'test.sfc', s.entries, s.options).cells[sumCell] & 7, CELL.stale, 'unfixed: the checksum cell is amber');
s.options = { ...s.options, fixChecksum: true };
s.remove(b.id);

// Two patches with different code at the same place past the game's end: the map grows to 2 MB, extension cells.
const code = (hook: number, bytes: number[]) => ips([[0x2000 + hook, [0x22, 0x00, 0x00, 0xd8]], [0x180000, bytes]], 0x100);
const c1 = s.add('c1.ips', code(0, [0xea, 0xea, 0x6b]), null).added!;
const c2 = s.add('c2.ips', code(0x10, [0xa9, 0x01, 0x6b]), null).added!;
v = patcherView(clean, 'test.sfc', s.entries, s.options);
assert.strictEqual(v.layout.shownBytes, 0x200000, 'past the end: shown up to the next whole MB');
assert.strictEqual(v.layout.cleanRows, 24);
const extCell = (0x180000 / v.layout.cellBytes) | 0;
assert.ok(v.cells[extCell] & CELL.ext, 'past the end is extension');
assert.strictEqual(v.cells[extCell] & 7, CELL.conflict);
assert.strictEqual(v.cells[extCell + CELLS_PER_ROW] & 7, CELL.clean, 'an untouched extension cell');

// Autocorrect: c2 moves a bank up; the clash is gone; the merged ROM's checksum is valid.
s.options = { ...s.options, autocorrect: true };
v = patcherView(clean, 'test.sfc', s.entries, s.options);
assert.strictEqual(v.counts.conflict, 0, 'Autocorrect clears the clash');
assert.strictEqual(v.patches.find((p) => p.id === c2.id)!.moves.length, 1);
assert.strictEqual(v.patches.find((p) => p.id === c1.id)!.moves.length, 0, 'the earlier patch stays');
assert.strictEqual(v.blocked, null);
const merged = buildMerged(clean, s.entries, s.options);
assert.strictEqual(merged.length, 0x200000, 'grown ROM padded to the size byte');
const h = readHeader(merged)!;
let sum = 0;
for (const x of merged) sum = (sum + x) & 0xffff;
assert.strictEqual(h.checksum, sum, 'checksum written');
assert.strictEqual((h.checksum ^ h.complement) & 0xffff, 0xffff);

// Reorder: c2 first, so c1 is the one that moves.
s.move(c2.id, 0);
assert.deepStrictEqual(s.entries.map((e) => e.name), ['c2.ips', 'a.ips', 'c1.ips']);
v = patcherView(clean, 'test.sfc', s.entries, s.options);
assert.strictEqual(v.patches.find((p) => p.id === c1.id)!.moves.length, 1);

// No ROM: rows without bytes, export blocked.
s.setRom(null);
v = patcherView(null, '', s.entries, s.options);
assert.strictEqual(v.rom, null);
assert.ok(v.blocked);
assert.deepStrictEqual(s.remembered(), [], 'dropped bytes without a path are not remembered');

console.log('patcher-model: ok');
