// Unit tests for reading an Evermizer seed (src/games/evermore/door-randomizer/evermizer.ts):
// the spoiler-log parser, the ROM header reader, the log/ROM match, and the door randomizer's guard.
// The log below is made up (format only, no real seed). Run: node tests/door-randomizer/evermizer.test.mts

import assert from 'node:assert';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parseEvermizerSpoilerLog, readEvermizerRomHeader, spoilerLogMismatches, runDoorRandomizer } =
    require('../../dist/games/evermore/door-randomizer');

const pad = (s: string, n: number) => s.padEnd(n);
const rule = '-'.repeat(72);
const LOG = [
    'Spoiler log for evermizer v099 settings nX seed 00ab12cd34ef5678',
    'Tree depth: 3, cyber logic score: 1, cyber gameplay score: 2',
    'Exp%: 150, Money%: 50',
    '',
    `     ${pad('Spell', 15)}  ${pad('Ingredient 1', 18)}   ${pad('Ingredient 2', 18)}  Location`,
    rule,
    `(00) ${pad('Formula A', 15)}  1x ${pad('Stuff', 15)} + 12x ${pad('Other Stuff', 14)}  Place B`,
    `(02) ${pad('Formula B', 15)}  2x ${pad('Thing', 15)} + 3x ${pad('Thing', 15)}  Boss Z Gourd #7`,
    rule,
    '',
    `     ${pad('Boss', 15)}  Drop`,
    rule,
    `(00) ${pad('Boss Z', 15)}  Item One`,
    `(01) ${pad('Boss Y', 15)}  Nothing`,
    rule,
    '',
    `      ${pad('Gourd', 19)}  Drop`,
    rule,
    `(000) ${pad('Place Q', 19)}  3 Things`,
    `(001) ${pad('Place Q', 19)}  Item Two`,
    rule,
].join('\r\n');

{
    const log = parseEvermizerSpoilerLog(LOG);
    assert.strictEqual(log.version, 'v099');
    assert.strictEqual(log.settings, 'nX');
    assert.strictEqual(log.seed, '00ab12cd34ef5678');
    assert.strictEqual(log.expPercent, 150);
    assert.strictEqual(log.moneyPercent, 50);
    assert.strictEqual(log.formulas.length, 2);
    assert.deepStrictEqual(log.formulas[0], {
        index: 0, formula: 'Formula A',
        ingredients: [{ amount: 1, name: 'Stuff' }, { amount: 12, name: 'Other Stuff' }], location: 'Place B',
    });
    assert.strictEqual(log.formulas[1].index, 2, 'row numbers are kept, not counted');
    assert.strictEqual(log.formulas[1].location, 'Boss Z Gourd #7');
    assert.deepStrictEqual(log.tables.bosses, [
        { index: 0, place: 'Boss Z', values: ['Item One'] },
        { index: 1, place: 'Boss Y', values: ['Nothing'] },
    ]);
    assert.strictEqual(log.tables.gourds.length, 2);
    assert.strictEqual(log.tables.gourds[1].place, 'Place Q', 'places repeat: rows are keyed by number');
    assert.strictEqual(log.tables.sniffs, undefined, 'a table the log does not print is absent');
    console.log('ok spoiler log parse');
}

assert.throws(() => parseEvermizerSpoilerLog('hello'), /Not an Evermizer spoiler log/);
assert.throws(
    () => parseEvermizerSpoilerLog(LOG.replace('(01) Boss Y', 'Boss Y')),
    /expected a "\(NN\) …" row/,
);
assert.throws(
    () => parseEvermizerSpoilerLog(LOG.replace(`(00) ${pad('Boss Z', 15)}  Item One`, '(00) A boss name far too long for it  Item One')),
    /runs into the next column/,
);
console.log('ok spoiler log refuses what it cannot place');

// File offset of the seed and settings block (evermizer-logic.md §3.1).
const EVERMIZER_HEADER_OFFSET = 0x3D0000;

function evermizerImage(seedHex: string, version: string, settings: string): Uint8Array {
    const image = new Uint8Array(0x400000);
    for (let i = 0; i < 8; i++) image[EVERMIZER_HEADER_OFFSET + i] = parseInt(seedHex.slice(14 - 2 * i, 16 - 2 * i), 16);
    const text = new TextEncoder().encode(`${version}\0\0${settings}`);
    image.set(text, EVERMIZER_HEADER_OFFSET + 8);
    return image;
}

{
    const image = evermizerImage('00ab12cd34ef5678', '099', 'nX');
    const header = readEvermizerRomHeader(image);
    assert.deepStrictEqual(header, { seed: '00ab12cd34ef5678', version: '099', settings: 'nX' });
    const log = parseEvermizerSpoilerLog(LOG);
    assert.deepStrictEqual(spoilerLogMismatches(log, header), []);
    assert.deepStrictEqual(
        spoilerLogMismatches(log, { ...header, seed: '1111111111111111', settings: 'n' }),
        ['seed: log 00ab12cd34ef5678, ROM 1111111111111111', 'settings: log nX, ROM n'],
    );
    assert.deepStrictEqual(spoilerLogMismatches(log, null), ['the ROM has no Evermizer header']);
    assert.strictEqual(readEvermizerRomHeader(new Uint8Array(0x300000)), null, 'a 3 MiB ROM is not Evermizer');
    assert.strictEqual(readEvermizerRomHeader(new Uint8Array(0x400000)), null, 'an empty 4th MB is not Evermizer');
    console.log('ok ROM header and match');

    assert.throws(() => runDoorRandomizer(image, { chaos: true }), /Evermizer ROM \(v099, seed 00ab12cd34ef5678\)/);
    console.log('ok door randomizer refuses an Evermizer ROM');
}
