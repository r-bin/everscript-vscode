// ROM-tier verification for tools/door-randomizer on the real US Secret of Evermore ROM.
// Skips cleanly (exit 0) when no Evermore ROM is present in the ROM library.
// Run: node tests/door-randomizer/door-randomizer-rom.test.mts

import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runDoorRandomizer } from '../../tools/door-randomizer/extract.mts';

const require = createRequire(import.meta.url);
const ROM: string | null = require('../../dist/games').romPath('evermore');

if (!ROM) {
    console.log('\ndoor-randomizer ROM test: skipped (no Evermore ROM in ROM library)');
    process.exit(0);
}

const bytes = new Uint8Array(readFileSync(ROM));

console.log('\ndoor-randomizer — real ROM');

// 1. Identity extraction at default offset 0x318000
const extractRes = runDoorRandomizer(bytes, { chaos: false });
assert.strictEqual(extractRes.checksum.valid, true, 'checksum valid');
assert.ok(extractRes.extracted.length > 200, `expected > 200 extracted doors, got ${extractRes.extracted.length}`);
assert.ok(extractRes.verifiedSites >= extractRes.extracted.length);
console.log(
    `  ✓ extract default (0x318000): ${extractRes.extracted.length} doors (${extractRes.verifiedSites} sites), ` +
    `${extractRes.extensionBytesUsed} B used, ${extractRes.skipped.length} skipped`,
);

// 2. Custom extension offset 0x338000
const customRes = runDoorRandomizer(bytes, { offset: '0x338000', chaos: false });
assert.strictEqual(customRes.extensionStartOffset, 0x338000);
assert.strictEqual(customRes.extensionStartBus, 0xB38000);
assert.strictEqual(customRes.extracted.length, extractRes.extracted.length);
console.log(`  ✓ custom offset (0x338000): ${customRes.verifiedExtScripts} relocated scripts verified`);

// 3. Chaos Mode seed 7 (coupled + one-way + cross-act hygiene)
const chaosRes = runDoorRandomizer(bytes, { chaos: true, seed: 7 });
assert.strictEqual(chaosRes.checksum.valid, true);
assert.ok(chaosRes.wiring && chaosRes.wiring.coupledPairs.length > 100, 'expected > 100 symmetric 2-way pairs');
console.log(
    `  ✓ chaos mode (seed 7): ${chaosRes.wiring.coupledPairs.length} bidirectional pairs + ` +
    `${chaosRes.wiring.oneWayLinks.length} one-way exits shuffled & verified`,
);
