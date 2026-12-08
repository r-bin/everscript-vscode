// The IPS writer (src/platform/ips.ts): a patch applied to its base gives the target back — a grown
// ROM, a record that would start at 0x454F46 ("EOF"), long runs (RLE), records longer than 64 KiB,
// a shorter target (truncate size). No ROM: synthetic bytes.
// Run: node tests/tools/ips.test.mts
import assert from 'node:assert';
import { applyIps, ipsDiff, parseIps } from '../../src/platform/ips.ts';

let x = 12345;
const rnd = () => (x = (x * 1103515245 + 12345) >>> 0) >>> 24;
const base = Uint8Array.from({ length: 0x500000 }, rnd);

const roundTrip = (target: Uint8Array, what: string) => {
    const ips = ipsDiff(base, target);
    assert.deepStrictEqual(applyIps(base, ips), target, what);
    for (const r of parseIps(ips)) assert.notStrictEqual(r.at, 0x454f46, `${what}: no record starts at "EOF"`);
    return ips;
};

assert.strictEqual(roundTrip(base.slice(), 'unchanged').length, 8, 'nothing changed: PATCH + EOF');

const t = base.slice();
t[0] ^= 1; t[3] ^= 1;                                            // two changes joined into one record
for (let i = 0x454f40; i < 0x454f50; i++) t[i] ^= 0xff;           // across the "EOF" offset
t.fill(0x42, 0x100000, 0x120000);                                 // a long run: RLE records
for (let i = 0x200000; i < 0x215000; i++) t[i] = (t[i] + 1) & 0xff; // longer than one record
t[0x454f46 + 0x10] ^= 1;
roundTrip(t, 'scattered changes');

const lone = base.slice();
lone[0x454f46] ^= 1;                                              // a change exactly at "EOF"
roundTrip(lone, 'a change at 0x454F46');

const grown = new Uint8Array(0x600000); grown.set(base); grown.fill(0xff, 0x500000); grown[0x5fffff] = 1;
roundTrip(grown, 'a grown ROM');

const ips = roundTrip(base.slice(0, 0x300000), 'a shorter ROM');
assert.strictEqual(ips.length, 11, 'only the truncate size');
console.log('ips: ok');
