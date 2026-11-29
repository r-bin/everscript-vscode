// The heat governor's rules (tools/heat): reader lines parse, and the hysteresis pauses at
// target + band/2, resumes at target - band/2, pauses on a "serious" thermal state and never
// pauses a machine without die sensors. No sensor read, no process paused.
// Run: node tests/tools/heat-govern.test.mts
import assert from 'node:assert';
import { parseSample } from '../../tools/heat/heat.mts';
import { shouldPause } from '../../tools/heat/govern.mts';

const options = { target: 70, band: 6 };
const at = (dieC: number, thermalState = 0) => ({ dieC, thermalState });

assert.deepStrictEqual(parseSample('62.5 1\n'), { dieC: 62.5, thermalState: 1 });
assert.strictEqual(parseSample('garbage'), undefined);

assert.strictEqual(shouldPause(at(72.9), false, options), false, 'running below the upper edge keeps running');
assert.strictEqual(shouldPause(at(73), false, options), true, 'the upper edge pauses');
assert.strictEqual(shouldPause(at(68), true, options), true, 'paused inside the band stays paused');
assert.strictEqual(shouldPause(at(67), true, options), false, 'the lower edge resumes');
assert.strictEqual(shouldPause(at(40, 2), false, options), true, 'a serious thermal state pauses when cool');
assert.strictEqual(shouldPause(at(-1), false, options), false, 'no die sensor: never paused');
console.log('heat-govern: 8 passed');
