// The bindings manifest: one row per SOE_BIND in reconstructed-c/, with what the recomp needs to bind it without hand
// code (SecretOfEvermoreRecomp tools/bindings.mts writes its SOE_LEAVES rows, `hle` lines and CMake list from it) and
// what keeps a binding from being exact (missing marks, I/O not through soe_io_*, a loop with no bound, 8-bit X).
// Facts only (addresses, widths, counts): no ROM bytes. Read from the user's ROM, its CDL library and the C.
//
//   node tools/c-to-rom/manifest.mts [--out <file>] [--rom <file>] [--summary]
//
// Default output: out/recomp/asar/recomp/bindings.json, beside the seeds `npm run recomp` writes (it runs this), which
// the recomp's tools/import.mts copies to src/bound-c/bindings.json.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { REPO, stripHeader } from './emu.mts';
import { walk, cdlFor, type Line } from './disasm.mts';
import { bindings, sourceFiles } from './build.mts';

const require = createRequire(import.meta.url);
const hex6 = (v: number) => v.toString(16).toUpperCase().padStart(6, '0');

const COND = new Set([0x10, 0x30, 0x50, 0x70, 0x90, 0xB0, 0xD0, 0xF0]);
const PUSHES: Record<number, string> = { 0x48: 'PHA', 0xDA: 'PHX', 0x5A: 'PHY', 0x08: 'PHP', 0x8B: 'PHB', 0x0B: 'PHD', 0x4B: 'PHK', 0xF4: 'PEA', 0xD4: 'PEI', 0x62: 'PER' };
/** Opcodes whose operand is DB-relative: absolute, absolute indexed and the (dp) indirect modes. */
function dbRelative(op: number): boolean {
    const g = op & 0x03, mode = op & 0x1F;
    if ((g === 0x01 || g === 0x03) && op !== 0x89 && [0x0D, 0x19, 0x1D, 0x01, 0x11, 0x13].includes(mode)) return true;
    if ((op & 0x1F) === 0x12 && (op & 0x03) === 0x02) return true;                           // (dp)
    return [0x0E, 0x2E, 0x4E, 0x6E, 0xCE, 0xEE, 0x0C, 0x1C, 0x1E, 0x3E, 0x5E, 0x7E, 0xDE, 0xFE, 0x2C, 0x3C, 0x8C, 0x8E,
        0x9C, 0x9E, 0xAC, 0xAE, 0xBC, 0xBE, 0xCC, 0xEC].includes(op);
}
/** A DB-relative operand whose address the bank can move into a system bank's I/O area ($2000-$7FFF): indexed and
 * indirect modes, or a fixed address inside that area. A fixed address below $2000 or from $8000 is WRAM or ROM in every
 * bank soe_bus maps, so it needs no DB gate. */
function dbRisky(l: Line): boolean {
    const op = l.bytes[0], g = op & 0x03, mode = op & 0x1F;
    const fixed = (g === 0x01 || g === 0x03) ? mode === 0x0D
        : [0x0E, 0x2E, 0x4E, 0x6E, 0xCE, 0xEE, 0x0C, 0x1C, 0x2C, 0x8C, 0x8E, 0x9C, 0xAC, 0xAE, 0xCC, 0xEC].includes(op);
    if (!fixed) return true;
    const a = l.bytes[1] | l.bytes[2] << 8;
    return a >= 0x2000 && a < 0x8000;
}
const LONG = (op: number) => (op & 0x03) === 0x03 && ((op & 0x1F) === 0x0F || (op & 0x1F) === 0x1F);
const isIo = (a: number) => (a >= 0x2100 && a < 0x2200) || (a >= 0x4200 && a < 0x4400);

export interface ManifestRow {
    name: string; file: string; source_sha1: string;
    entry: string; body: string; ret: 'RTL' | 'RTS';
    /** Entry widths as the CDL recorded them (null: the entry was never recorded). */
    m8: boolean | null; x8: boolean | null;
    /** The asm (callees included) has a DB-relative operand that DB could move into I/O (dbRisky): the C runs only with
     * DB $7E/$7F. */
    wdb: boolean;
    insns: number;
    /** A backward branch or jump inside the routine: no static bound on its path. */
    loop: boolean;
    /** Master clocks the longest loop-free path can take (instructions x 10 cycles x 8 clocks), its callees included
     * (a C may inline them, and a call through soe_call_* is checked again on return); null with a loop anywhere. */
    bound: number | null;
    /** Instructions of the routine and every routine it calls (JSR/JSL with a fixed target), and whether one loops. */
    closure_insns: number; closure_loop: boolean;
    branches: number; entry_marked: boolean; unmarked_targets: string[];
    calls: string[]; c_calls_rom: number;
    io: string[]; c_soe_io: number; c_raw_io: number;
    pushes: string[]; c_soe_push: number;
    indirect_jumps: number;
    /** Other bindings whose C this C calls directly (`<name>_bind(r)`): compiled with it, and their blockers are its own. */
    c_deps: string[];
    /** Why the recomp cannot bind it as it stands (empty: it can). */
    blockers: string[];
}

/** A backward branch or jump: the routine can loop. */
function loops(lines: Line[]): boolean {
    for (const l of lines) {
        const op = l.bytes[0], pc = l.pc & 0xFFFF;
        if ((COND.has(op) || op === 0x80) && ((l.pc + 2 + ((l.bytes[1] << 24) >> 24)) & 0xFFFF) <= pc) return true;
        if (op === 0x82 && ((l.pc + 3 + (l.bytes[1] | l.bytes[2] << 8)) & 0xFFFF) <= pc) return true;
        if (op === 0x4C && (l.bytes[1] | l.bytes[2] << 8) <= pc) return true;
    }
    return false;
}
/** The routine and everything it calls with a fixed target (callees walked with the CDL's widths at their entry),
 * except the callees the C runs as ROM code through soe_call_*: those run on the clock and the recomp checks the
 * slice again after each (SecretOfEvermoreRecomp call_rom), so their time is not the C's. */
function calleeClosure(rom: Uint8Array, cdl: Uint8Array, entry: number, m8: boolean, x8: boolean, asRom: Set<number>) {
    const seen = new Set<number>();
    let insns = 0, loop = false, wdb = false;
    const visit = (pc: number, pm: boolean, px: boolean, depth: number) => {
        if (depth > 0 && asRom.has(pc & 0x3FFFFF)) return;
        if (seen.has(pc)) { loop ||= depth > 0 && pc === entry; return; }
        seen.add(pc);
        if (depth > 8) { loop = true; return; }                  // deeper than the cost walk follows: no bound
        const f = cdl[pc & 0x3FFFFF];
        const lines = walk(rom, pc, cdl, f & 0x01 ? !!(f & 0x20) : pm, f & 0x01 ? !!(f & 0x10) : px);
        insns += lines.length;
        if (loops(lines)) loop = true;
        for (const l of lines) {
            const op = l.bytes[0];
            if (dbRelative(op) && dbRisky(l)) wdb = true;
            if (op === 0xFC || op === 0x7C || op === 0x6C || op === 0xDC) loop = true;   // through a table: no static closure
            if (op === 0x5C) visit(l.bytes[3] << 16 | l.bytes[1] | l.bytes[2] << 8, l.m8, l.x8, depth + 1);   // JML: a tail
            if (op === 0x20) visit((l.pc & 0xFF0000) | l.bytes[1] | l.bytes[2] << 8, l.m8, l.x8, depth + 1);
            if (op === 0x22) visit(l.bytes[3] << 16 | l.bytes[1] | l.bytes[2] << 8, l.m8, l.x8, depth + 1);
        }
    };
    visit(entry, m8, x8, 0);
    return { insns, loop, wdb };
}

function rowFor(rom: Uint8Array, cdl: Uint8Array | null, b: { name: string; addr: number; ret: 'RTL' | 'RTS'; file: string }): ManifestRow {
    const text = readFileSync(join(REPO, b.file), 'utf8');
    const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');
    // The marks of this binding's function and of the static helpers in its file (a mark per file is an approximation
    // check-marks.mts shares: two bindings in one file see each other's marks).
    const marks = new Set([...code.matchAll(/SOE_AT\(\s*0x([0-9A-Fa-f]{1,4})\s*\)/g)].map(m => parseInt(m[1], 16)));
    const flags = cdl ? cdl[b.addr & 0x3FFFFF] : 0;
    const recorded = !!(flags & 0x01);
    const m8 = recorded ? !!(flags & 0x20) : null, x8 = recorded ? !!(flags & 0x10) : null;
    const lines: Line[] = walk(rom, b.addr, cdl, !!m8, !!x8);
    const asRom = new Set([...code.matchAll(/soe_call_(?:rtl|rts)\(\s*0x([0-9A-Fa-f]{6})/g)].map(m => parseInt(m[1], 16) & 0x3FFFFF));
    const closure = calleeClosure(rom, cdl, b.addr, !!m8, !!x8, asRom);
    const calls = new Set<string>(), io = new Set<string>(), pushes: string[] = [], unmarked: string[] = [];
    let branches = 0, indirect = 0, wdb = false, loop = false;
    for (const l of lines) {
        const op = l.bytes[0];
        const bank = l.pc & 0xFF0000;
        if (COND.has(op) || op === 0x80) {
            const t = (l.pc + 2 + ((l.bytes[1] << 24) >> 24)) & 0xFFFF;
            if (t <= (l.pc & 0xFFFF)) loop = true;
            if (COND.has(op)) { branches++; if (!marks.has(t)) unmarked.push(hex6(bank | t)); }
        }
        if (op === 0x82) { const t = (l.pc + 3 + (l.bytes[1] | l.bytes[2] << 8)) & 0xFFFF; if (t <= (l.pc & 0xFFFF)) loop = true; }
        if (op === 0x4C) { const t = l.bytes[1] | l.bytes[2] << 8; if (t <= (l.pc & 0xFFFF)) loop = true; }
        if (op === 0x20) calls.add(hex6(bank | l.bytes[1] | l.bytes[2] << 8));
        if (op === 0xFC) calls.add('(' + hex6(bank | l.bytes[1] | l.bytes[2] << 8) + ',x)');
        if (op === 0x22) calls.add(hex6(l.bytes[3] << 16 | l.bytes[1] | l.bytes[2] << 8));
        if (op === 0x6C || op === 0x7C || op === 0xDC) indirect++;
        if (PUSHES[op]) pushes.push(PUSHES[op]);
        if (dbRelative(op)) {
            if (dbRisky(l)) wdb = true;
            if (l.bytes.length === 3 && isIo(l.bytes[1] | l.bytes[2] << 8)) io.add((l.bytes[1] | l.bytes[2] << 8).toString(16).toUpperCase());
        }
        if (LONG(op) && !(l.bytes[3] & 0x40) && isIo(l.bytes[1] | l.bytes[2] << 8)) io.add((l.bytes[1] | l.bytes[2] << 8).toString(16).toUpperCase());
    }
    if (closure.wdb) wdb = true;
    const first = lines.find(l => l.pc === b.addr);
    const body = first ? (b.addr & 0xFF0000) | ((b.addr + first.bytes.length) & 0xFFFF) : b.addr;
    const count = (re: RegExp) => (code.match(re) || []).length;
    const row: ManifestRow = {
        name: b.name, file: b.file, source_sha1: createHash('sha1').update(text).digest('hex').slice(0, 16),
        entry: hex6(b.addr), body: hex6(body), ret: b.ret, m8, x8, wdb,
        insns: lines.length, loop, bound: loop || closure.loop ? null : closure.insns * 80,
        closure_insns: closure.insns, closure_loop: closure.loop,
        branches, entry_marked: marks.has(b.addr & 0xFFFF), unmarked_targets: unmarked,
        calls: [...calls], c_calls_rom: count(/soe_call_(rtl|rts)\(/g),
        io: [...io], c_soe_io: count(/soe_io_(read|write)(8|16)\(/g), c_raw_io: count(/\bIO(8|16)\(/g),
        pushes, c_soe_push: count(/SOE_PUSH\(/g), indirect_jumps: indirect,
        c_deps: [...new Set([...code.matchAll(/\b(\w+)_bind\s*\(/g)].map(m => m[1]).filter(n => n !== b.name))], blockers: [],
    };
    const bl = row.blockers;
    if (m8 === null) bl.push('entry never recorded in the CDL (widths unknown)');
    if (x8) bl.push('8-bit X at the entry (the generic helper binds 16-bit X only)');
    if (branches && marks.size === 0) bl.push(`${branches} branches and no SOE_AT marks`);
    else if (unmarked.length) bl.push('branch targets without a mark: ' + unmarked.join(' '));
    if (row.c_raw_io) bl.push('raw IO8/IO16 in the C (use soe_io_*)');
    if (io.size && !row.c_soe_io) bl.push('I/O registers ' + [...io].join(' ') + ' not through soe_io_*');
    if (/\bsoe_stp\s*\(/.test(code)) bl.push('STP (soe_stp): the host has no stopped CPU');
    return row;
}

export function manifest(romPath?: string): ManifestRow[] {
    const rom = stripHeader(new Uint8Array(readFileSync(romPath || require('../rom').baseRomOrExit('evermore'))));
    const cdl = cdlFor(rom);
    if (!cdl) throw new Error('manifest: no CDL library for this ROM (record one: cdl-recorder skill)');
    const rows = bindings(sourceFiles()).map(b => rowFor(rom, cdl, b));
    // a C that calls another binding's C inlines it: that C is charged by the same walk, so its blockers are this one's
    const byName = new Map(rows.map(r => [r.name, r]));
    const own = new Map(rows.map(r => [r.name, [...r.blockers]]));
    for (const r of rows) {
        const seen = new Set<string>(), todo = [...r.c_deps];
        while (todo.length) {
            const n = todo.pop()!;
            if (seen.has(n) || n === r.name) continue;
            seen.add(n);
            const d = byName.get(n);
            if (!d) { r.blockers.push(`calls ${n}_bind, which no SOE_BIND defines`); continue; }
            for (const b of own.get(n)!) r.blockers.push(`through ${n}: ${b}`);
            todo.push(...d.c_deps);
        }
        r.c_deps = [...seen];
    }
    return rows;
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const a = process.argv.slice(2), opt = (n: string) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : undefined; };
    const out = opt('--out') || join(REPO, 'out/recomp/asar/recomp/bindings.json');
    const rows = manifest(opt('--rom'));
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify({ format: 1, bindings: rows }, null, 1) + '\n');
    const ok = rows.filter(r => !r.blockers.length);
    console.log(`bindings manifest: ${rows.length} bindings, ${ok.length} bindable as they stand, ${rows.length - ok.length} with blockers -> ${out}`);
    if (a.includes('--summary')) {
        const why = new Map<string, number>();
        for (const r of rows) for (const b of r.blockers) { const k = b.replace(/:.*$/, '').replace(/^\d+ /, 'N '); why.set(k, (why.get(k) || 0) + 1); }
        for (const [k, n] of [...why].sort((x, y) => y[1] - x[1])) console.log(`  ${String(n).padStart(4)}  ${k}`);
    }
}
