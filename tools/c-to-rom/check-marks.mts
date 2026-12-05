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

let unmarked = 0, checked = 0, missing = 0;
const all = bindings(sourceFiles());
for (const b of all) {
    if (filters.length && !filters.some(f => b.name === f || b.file.includes(f))) continue;
    const marks = marksWithCalledC(b.file, all);
    if (!marks.size) { unmarked++; continue; }
    checked++;
    const at = cdl ? cdl[b.addr & 0x3FFFFF] : 0;
    const code = readFileSync(join(REPO, b.file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');
    const lines = walk(rom, b.addr, cdl, !!(at & 0x20), !!(at & 0x10), 2000, romCallTargets(code));
    const want: string[] = [];
    for (const l of lines) {
        if (!CONDITIONAL.has(l.bytes[0])) continue;
        const target = (l.pc & 0xFF0000) | ((l.pc + 2 + ((l.bytes[1] << 24) >> 24)) & 0xFFFF);
        if (!marks.has(target & 0xFFFF)) want.push(`$${hex(target & 0xFFFF, 4)} (from $${hex(l.pc & 0xFFFF, 4)})`);
    }
    if (!marks.has(b.addr & 0xFFFF)) want.unshift(`entry $${hex(b.addr & 0xFFFF, 4)}`);
    if (want.length) {
        missing++;
        console.log(`${b.name} (${b.file}): no mark at ${want.join(', ')}`);
    }
}
console.log(`\n${checked} marked binding(s) checked, ${missing} with branch targets to look at; ${unmarked} binding(s) without marks.`);
process.exitCode = missing ? 1 : 0;
