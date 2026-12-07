// Unit tests for preconditionWrite (src/games/evermore/script-model/condition-terms.ts): the one write that
// makes a gate hold, which the door walk sets before firing an exit (tools/door-randomizer/walk-doors.mts).
// Run: node tests/script-model/precondition-write.test.mts
import assert from 'node:assert';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const vm = require('../../dist/games/evermore/script-vm');
const { preconditionWrite, readsOf } = require('../../dist/games/evermore/script-model/condition-terms');

const term = (subOp: number, value: number) => ({ subOp, spec: vm.SUB_OPS.get(subOp), value });
const read = (subOp: number, value: number) => ({ k: 'read', term: term(subOp, value) });
const k = (value: number) => ({ k: 'const', value });
const bin = (op: string, left: unknown, right: unknown) => ({ k: 'binary', op, left, right });
const write = (n: unknown, want: boolean) => preconditionWrite(n, want, readsOf(n));

const BYTE = 0x07; // save-area byte
const FLAG = 0x05; // save-area flag
const cell = read(BYTE, 0xF7); // $234F

// A flag: set or clear its bit.
assert.deepStrictEqual(write(read(FLAG, 0x43E), true), { addr: 0x22DF, bit: 6, value: 1 });
assert.deepStrictEqual(write(read(FLAG, 0x43E), false), { addr: 0x22DF, bit: 6, value: 0 });
// A cell read as a truth value: 1 makes it hold, 0 makes it fail.
assert.deepStrictEqual(write(cell, true), { addr: 0x234F, width: 1, value: 1 });
assert.deepStrictEqual(write(cell, false), { addr: 0x234F, width: 1, value: 0 });
// `==` a constant: the constant; wanted false, any other value.
assert.deepStrictEqual(write(bin('==', cell, k(5)), true), { addr: 0x234F, width: 1, value: 5 });
assert.deepStrictEqual(write(bin('==', cell, k(5)), false), { addr: 0x234F, width: 1, value: 0 });
assert.deepStrictEqual(write(bin('==', cell, k(0)), false), { addr: 0x234F, width: 1, value: 1 });
// `!=` a constant: any other value; wanted false, the constant.
assert.deepStrictEqual(write(bin('!=', cell, k(0)), true), { addr: 0x234F, width: 1, value: 1 });
assert.deepStrictEqual(write(bin('!=', k(3), cell), true), { addr: 0x234F, width: 1, value: 0 });
assert.deepStrictEqual(write(bin('!=', cell, k(3)), false), { addr: 0x234F, width: 1, value: 3 });
// Anything else has no single write.
assert.strictEqual(write(bin('<', cell, k(3)), true), null);
assert.strictEqual(write(bin('==', cell, read(BYTE, 0x10)), true), null);

console.log('precondition-write: ok');
