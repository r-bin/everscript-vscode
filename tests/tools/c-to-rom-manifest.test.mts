// The bindings manifest's DB rule (tools/c-to-rom/manifest.mts ownDb): a routine that sets its own DB at the entry and
// gives the caller's back only right before its return needs no DB gate; any other shape keeps it. No ROM: synthetic
// instruction lines. Run: node tests/tools/c-to-rom-manifest.test.mts
import assert from 'node:assert';
import { ownDb } from '../../tools/c-to-rom/manifest.mts';
import type { Line } from '../../tools/c-to-rom/disasm.mts';

/** Lines laid out one after another from `pc`, each given as its bytes. */
function code(pc: number, ...ops: number[][]): Line[] {
    return ops.map(bytes => { const l = { pc, bytes, text: '', m8: false, x8: false, cdl: true }; pc += bytes.length; return l; });
}
const PHB = [0x8B], PLB = [0xAB], PHK = [0x4B], RTL = [0x6B], RTS = [0x60], PHX = [0xDA], STZ = [0x9C, 0x00, 0x10];
const PEA7E = [0xF4, 0x7E, 0x7E], JMP = [0x4C, 0x00, 0x90], LDA_ABS = [0xAD, 0x00, 0x10];

assert.strictEqual(ownDb(code(0x808F8C, PHB, PEA7E, PLB, PLB, STZ, PLB, RTL), 0x808F8C), 0x7E, 'PHB; PEA $7E7E; PLB; PLB: DB $7E');
assert.strictEqual(ownDb(code(0x80AEAC, PHB, PHK, PLB, LDA_ABS, PLB, RTS), 0x80AEAC), 0x80, 'PHB; PHK; PLB: the code bank');
assert.strictEqual(ownDb(code(0x90CFB0, PHX, PHB, PEA7E, PLB, PLB, PLB, RTL), 0x90CFB0), 0x7E, 'pushes before the PHB are fine');
assert.strictEqual(ownDb(code(0x8FB1AC, LDA_ABS, PHB, PEA7E, PLB, PLB, PLB, RTL), 0x8FB1AC), null, 'a DB-relative operand first: the entry DB is read');
assert.strictEqual(ownDb(code(0x90CCF6, PHB, PEA7E, PLB, PLB, PLB, JMP), 0x90CCF6), null, 'DB back before a tail: the callee sees the entry DB');
assert.strictEqual(ownDb(code(0x8FC02B, LDA_ABS, RTL), 0x8FC02B), null, 'no prologue: gated as before');
console.log('c-to-rom manifest: ok');
