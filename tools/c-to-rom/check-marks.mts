// The SOE_AT marks a bound C file needs (reconstructed-c/include/soe.h, SOE_AT). The recomp charges a C path by walking
// the ROM's bytes between marks and takes a conditional branch only when its target is the next mark
// (SecretOfEvermoreRecomp src/soe_cost.c). A taken branch without a mark at its target is walked as not taken: the
// walk then charges the wrong path, and writes what that path's pushes and calls leave below S, which no test of the C
// sees (G1 runs the ROM build, where marks are no-ops) and the replays see only as a desync.
//
// For every binding in a file with marks, this walks the asm from the entry (CDL widths) and lists each conditional
// branch target that no SOE_AT in the file names. A target the C never takes needs no mark, so a listed one is a
// question to answer from the C, not always an error. Files with no mark at all are counted, not listed per branch.
//
// It also lists joins: a conditional branch whose marked target its not-taken path reaches with no other mark on the
// way (`BPL join; DEC; EOR; join:`). Walking to that mark the recomp takes the branch every time, so the not-taken path
// (its cycles, pushes and calls) is never charged: the C needs a mark on that path, as the first instruction after the
// branch, whenever the asm can fall through. The not-taken path is followed as the walk would follow it towards the
// target (a branch taken exactly when it goes to the target), to a mark, a return or a call.
//
//   node tools/c-to-rom/check-marks.mts [--rom <clean rom>] [name or file part ...]
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { REPO, stripHeader } from './emu.mts';
import { walk, cdlFor } from './disasm.mts';
import { bindings, sourceFiles } from './build.mts';
import { marksWithCalledC, romCallTargets } from './manifest.mts';

const require = createRequire(import.meta.url);
const a = process.argv.slice(2);
const ri = a.indexOf('--rom');
const filters = a.filter((x, i) => !x.startsWith('--') && (ri < 0 || i !== ri + 1));
const rom = stripHeader(new Uint8Array(readFileSync(require('../rom').baseRomOrExit('evermore', ri >= 0 ? a[ri + 1] : undefined))));
const cdl = cdlFor(rom);
const CONDITIONAL = new Set([0x10, 0x30, 0x50, 0x70, 0x90, 0xB0, 0xD0, 0xF0]);
const hex = (n: number, w: number) => n.toString(16).toUpperCase().padStart(w, '0');

const UNCONDITIONAL_END = new Set([0x60, 0x6B, 0x40, 0x4C, 0x5C, 0x6C, 0x7C, 0xDC, 0x00, 0x02, 0xDB, 0x20, 0x22, 0xFC]);
type L = { pc: number; bytes: number[] };
/** The not-taken path of the branch at `l` towards its target: true when it reaches the target with no mark on the way. */
function joins(byPc: Map<number, L>, l: L, target: number, marks: Set<number>): boolean {
    const bank = l.pc & 0xFF0000;
    let pc = bank | ((l.pc + 2) & 0xFFFF);
    for (let n = 0; n < 200; n++) {
        if ((pc & 0xFFFF) === (target & 0xFFFF)) return true;
        if (marks.has(pc & 0xFFFF)) return false;
        const i = byPc.get(pc);
        if (!i) return false;
        const op = i.bytes[0];
        if (op === 0x80) { pc = bank | ((i.pc + 2 + ((i.bytes[1] << 24) >> 24)) & 0xFFFF); continue; }
        if (op === 0x82) { pc = bank | ((i.pc + 3 + ((i.bytes[1] | i.bytes[2] << 8) << 16 >> 16)) & 0xFFFF); continue; }
        if (op === 0x4C) { pc = bank | (i.bytes[1] | i.bytes[2] << 8); continue; }
        if (UNCONDITIONAL_END.has(op)) return false;
        if (CONDITIONAL.has(op)) {
            const t = bank | ((i.pc + 2 + ((i.bytes[1] << 24) >> 24)) & 0xFFFF);
            if ((t & 0xFFFF) === (target & 0xFFFF)) return true;     // taken towards the same mark
        }
        pc = bank | ((i.pc + i.bytes.length) & 0xFFFF);
    }
    return false;
}

let unmarked = 0, checked = 0, missing = 0, joined = 0;
const all = bindings(sourceFiles());
for (const b of all) {
    if (filters.length && !filters.some(f => b.name === f || b.file.includes(f))) continue;
    const marks = marksWithCalledC(b.file, all);
    if (!marks.size) { unmarked++; continue; }
    checked++;
    const at = cdl ? cdl[b.addr & 0x3FFFFF] : 0;
    const code = readFileSync(join(REPO, b.file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');
    const lines = walk(rom, b.addr, cdl, !!(at & 0x20), !!(at & 0x10), 2000, romCallTargets(code), true);
    const want: string[] = [], joinAt: string[] = [];
    const byPc = new Map(lines.map(l => [l.pc, l]));
    for (const l of lines) {
        if (!CONDITIONAL.has(l.bytes[0])) continue;
        const target = (l.pc & 0xFF0000) | ((l.pc + 2 + ((l.bytes[1] << 24) >> 24)) & 0xFFFF);
        if (!marks.has(target & 0xFFFF)) want.push(`$${hex(target & 0xFFFF, 4)} (from $${hex(l.pc & 0xFFFF, 4)})`);
        else if (joins(byPc, l, target, marks)) joinAt.push(`$${hex(l.pc & 0xFFFF, 4)} to $${hex(target & 0xFFFF, 4)}`);
    }
    if (joinAt.length) {
        joined++;
        console.log(`${b.name} (${b.file}): join, the not-taken path reaches the mark unmarked: ${joinAt.join(', ')}`);
    }
    if (!marks.has(b.addr & 0xFFFF)) want.unshift(`entry $${hex(b.addr & 0xFFFF, 4)}`);
    if (want.length) {
        missing++;
        console.log(`${b.name} (${b.file}): no mark at ${want.join(', ')}`);
    }
}
console.log(`\n${checked} marked binding(s) checked, ${missing} with branch targets to look at, ${joined} with joins; ${unmarked} binding(s) without marks.`);
process.exitCode = missing || joined ? 1 : 0;
