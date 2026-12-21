// Lists where patches meant to go into the same ROM collide: bytes two patches both write. Every patch is
// applied alone to the clean ROM, then their footprints are compared (collisions.mts). The goal is 0.
//
//   node tools/patch-collisions/patch-collisions.mts <rom> <patch>... [--json] [--same] [--asar <bin>] [-D<def>...]
//        [--autocorrect] [--free <from>-<to>]... [--out <merged.sfc>] [--fixchecksum] [--force]
//   npm run patch:collisions -- <rom> <patch>...
//
// Patches: .ips (records: also bytes written back unchanged), .bps (CRC-checked against the ROM),
// .asm / .asar (assembled by Asar onto a copy of the ROM, checksum fixing off), or a patched ROM
// (.sfc / .smc / .bin: its difference from the clean ROM). A copier header is dropped from every ROM.
// --autocorrect moves later patches' extension memory out of the way (relocate.mts) and writes each moved
// patch as <name>.moved.ips next to the merged ROM. --out writes all patches merged in order (refused while a
// conflict or revert is left, unless --force); --fixchecksum writes its header checksum, grows its size byte and pads a
// grown ROM to that size.
// Exit: 0 no conflict, 1 a conflict or revert (after --autocorrect: left), 2 a patch could not be read.
// How to read the result: .agents/skills/patch-collisions/SKILL.md.

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { findAsar } from '../open-evermore/asar-project.mts';
import { busOf, fileOf, findCollisions, mergePatches } from './collisions.mts';
import type { AppliedPatch, Collision, Report } from './collisions.mts';
import { autocorrect } from './relocate.mts';
import type { Correction } from './relocate.mts';

const require = createRequire(import.meta.url);
const { applyBps, applyIps, ipsDiff, readIps, layoutName, readHeader, stripCopierHeader, writeChecksum } =
    require('../../dist/platform') as typeof import('../../src/platform/index.ts');
const REPO = resolve(dirname(new URL(import.meta.url).pathname), '..', '..');

const USAGE = 'usage: patch-collisions.mts <rom> <patch>... [--json] [--same] [--asar <bin>] [-D<name>[=<value>]...]\n'
    + '       [--autocorrect] [--free <from>-<to>]... [--out <merged.sfc>] [--fixchecksum] [--force]';

const args = process.argv.slice(2);
const flag = (f: string) => { const k = args.indexOf(f); if (k < 0) return false; args.splice(k, 1); return true; };
const option = (f: string) => { const k = args.indexOf(f); if (k < 0) return undefined; const v = args[k + 1]; args.splice(k, 2); return v; };
const options = (f: string) => { const all: string[] = []; for (let v = option(f); v !== undefined; v = option(f)) all.push(v); return all; };
const json = flag('--json'), showSame = flag('--same'), asarBin = option('--asar');
const fixing = flag('--autocorrect'), fixChecksum = flag('--fixchecksum'), force = flag('--force');
const outArg = option('--out'), freeArgs = options('--free');
const defines = args.filter((a) => a.startsWith('-D'));
const files = args.filter((a) => !a.startsWith('-D'));
if (files.length < 2 || files.some((a) => a.startsWith('--'))) { console.error(USAGE); process.exit(2); }

const romFile = files[0];
const clean = stripCopierHeader(new Uint8Array(readFileSync(romFile)));
const map = readHeader(clean)?.kind ?? null;

/** `$F0:0000-$F0:FFFF` (bus, in the ROM's map) or `300000-30FFFF` (file offsets); both ends inclusive. */
function parseFree(text: string): [number, number] {
    const ends = text.split('-').map((t) => {
        const s = t.trim().replace(/^\$/, '');
        const n = parseInt(s.replace(':', ''), 16);
        const f = s.includes(':') ? fileOf(n, map) : n;
        if (f === null || Number.isNaN(f)) throw new Error(`--free ${text}: ${t} is not a ROM address`);
        return f;
    });
    if (ends.length !== 2 || ends[1] < ends[0]) throw new Error(`--free ${text}: want <from>-<to>`);
    return [ends[0], ends[1] + 1];
}

function viaAsar(asm: string): Uint8Array {
    const bin = findAsar(asarBin);
    if (!bin) throw new Error('no Asar binary (put asar on PATH, set ASAR, or pass --asar)');
    const dir = mkdtempSync(join(tmpdir(), 'patch-collisions-'));
    try {
        const rom = join(dir, 'rom.sfc');
        writeFileSync(rom, clean);
        const res = spawnSync(bin, ['--fix-checksum=off', ...defines, resolve(asm), rom], { cwd: dirname(resolve(asm)), encoding: 'utf8' });
        if (res.status !== 0) throw new Error(`Asar failed:\n${(res.stderr || res.stdout).trim()}`);
        return new Uint8Array(readFileSync(rom));
    } finally { rmSync(dir, { recursive: true, force: true }); }
}

function load(file: string): AppliedPatch {
    const bytes = new Uint8Array(readFileSync(file));
    const name = basename(file);
    const ext = extname(file).toLowerCase();
    if (ext === '.ips') {
        const { records } = readIps(bytes);
        return { name, image: applyIps(clean, bytes), writes: records.map((r) => [r.at, r.at + r.bytes.length] as [number, number]) };
    }
    if (ext === '.bps') return { name, image: applyBps(clean, bytes), writes: null };
    if (ext === '.asm' || ext === '.asar') return { name, image: viaAsar(file), writes: null };
    if (['.sfc', '.smc', '.bin', '.rom'].includes(ext)) return { name, image: new Uint8Array(stripCopierHeader(bytes)), writes: null };
    throw new Error(`unknown patch type ${ext || '(none)'}: .ips, .bps, .asm or a patched ROM`);
}

let patches: AppliedPatch[] = [];
let free: Array<[number, number]> = [];
try { free = freeArgs.map(parseFree); } catch (e) { console.error((e as Error).message); process.exit(2); }
let failed = false;
for (const file of files.slice(1)) {
    try { patches.push(load(file)); } catch (e) { failed = true; console.error(`${file}: ${(e as Error).message}`); }
}
if (failed) process.exit(2);

const hex = (n: number, w: number) => n.toString(16).toUpperCase().padStart(w, '0');
const at = (f: number) => { const bus = busOf(f, map); return `$${hex(f, 6)}${bus !== null ? ` ($${hex(bus >> 16, 2)}:${hex(bus & 0xffff, 4)})` : ''}`; };
const isBad = (c: Collision) => c.kind === 'conflict' || c.kind === 'revert';
const bytesText = (b: number[]) => (b.length > 16 ? `${b.slice(0, 16).map((v) => hex(v, 2)).join(' ')} …` : b.map((v) => hex(v, 2)).join(' ')) || '(past the end)';

function print(r: Report) {
    const width = Math.max(5, ...r.patches.map((p) => p.name.length));
    const bad = r.collisions.filter(isBad).length;
    const count = (k: string) => r.collisions.filter((c) => c.kind === k).length;
    console.log(`\n${bad} collision${bad === 1 ? '' : 's'} (${count('conflict')} conflict, ${count('revert')} revert); ` +
        `${count('same')} same-value overlap${count('same') === 1 ? '' : 's'}; checksum ${count('checksum') ? 'rewritten by several (recompute after merging)' : 'untouched'}`);
    for (const c of r.collisions) {
        if (c.kind === 'checksum' || (c.kind === 'same' && !showSame)) continue;
        console.log(`\n${c.kind.toUpperCase()} file ${at(c.at)}${c.length > 1 ? ` - $${hex(c.at + c.length - 1, 6)}` : ''}, ${c.length} byte${c.length > 1 ? 's' : ''}`);
        console.log(`  ${'clean'.padEnd(width)} ${bytesText(c.clean)}`);
        for (const p of c.patches) console.log(`  ${p.name.padEnd(width)} ${bytesText(p.bytes)}`);
    }
    if (count('same') && !showSame) console.log(`\n(--same lists the same-value overlaps)`);
}

function printCorrection(c: Correction, before: number) {
    console.log(`\n--autocorrect: ${before} collision${before === 1 ? '' : 's'} before, ${c.moves.length} piece${c.moves.length === 1 ? '' : 's'} moved`);
    for (const m of c.moves) {
        console.log(`\nMOVED ${m.patch}: ${m.span} bytes ${at(m.from)} -> ${at(m.to)}`);
        for (const w of m.rewrites) console.log(`  ${w.kind === 'long' ? 'pointer' : 'bank   '} at ${at(w.at)}: ${hex(w.was, w.kind === 'long' ? 6 : 2)} -> ${hex(w.now, w.kind === 'long' ? 6 : 2)}`);
        for (const w of m.warnings) console.log(`  CHECK ${w}`);
    }
    for (const s of c.stuck) console.log(`\nSTUCK ${s}`);
}

const first = findCollisions(clean, patches);
let correction: Correction | null = null;
if (fixing) { correction = autocorrect(clean, patches, map, free); patches = correction.patches; }
const report = fixing ? findCollisions(clean, patches) : first;
const left = report.collisions.filter(isBad).length;

if (!json) {
    console.log(`ROM ${basename(romFile)}: ${clean.length} bytes${map ? `, ${layoutName(map)}` : ', map unknown'}`);
    for (const p of report.patches) console.log(`  ${p.name}: owns ${p.bytes} bytes${p.size !== clean.length ? `, ROM size ${p.size}` : ''}`);
    if (correction) printCorrection(correction, first.collisions.filter(isBad).length);
    print(report);
}

const written: string[] = [];
if (outArg || fixing || fixChecksum) {
    const out = resolve(outArg ?? join(REPO, 'out/patch-collisions/merged.sfc'));
    if (left && !force) {
        if (!json) console.log(`\nNot writing ${out}: ${left} collision${left === 1 ? '' : 's'} left (--force writes it anyway).`);
    } else {
        let merged = mergePatches(clean, patches);
        const header = readHeader(merged);
        if (fixChecksum && header) {
            // A grown ROM (Asar stops at its last byte) is padded to the next size the header can name.
            let log2 = header.romSizeLog2Kb;
            while (log2 < 0x10 && (1024 << log2) < merged.length) log2++;
            if (merged.length > clean.length && merged.length < (1024 << log2)) {
                const padded = new Uint8Array(1024 << log2);
                padded.set(merged);
                merged = padded;
            }
            merged[header.offset + 0x17] = log2;
            writeChecksum(merged, header.offset + 0x1c);
        } else if (fixChecksum) console.error('--fixchecksum: no cartridge header found; checksum not written');
        mkdirSync(dirname(out), { recursive: true });
        writeFileSync(out, merged);
        written.push(out);
        for (const m of correction?.moves ?? []) {
            const p = patches.find((q) => q.name === m.patch)!;
            const ips = join(dirname(out), `${basename(p.name, extname(p.name))}.moved.ips`);
            if (written.includes(ips)) continue;
            writeFileSync(ips, ipsDiff(clean, p.image));
            written.push(ips);
        }
        if (!json) console.log(`\nWrote ${written.join(', ')}${fixChecksum && header ? ' (checksum written)' : ''}`);
    }
}

if (json) console.log(JSON.stringify({ rom: basename(romFile), ...report, autocorrect: correction && { moves: correction.moves, stuck: correction.stuck }, written }, null, 1));
process.exit(left ? 1 : 0);
