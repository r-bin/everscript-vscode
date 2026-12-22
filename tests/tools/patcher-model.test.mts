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
const { inspectCell } = require('../../dist/core/patcher/inspect') as typeof import('../../src/core/patcher/inspect.ts');
const { CELL, CELLS_PER_ROW } = require('../../dist/core/patcher/cells') as typeof import('../../src/core/patcher/cells.ts');
const { PatcherSession } = require('../../dist/core/patcher/session') as typeof import('../../src/core/patcher/session.ts');
const { RegionIndex } = require('../../dist/core/patcher/annotate') as typeof import('../../src/core/patcher/annotate.ts');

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

// Colors: each listed patch its own; hooks: c1's JSL at $2000 lands in its code past the end.
assert.strictEqual(new Set(s.entries.map((e) => e.color)).size, s.entries.length, 'every patch its own color');
s.options = { ...s.options, autocorrect: false };
v = patcherView(clean, 'test.sfc', s.entries, s.options);
const c1Row = v.patches.find((p) => p.id === c1.id)!;
assert.deepStrictEqual(c1Row.hooks.map((h) => [h.op, h.at, h.target, h.broken]), [['JSL', 0x2000, 0x180000, false]], 'a JSL into the extension is a hook');
assert.strictEqual(v.own1[extCell] - 1, s.entries.find((e) => e.id === c2.id)!.color, 'a cell takes its first patch\'s color');
assert.ok(v.own2[extCell] > 0, 'a clashing cell carries the second color too');

// A hook into extension memory nobody fills: broken.
const lone = new PatcherSession(clean);
lone.add('lone.ips', ips([[0x3000, [0x5c, 0x00, 0x10, 0xd8]]], 0x2000), null);
const loneRow = patcherView(clean, 'test.sfc', lone.entries, lone.options).patches[0];
assert.deepStrictEqual(loneRow.hooks.map((h) => [h.op, h.broken]), [['JML', true]], 'a jump into empty space is broken');

// Fill past the end (an IPS growing the ROM with $00 records) is not the patch's: no clash with another's code there.
const fill = new PatcherSession(clean);
fill.add('grow.ips', ips([[0x4000, [flip(0x4000)]]], 0x80000), null);
fill.add('code.ips', ips([[0x180000, [0xea, 0xea, 0x6b]]], 0x100), null);
v = patcherView(clean, 'test.sfc', fill.entries, fill.options);
assert.strictEqual(v.counts.conflict + v.counts.revert, 0, 'growth fill past the end does not clash');
assert.strictEqual(v.patches[0].bytes, 1, 'growth fill is not counted as written');
assert.strictEqual(v.patches[0].removedFill, 0x80000, 'the $00 records growing the ROM are taken out of the patch');
assert.strictEqual(fill.entries[0].applied!.image.length, clean.length, 'its image ends at its last own byte');
assert.strictEqual(buildMerged(clean, fill.entries, { autocorrect: false, fixChecksum: false }).length, 0x200000, 'a grown ROM is padded to a real size without Fix Checksum too');

// What a patch changes, named by the game's annotator; collisions say where.
const index = new RegionIndex({
    regions: [{ s: 0x1000, e: 0x2000, kind: 'Strings', name: 'Strings' }, { s: 0, e: 0x10000, kind: 'Tables', name: 'Big table' }],
    detail: (o, r) => (r.kind === 'Strings' ? `String #${o >> 4}` : null),
}, clean.length);
const named = new PatcherSession(clean);
named.add('x.ips', ips([[0x1000, [flip(0x1000)]], [0x5000, [flip(0x5000)]]]), null);
named.add('y.ips', ips([[0x1000, [flip(0x1000) ^ 1]]]), null);
v = patcherView(clean, 'test.sfc', named.entries, named.options, index);
assert.deepStrictEqual(v.patches[0].touches.map((t) => [t.kind, t.bytes, t.items]), [['Strings', 1, ['String #256']], ['Tables', 1, ['Big table']]],
    'the smaller region wins, a string is named by its detail');
assert.strictEqual(v.collisions[0].where, 'String #256 · Strings');
assert.strictEqual(v.counts.gameConflicts, 1);
assert.strictEqual(v.counts.extConflicts, 0);
assert.strictEqual(v.collisions[0].isExt, false);
assert.strictEqual(v.collisions[0].patches[0].order, 1);
assert.strictEqual(v.collisions[0].patches[0].color, named.entries[0].color);
assert.ok(v.cellRegion.length > 0 && v.regionKinds.includes('Strings'), 'RLE cell regions populated');
assert.strictEqual(v.checksumCell, (0xffdc / v.layout.cellBytes) | 0, 'checksumCell exposed separately');

// inspectCell: returns clean vs patch bytes, conflict kind, region name, and hooks.
const insp = inspectCell(clean, named.entries, named.options, v.collisions[0].first, index)!;
assert.ok(insp);
assert.strictEqual(insp.regionKind, 'Strings');
assert.strictEqual(insp.runs.length, 1);
assert.strictEqual(insp.runs[0].kind, 'conflict');
assert.strictEqual(insp.runs[0].clean.length, 1);
assert.strictEqual(insp.runs[0].patches.length, 2);
assert.strictEqual(insp.runs[0].where, 'String #256 · Strings');

// Solo, setAllEnabled, clear, and Autocorrect rewriteList.
const soloSess = new PatcherSession(clean);
const s1 = soloSess.add('s1.ips', code(0, [0xea, 0xea, 0x6b]), null).added!;
const s2 = soloSess.add('s2.ips', code(0x10, [0xa9, 0x01, 0x6b]), null).added!;
const s3 = soloSess.add('s3.ips', ips([[0x5000, [flip(0x5000)]]]), null).added!;
soloSess.toggle(s3.id, false);
soloSess.solo(s2.id);
assert.strictEqual(soloSess.soloId, s2.id);
assert.deepStrictEqual(soloSess.entries.map((e) => e.enabled), [false, true, false], 'solo enables only target');
soloSess.solo(s2.id);
assert.strictEqual(soloSess.soloId, null);
assert.deepStrictEqual(soloSess.entries.map((e) => e.enabled), [true, true, false], 'unsolo restores prior states');

soloSess.options = { autocorrect: true, fixChecksum: true };
const autoView = patcherView(clean, 'test.sfc', soloSess.entries, soloSess.options);
assert.ok(autoView.patches.find((p) => p.id === s2.id)!.moves[0].rewriteList.length >= 1, 'moves expose rewriteList');
const hookInsp = inspectCell(clean, soloSess.entries, soloSess.options, (0x2000 / autoView.layout.cellBytes) | 0)!;
assert.ok(hookInsp.hooks.some((h) => h.direction === 'out' && h.op === 'JSL' && !h.broken), 'inspectCell reports outgoing hooks');
const extTargetCell = (0x190000 / autoView.layout.cellBytes) | 0;
const inInsp = inspectCell(clean, soloSess.entries, soloSess.options, extTargetCell)!;
assert.ok(inInsp.hooks.some((h) => h.direction === 'in' && h.patchId === s2.id), 'inspectCell reports incoming hooks after Autocorrect');

soloSess.setAllEnabled(false);
assert.deepStrictEqual(soloSess.entries.map((e) => e.enabled), [false, false, false]);
soloSess.setAllEnabled(true);
assert.deepStrictEqual(soloSess.entries.map((e) => e.enabled), [true, true, true]);
soloSess.clear();
assert.strictEqual(soloSess.entries.length, 0);
void s1;

// No ROM: rows without bytes, export blocked.
s.setRom(null);
v = patcherView(null, '', s.entries, s.options);
assert.strictEqual(v.rom, null);
assert.ok(v.blocked);
assert.deepStrictEqual(s.remembered(), [], 'dropped bytes without a path are not remembered');

// Extension block segmentation, suspiciousness, trimmed hooks, and content/compression classifiers.
const { analyzeGameHunk, classifyExtensionBlock } = require('../../dist/core/patcher/classify') as typeof import('../../src/core/patcher/classify.ts');
const { findEvermorePointers, classifyEvermoreBlock } = require('../../dist/games/evermore/rom/patch-detect') as typeof import('../../src/games/evermore/rom/patch-detect.ts');

// Clean ROM has opcode $22 (JSL) at $002000; patch writes ONLY the 3 operand bytes ($00,$00,$D8) -> trimmed hook!
const cleanHook = new Uint8Array(clean);
cleanHook[0x2000] = 0x22; cleanHook[0x2001] = 0x10; cleanHook[0x2002] = 0x20; cleanHook[0x2003] = 0xc0;
const trimSess = new PatcherSession(cleanHook);
const trimTarget = new Uint8Array(cleanHook.length + 0x200);
trimTarget.set(cleanHook);
trimTarget.set([0x00, 0x00, 0xd8], 0x2001); // trimmed: opcode $22 came from clean ROM!
trimTarget.set([0xa9, 0x01, 0x6b], 0x180000); // linked ASM block at $180000 ($D8:0000)
trimTarget.set([0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x20, 0x57, 0x6f, 0x72, 0x6c, 0x64, 0x00], 0x180100); // unreferenced ASCII block!
trimSess.add('trimmed.ips', ipsDiff(cleanHook, trimTarget), null);
const trimView = patcherView(cleanHook, 'trim.sfc', trimSess.entries, trimSess.options);
const trimRow = trimView.patches[0];
assert.ok(trimRow.pointers.some((p) => p.op === 'JSL' && p.trimmed && p.target === 0x180000 && p.toBlockStart), 'trimmed 4-byte JSL recovered from soft-patched image');
const asmBlk = trimRow.blocks.find((b) => b.start === 0x180000)!;
const strBlk = trimRow.blocks.find((b) => b.start === 0x180100)!;
assert.strictEqual(asmBlk.suspicious, false, 'block with trimmed pointer to start is NOT suspicious');
assert.strictEqual(asmBlk.kind, 'asm', 'linked ASM block classified as 65c816 ASM');
assert.strictEqual(strBlk.suspicious, true, 'unreferenced block IS suspicious');
assert.strictEqual(strBlk.kind, 'strings', 'ASCII extension block classified as strings');
assert.strictEqual(trimRow.suspiciousBlocks, 1);

// Pointer only into interior of a block -> STILL suspicious.
const midTarget = new Uint8Array(cleanHook.length + 0x100);
midTarget.set(cleanHook);
midTarget.set([0x04, 0x00, 0xd8], 0x2001); // points to $180004 (interior!)
midTarget.set([0xea, 0xea, 0xea, 0xea, 0xa9, 0x01, 0x6b], 0x180000);
const midSess = new PatcherSession(cleanHook);
midSess.add('mid.ips', ipsDiff(cleanHook, midTarget), null);
const midRow = patcherView(cleanHook, 'mid.sfc', midSess.entries, midSess.options).patches[0];
assert.strictEqual(midRow.blocks[0].suspicious, true, 'pointer only into interior leaves block suspicious');
assert.strictEqual(midRow.blocks[0].pointersInside, 1);
assert.strictEqual(midRow.blocks[0].pointersToStart, 0);

// Generic classifiers: 24-bit pointer table, high-entropy compressed block, numeric delta, and trimmed hook hunk insight.
const ptrBuf = new Uint8Array(12);
ptrBuf.set([0x00, 0x10, 0xc0, 0x10, 0x20, 0xc1, 0x20, 0x30, 0xc2, 0x30, 0x40, 0xc3]);
const ptrImg = new Uint8Array(clean.length + 12); ptrImg.set(clean); ptrImg.set(ptrBuf, clean.length);
assert.strictEqual(classifyExtensionBlock(clean, ptrImg, clean.length, ptrImg.length, 'hirom', [], null).kind, 'pointers', '24-bit pointer table detected');

const randImg = new Uint8Array(clean.length + 256); randImg.set(clean);
let seed = 1234567;
for (let i = 0; i < 256; i++) { seed = (seed * 1103515245 + 12345) >>> 0; randImg[clean.length + i] = (seed >>> 16) & 0xff; }
assert.strictEqual(classifyExtensionBlock(clean, randImg, clean.length, randImg.length, 'hirom', [], null).compression, 'compressed', 'high-entropy block flagged as compressed');

const numImg = new Uint8Array(clean); numImg[0x5000] = 100; numImg[0x5001] = 0;
const numClean = new Uint8Array(clean); numClean[0x5000] = 50; numClean[0x5001] = 0;
const numIns = analyzeGameHunk(numClean, numImg, 0x5000, 2, 'hirom', null);
assert.strictEqual(numIns.kind, 'numbers', 'unknown 2-byte edit reported as numeric delta');
assert.match(numIns.summary, /50 → 100 \(\+50\)/);

const hookIns = analyzeGameHunk(cleanHook, trimTarget, 0x2001, 3, 'hirom', null);
assert.strictEqual(hookIns.kind, 'asm', 'trimmed JSL operand hunk recognized as asm');
assert.match(hookIns.label, /Trimmed hook/);

// Evermore pointer detector: enter-script table, inline 0x29 script call, string key table (compressed), and standalone LZSS block.
const evClean = new Uint8Array(0x300000);
evClean[0xffd5] = 0x31; evClean[0xffd7] = 0x0c;
evClean[0x128000] = 0x00; evClean[0x128001] = 0x10; // global table at $129000
const evImg = new Uint8Array(0x308200); evImg.set(evClean);
const evOwn = new Uint8Array(evImg.length);
// Packed pointer: bank $92 + $5E = $F0, upper half $8000 -> bus $F0:8000 -> file $308000
const packed = (0x5e << 15);
evImg.set([packed & 0xff, (packed >> 8) & 0xff, (packed >> 16) & 0xff], 0x12801b); evOwn[0x12801b] = 1;
evImg.set([0x29, packed & 0xff, (packed >> 8) & 0xff, (packed >> 16) & 0xff], 0x129500); evOwn[0x129501] = 1;
// Compressed string key at $11D000 pointing to file $300080 -> p = ((0x30<<15)|0x0080) | 0x800000
const strVal = (0x30 << 15) | 0x0080 | 0x800000;
evImg.set([strVal & 0xff, (strVal >> 8) & 0xff, (strVal >> 16) & 0xff], 0x11d000); evOwn[0x11d000] = 1;
const evPtrs = findEvermorePointers(evClean, evImg, evOwn, [{ start: 0x308000, end: 0x308040 }, { start: 0x300080, end: 0x3000a0 }]);
assert.ok(evPtrs.some((p) => p.op === 'SCRIPT' && p.at === 0x12801b && p.target === 0x308000 && p.trimmed), 'Evermore trimmed enter-script pointer recovered');
assert.ok(evPtrs.some((p) => p.op === 'SCRIPT' && p.at === 0x129500 && p.target === 0x308000 && p.trimmed), 'Evermore trimmed 0x29 call pointer recovered');
assert.ok(evPtrs.some((p) => p.op === 'STRING' && p.at === 0x11d000 && p.hintCompression === 'evermore-dict'), 'Evermore compressed string key recovered');

// Standalone Evermore LZSS block (8 literal bytes of 0xAA: flag bits = 11111111 -> 12 bytes raw bits)
const lzStart = 0x300100;
const lzBytes = [0x0f, 0x00, 0x03, 0x08, 0x00, 0xd5, 0x6a, 0xb5, 0x5a, 0xad, 0x56, 0xab, 0x55, 0xaa, 0x00, 0x00, 0x00];
evImg.set(lzBytes, lzStart);
const lzCls = classifyEvermoreBlock(evClean, evImg, lzStart, lzStart + lzBytes.length, []);
assert.strictEqual(lzCls?.compression, 'evermore-lzss', 'standalone Evermore LZSS block detected');

console.log('patcher-model: ok');
