// Lists where patches meant to go into the same ROM collide: bytes two patches both write. Every patch is
// applied alone to the clean ROM, then their footprints are compared (collisions.mts). The goal is 0.
//
//   node tools/patch-collisions/patch-collisions.mts <rom> <patch>... [--json] [--same] [--asar <bin>] [-D<def>...]
//   npm run patch:collisions -- <rom> <patch>...
//
// Patches: .ips (records: also bytes written back unchanged), .bps (CRC-checked against the ROM),
// .asm / .asar (assembled by Asar onto a copy of the ROM, checksum fixing off), or a patched ROM
// (.sfc / .smc / .bin: its difference from the clean ROM). A copier header is dropped from every ROM.
// Exit: 0 no conflict, 1 a conflict or revert, 2 a patch could not be read.
// How to read the result: .agents/skills/patch-collisions/SKILL.md.

import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { findAsar } from '../open-evermore/asar-project.mts';
import { busOf, findCollisions } from './collisions.mts';
import type { AppliedPatch, Collision, Report } from './collisions.mts';

const require = createRequire(import.meta.url);
const { applyBps, applyIps, readIps, layoutName, stripCopierHeader } = require('../../dist/platform') as typeof import('../../src/platform/index.ts');

const USAGE = 'usage: patch-collisions.mts <rom> <patch>... [--json] [--same] [--asar <bin>] [-D<name>[=<value>]...]';

const args = process.argv.slice(2);
const flag = (f: string) => { const k = args.indexOf(f); if (k < 0) return false; args.splice(k, 1); return true; };
const option = (f: string) => { const k = args.indexOf(f); if (k < 0) return undefined; const v = args[k + 1]; args.splice(k, 2); return v; };
const json = flag('--json'), showSame = flag('--same'), asarBin = option('--asar');
const defines = args.filter((a) => a.startsWith('-D'));
const files = args.filter((a) => !a.startsWith('-D'));
if (files.length < 2 || files.some((a) => a.startsWith('--'))) { console.error(USAGE); process.exit(2); }

const romFile = files[0];
const clean = stripCopierHeader(new Uint8Array(readFileSync(romFile)));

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

const patches: AppliedPatch[] = [];
let failed = false;
for (const file of files.slice(1)) {
    try { patches.push(load(file)); } catch (e) { failed = true; console.error(`${file}: ${(e as Error).message}`); }
}
if (failed) process.exit(2);

const report = findCollisions(clean, patches);
const bad = report.collisions.filter((c) => c.kind === 'conflict' || c.kind === 'revert');

const hex = (n: number, w: number) => n.toString(16).toUpperCase().padStart(w, '0');
const where = (c: Collision) => {
    const bus = busOf(c.at, report.map);
    const end = c.at + c.length - 1;
    return `file $${hex(c.at, 6)}${c.length > 1 ? `-$${hex(end, 6)}` : ''}${bus !== null ? ` (bus $${hex(bus >> 16, 2)}:${hex(bus & 0xffff, 4)})` : ''}, ${c.length} byte${c.length > 1 ? 's' : ''}`;
};
const bytesText = (b: number[]) => (b.length > 16 ? `${b.slice(0, 16).map((v) => hex(v, 2)).join(' ')} …` : b.map((v) => hex(v, 2)).join(' ')) || '(past the end)';

function print(r: Report) {
    const width = Math.max(5, ...r.patches.map((p) => p.name.length));
    console.log(`ROM ${basename(romFile)}: ${clean.length} bytes${r.map ? `, ${layoutName(r.map)}` : ', map unknown'}`);
    for (const p of r.patches) console.log(`  ${p.name}: owns ${p.bytes} bytes${p.size !== clean.length ? `, ROM size ${p.size}` : ''}`);
    const count = (k: string) => r.collisions.filter((c) => c.kind === k).length;
    console.log(`\n${bad.length} collision${bad.length === 1 ? '' : 's'} (${count('conflict')} conflict, ${count('revert')} revert); ` +
        `${count('same')} same-value overlap${count('same') === 1 ? '' : 's'}; checksum ${count('checksum') ? 'rewritten by several (recompute after merging)' : 'untouched'}`);
    for (const c of r.collisions) {
        if (c.kind === 'checksum' || (c.kind === 'same' && !showSame)) continue;
        console.log(`\n${c.kind.toUpperCase()} ${where(c)}`);
        console.log(`  ${'clean'.padEnd(width)} ${bytesText(c.clean)}`);
        for (const p of c.patches) console.log(`  ${p.name.padEnd(width)} ${bytesText(p.bytes)}`);
    }
    if (count('same') && !showSame) console.log(`\n(--same lists the same-value overlaps)`);
}

if (json) console.log(JSON.stringify({ rom: basename(romFile), ...report }, null, 1));
else print(report);
process.exit(bad.length ? 1 : 0);
