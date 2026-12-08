// C census: every routine the vanilla game was recorded running, by what stands between it and running as C in the recomp.
//
// The strategy that reads it: docs/recomp/c-strategy.md. Per routine (Open Evermore's code kind, one file each):
//   - size: instructions of its exploded asm, bytes of its span;
//   - heat: master cycles the CDL library recorded on its span (all recordings summed, rom-cycles.bin);
//   - C: bound (the manifest binds its entry, or a recomp `hle` line inside its span names reconstructed C: the
//     hand-written helpers at loop heads), inside (a bound file's SOE_AT mark lies in its span, or the piece before
//     it is C and falls or returns into it: the bound C runs it as a piece of its own routine, like the raycast's
//     direction handlers behind `JMP ($A3D8,x)` or the sprite assembler's emitters), sketch
//     (reconstructed-c/ names its address, no binding) or none;
//   - shape: named callees, indirect jumps, stack tricks (TCS/TSC/PER/PEI), I/O operands, backward branches (loops);
//   - layer: 1 when every named callee is bound (or it calls none), n when its callees are in layers below n.
//
// Inputs (all local, none checked in): out/open-evermore/code/ (`npm run oe -- explode`), the bindings manifest
// (`node tools/c-to-rom/manifest.mts --summary`), the vanilla CDL library, the recomp checkout's seed-exclusions.txt.
//
//   node tools/c-to-rom/census.mts [--rom <clean rom>] [--recomp <dir>] [--top N] [--ready N] [--json <file>]
import { readFileSync, readdirSync, statSync, existsSync, writeFileSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { stripHeader } from './emu.mts';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const opt = (k: string): string | undefined => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : undefined; };

const CODE_DIR = join(ROOT, 'out/open-evermore/code');
const MANIFEST = join(ROOT, 'out/recomp/asar/recomp/bindings.json');
const CDL_DIR = join(homedir(), 'Library/Application Support/Code/User/globalStorage/rbin.everscript/cdl-library');
const RECOMP = opt('recomp') ?? process.env.SOE_RECOMP ?? join(ROOT, '..', 'SecretOfEvermoreRecomp');
const NMI_WAITS = new Set(['wait_for_nmi', 'field_spare_time_loop']);   // C share without them: metric M2

for (const [f, how] of [[CODE_DIR, 'npm run oe -- explode'], [MANIFEST, 'node tools/c-to-rom/manifest.mts --summary']]) {
    if (!existsSync(f)) { console.error(`missing ${f}: run ${how}`); process.exit(1); }
}

/** Summed per-offset totals of a CDL record file ([offset, lo, hi]). */
function totals(file: string, magic: string, size: number): Float64Array {
    const out = new Float64Array(size);
    if (!existsSync(file)) return out;
    const b = readFileSync(file);
    if (b.toString('ascii', 0, 4) !== magic) return out;
    const n = b.readUInt32LE(8);
    for (let i = 0; i < n; i++) {
        const o = 12 + i * 12, at = b.readUInt32LE(o);
        if (at < size) out[at] = b.readUInt32LE(o + 4) + b.readUInt32LE(o + 8) * 2 ** 32;
    }
    return out;
}

const romPath: string = require('../rom').baseRomOrExit('evermore', opt('rom'));
const rom = stripHeader(new Uint8Array(readFileSync(romPath)));
const lib = join(CDL_DIR, createHash('sha1').update(rom.subarray(0, 0x300000)).digest('hex'));
const cycles = totals(join(lib, 'rom-cycles.bin'), 'EVRY', rom.length);
if (!cycles.some(c => c > 0)) console.error(`no rom-cycles.bin in ${lib}: heat is 0 everywhere`);

/** HiROM: $8x and $Cx are the same code; the key is the file offset. */
const key = (bus: number) => bus & 0x3FFFFF;

interface Binding { name: string; entry: string; file: string; c_deps?: string[]; c_calls_rom?: number }
const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')).bindings as Binding[];
const boundEntries = new Set(manifest.map(b => key(parseInt(b.entry, 16))));
// Rows whose C hands over to the ROM code at a call: what follows the call in the span may run as ROM code.
const handsOver = new Set(manifest.filter(b => (b.c_calls_rom ?? 0) > 0).map(b => key(parseInt(b.entry, 16))));
const helperPcs: number[] = [];
const boundFiles = new Set(manifest.flatMap(b => [b.file, ...(b.c_deps ?? [])]));
const helperRefs: { prefix: string; name: string }[] = [];
const excl = join(RECOMP, 'recomp/seed-exclusions.txt');
if (existsSync(excl)) {
    for (const l of readFileSync(excl, 'utf8').split('\n')) {
        const m = l.match(/^hle ([0-9A-Fa-f]{6}) \S+ (?:body=\S+ )?(\w+)?.*?(reconstructed-c\/[^ ;,)]+)/);
        if (!m || /not run as C/.test(l)) continue;
        helperPcs.push(key(parseInt(m[1], 16)));
        helperRefs.push({ prefix: m[3], name: m[2] ?? '' });
    }
} else console.error(`no ${excl}: hand-written helpers not counted (--recomp <dir>)`);

const cFiles: string[] = [];
(function walk(d: string) {
    for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (f.endsWith('.c')) cFiles.push(p); }
})(join(ROOT, 'reconstructed-c'));
// A helper line names a file or only its address prefix (`reconstructed-c/8F/8F9F05`): the file of that name, else all.
for (const { prefix, name } of helperRefs) {
    const hits = cFiles.map(f => f.slice(ROOT.length + 1)).filter(f => f.startsWith(prefix));
    const named = hits.filter(f => f.endsWith(`_${name}.c`));
    for (const f of named.length ? named : hits) boundFiles.add(f);
}
// Marks of bound files (and the local headers they include): the ROM addresses their C is known to pass through.
const insideMarks = new Set<number>(), looseMarks = new Set<number>();
for (const rel of boundFiles) {
    const f = join(ROOT, rel), bank = basename(dirname(f));
    if (!existsSync(f) || !/^[0-9A-Fa-f]{2}$/.test(bank)) continue;
    const text = readFileSync(f, 'utf8');
    // A mark right before `return 0x<it>` is a hand-over: the ROM code runs that piece, not the C.
    for (const m of text.matchAll(/SOE_AT(?:_LOOP)?\(\s*0x([0-9A-Fa-f]{4})\b[^;]*;(\s*return\s+0x([0-9A-Fa-f]{4})\b)?/g)) {
        if (m[3]?.toLowerCase() !== m[1].toLowerCase()) insideMarks.add(key(parseInt(bank + m[1], 16)));
    }
    // A mark the C computes (`SOE_AT(b)`, the raycast's handlers) has its base as a literal: a ROM address of the bank.
    // Only a literal passed as an argument counts: a `return 0x...` is a hand-over, an enum or #define value may be a task the
    // C only starts.
    if (/SOE_AT\(\s*\(?[a-z_]/.test(text)) for (const m of text.matchAll(/(?<!SOE_AT(?:_LOOP)?)[(,]\s*0x([89A-Fa-f][0-9A-Fa-f]{3})\b(?![0-9A-Fa-fUuLl])/g)) looseMarks.add(key(parseInt(bank + m[1], 16)));
}
const sortedMarks = [...insideMarks].sort((a, b) => a - b);
/** A literal mark of a bound file inside [start, end]: the bound C runs (part of) that span. */
function markIn(start: number, end: number): boolean {
    let lo = 0, hi = sortedMarks.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sortedMarks[mid] < start) lo = mid + 1; else hi = mid; }
    return lo < sortedMarks.length && sortedMarks[lo] <= end;
}
const cAddr = new Set<number>();
for (const f of cFiles) {
    const m = basename(f).match(/^([0-9A-Fa-f]{6})_/);
    if (m) cAddr.add(key(parseInt(m[1], 16)));
    for (const a of readFileSync(f, 'utf8').matchAll(/\$([89A-Fa-f][0-9A-Fa-f]):([0-9A-Fa-f]{4})/g)) cAddr.add(key(parseInt(a[1] + a[2], 16)));
}

type CState = 'bound' | 'inside' | 'sketch' | 'none';
interface Routine {
    name: string; start: number; end: number; bytes: number; insns: number; cycles: number; c: CState;
    calls: string[]; indirect: number; stackTricks: string[]; io: number; loop: boolean; layer: number;
    fallsOn: boolean;   // its last instruction is a call or no transfer: the code goes on in the next span
}
const STACK_TRICKS = new Set(['tcs', 'tsc', 'per', 'pei']);
const routines: Routine[] = [];
for (const f of readdirSync(CODE_DIR)) {
    if (!f.endsWith('.asm')) continue;
    const text = readFileSync(join(CODE_DIR, f), 'utf8'), lines = text.split('\n');
    const h = (lines[1] ?? '').match(/\$([0-9A-F]{2}):([0-9A-F]{4})-\$([0-9A-F]{2}):([0-9A-F]{4}) \((\d+) bytes\)/);
    if (!h) continue;
    const start = key(parseInt(h[1] + h[2], 16)), end = key(parseInt(h[3] + h[4], 16));
    let cyc = 0;
    for (let a = start; a <= end; a++) cyc += cycles[a] ?? 0;
    const ins = lines.filter(l => /^\s+[a-z]{3}(\.[bwl])?(\s|$)/.test(l));
    const mnem = (l: string) => l.trim().split(/[\s.]/)[0];
    const labelAt = new Map<string, number>();
    lines.forEach((l, i) => { const m = l.match(/^([.\w]+):/); if (m) labelAt.set(m[1], i); });
    const loop = lines.some((l, i) => {
        const m = l.match(/^\s+(b[a-z]{2}|brl|jmp)(?:\.[bwl])?\s+([.\w]+)\s*$/);
        return !!m && (labelAt.get(m[2]) ?? Infinity) <= i;
    });
    const bound = boundEntries.has(start) || helperPcs.some(pc => pc >= start && pc <= end);
    routines.push({
        name: f.replace(/\.asm$/, ''), start, end, bytes: +h[5], insns: ins.length, cycles: cyc,
        c: bound ? 'bound' : markIn(start, end) || looseMarks.has(start) ? 'inside' : cAddr.has(start) ? 'sketch' : 'none',
        calls: [...new Set(ins.map(l => l.match(/^\s+js[lr](?:\.[bwl])?\s+([A-Za-z_]\w*)\s*$/)?.[1]).filter((x): x is string => !!x))],
        indirect: ins.filter(l => /^\s+(jmp|jsr|jml)(\.[bwl])?\s+[[(]/.test(l)).length,
        stackTricks: [...new Set(ins.map(mnem).filter(m => STACK_TRICKS.has(m)))],
        io: ins.filter(l => /\$(21|42|43)[0-9A-F]{2}\b/.test(l)).length,
        loop, layer: 0,
        fallsOn: !/^(rts|rtl|rti|jmp|jml|bra|brl|stp|wai)$/.test(mnem(ins[ins.length - 1] ?? 'rts')),
    });
}

// The CDL splits a routine at each return address, so the piece after a C piece's JSL is C too (the raycast's handlers).
routines.sort((a, b) => a.start - b.start);
for (let i = 1; i < routines.length; i++) {
    const p = routines[i - 1], r = routines[i];
    if (r.c === 'bound' || r.c === 'inside' || p.end + 1 !== r.start || !p.fallsOn) continue;
    if (p.c === 'inside' || (p.c === 'bound' && boundEntries.has(p.start) && !handsOver.has(p.start))) r.c = 'inside';
}

// Layers bottom-up over named calls; what never resolves calls itself through a cycle (recursion, mutual calls).
const known = new Set(routines.map(r => r.name));
const isC = (r: Routine) => r.c === 'bound' || r.c === 'inside';
const done = new Set(routines.filter(isC).map(r => r.name));
for (let layer = 1; ; layer++) {
    const now = routines.filter(r => !done.has(r.name) && r.calls.every(c => done.has(c) || !known.has(c)));
    if (!now.length) break;
    for (const r of now) r.layer = layer;
    for (const r of now) done.add(r.name);
}

routines.sort((a, b) => b.cycles - a.cycles);
const total = routines.reduce((s, r) => s + r.cycles, 0) || 1;
const waits = routines.filter(r => NMI_WAITS.has(r.name)).reduce((s, r) => s + r.cycles, 0);
const pct = (x: number, of = total) => (100 * x / of).toFixed(2) + ' %';
const sum = (rs: Routine[], f: (r: Routine) => number) => rs.reduce((s, r) => s + f(r), 0);
const by = (c: CState) => routines.filter(r => r.c === c);
const open = routines.filter(r => !isC(r));

console.log(`C census: ${routines.length} routines, ${sum(routines, r => r.insns)} instructions (CDL library ${basename(lib).slice(0, 8)})`);
console.log('\n| C | Routines | Instructions | Recorded cycles | Cycles without the NMI waits |\n|---|---:|---:|---:|---:|');
for (const c of ['bound', 'inside', 'sketch', 'none'] as CState[]) {
    const rs = by(c);
    console.log(`| ${c} | ${rs.length} | ${sum(rs, r => r.insns)} | ${pct(sum(rs, r => r.cycles))} | ${pct(sum(rs.filter(r => !NMI_WAITS.has(r.name)), r => r.cycles), total - waits)} |`);
}
const heat = [0.5, 0.9, 0.99].map(q => { let a = 0; return routines.findIndex(r => (a += r.cycles) >= q * total) + 1; });
console.log(`\nHeat: 50 / 90 / 99 % of recorded cycles in the hottest ${heat.join(' / ')} routines`);
const sizes: [string, number, number][] = [['< 10', 0, 10], ['10-29', 10, 30], ['30-79', 30, 80], ['80-199', 80, 200], ['200+', 200, Infinity]];
console.log('Not bound, by instructions: ' + sizes.map(([l, lo, hi]) => `${l}: ${open.filter(r => r.insns >= lo && r.insns < hi).length}`).join(', '));
console.log(`Not bound, by shape: leaves ${open.filter(r => !r.calls.length).length}, loops ${open.filter(r => r.loop).length}, ` +
    `indirect jumps ${open.filter(r => r.indirect).length}, stack tricks ${open.filter(r => r.stackTricks.length).length}, ` +
    `I/O ${open.filter(r => r.io).length}, unnamed (sub_) ${open.filter(r => r.name.startsWith('sub_')).length}`);
const layers = new Map<number, Routine[]>();
for (const r of open) layers.set(r.layer, [...(layers.get(r.layer) ?? []), r]);
console.log('Not bound, by layer (0 = in a call cycle): ' + [...layers.keys()].sort((a, b) => a - b)
    .map(l => `${l}: ${layers.get(l)!.length} (${pct(sum(layers.get(l)!, r => r.cycles))})`).join(', '));

const row = (r: Routine) => `| ${r.name} | $${(r.start | 0x800000).toString(16).toUpperCase()} | ${r.insns} | ${pct(r.cycles)} | ${r.c} | ${r.layer} | ` +
    [r.loop && 'loop', r.indirect && 'indirect', r.stackTricks.join('/'), r.io && `I/O ${r.io}`].filter(Boolean).join(', ') + ' |';
const head = '| Routine | Entry | Insns | Cycles | C | Layer | Shape |\n|---|---|---:|---:|---|---:|---|';
const top = +(opt('top') ?? 25);
if (top) console.log(`\nHottest ${top} not bound:\n${head}\n${open.slice(0, top).map(row).join('\n')}`);
const ready = +(opt('ready') ?? 0);
if (ready) console.log(`\nLayer 1, hottest ${ready}:\n${head}\n${open.filter(r => r.layer === 1).slice(0, ready).map(row).join('\n')}`);
const json = opt('json');
if (json) writeFileSync(json, JSON.stringify(routines, null, 1));
