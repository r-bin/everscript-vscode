// Gate G1 for every bound routine: the C, run from real entry states, leaves exactly the state the ROM's own bytes
// leave (docs/reverse-engineering/c-to-rom.md §4, §10).
//
// 1. Capture: the 2:20 reference (power-on, no input) runs in snes9x with an exec breakpoint on each bound routine;
//    a fixed sample of entries (the first ones and a deterministic spread over the run) is kept: registers (D from
//    the save state) and all 128 KB of WRAM. Where no NMI comes between entry and return, snes9x's own state after
//    the return is kept too (the oracle). Cached in out/c-to-rom/states/ (derived from the ROM: never committed).
// 2. Run each entry state on src/platform/snes/cpu65816.ts twice, vanilla image and C image, until the routine
//    returns (S rises above its entry value).
// 3. Compare A X Y S D DB P PB PC, all WRAM except the dead stack (bytes below the entry S that either run pushed),
//    and the I/O writes in order. The oracle check compares the vanilla run with snes9x the same way.
// 4. Mutation: flip one operand bit of the vanilla routine's first instruction that has an operand; the comparison
//    must notice on some state, or the states do not exercise the routine.
// 5. Fuzz: from every captured state, variants with random registers, flags and direct page (`--fuzz N`, 16 each)
//    reach the paths the reference never takes; both images must still agree where the ROM returns.
//    A file's SOE_FUZZ_A(mask, value) limits them to the entries its C describes; its SOE_FUZZ_WRAM(address, bytes)
//    lines name the variables it reads outside the direct page, which are then random as well (a flight that never
//    moves in any recording: $80:DB36 only ever saw a movement of 0).
//   node tools/c-to-rom/g1.mts [--rom <clean rom>] [--samples 48] [--frames 8414] [--fuzz 16] [--fresh]
//                              [--trace name:index[:variant]] [--optimize] [name ...]
// --optimize checks the SOE_OPTIMIZE variants instead of the documented code.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join, basename } from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { REPO, boot, coreId, stripHeader, hex, WRAM_SIZE, REFERENCE_FRAMES, type Core } from './emu.mts';
import { buildImage, bindings, sourceFiles, OUT, type Binding } from './build.mts';
import { disassemble, walk, cdlFor } from './disasm.mts';

const require = createRequire(import.meta.url);
const { Cpu65816 } = require('../../dist/platform/snes/cpu65816');
const { SnesBus } = require('../../dist/platform/snes/snes-bus');
const T = require('../../dist/platform/tas/movie');

const STATE_D = 98;        // the save state's ICPU.Registers block starts at 92: PB DB P A D S X Y PC
const KEEP_FIRST = 8;
const CAPTURE_BATCH = 24;      // routines per capture run, leaving breakpoints for their pending returns

export interface Regs { a: number; x: number; y: number; s: number; d: number; db: number; p: number; pb: number; pc: number }
export interface Sample { frame: number; regs: Regs; wram: Uint8Array; after?: { regs: Regs; wram: Uint8Array } }
interface Run { regs: Regs; wram: Uint8Array; io: string[]; minS: number; steps: number; error?: string; stackWrite?: boolean /* loads or stores below S, or loads from the C code banks */; wild?: boolean /* ran an RTI: this harness takes no interrupts, so the run jumped through junk */ }

// ---------- capture ----------

function cpuRegs(c: Core, d: number): Regs {
    const r = c.cpu();
    return { a: r.a, x: r.x, y: r.y, s: r.sp, d, db: r.db, p: r.p, pb: r.pb, pc: r.pc & 0xFFFF };
}

function stateD(c: Core): number {
    const M = c.M, p = M._saveState(), heap = (globalThis as any).HEAPU8 as Uint8Array;
    const d = heap[p + STATE_D] | heap[p + STATE_D + 1] << 8;
    if (typeof M._free === 'function') M._free(p);
    return d;
}

/** Deterministic spread: keep the first KEEP_FIRST hits, then every k-th hit with k doubling as the list fills. */
async function capture(rom: Uint8Array, list: Binding[], samples: number, frames: number, movieFile?: string): Promise<Map<number, Sample[]>> {
    const c = await boot(rom);
    const M = c.M;
    let movieFrames: number[] | null = null;
    if (movieFile) {
        const raw = readFileSync(movieFile, 'utf8');
        const movie = T.parseMovie(raw);
        movieFrames = movie.pads;
        frames = Math.min(frames, movie.count);
        if (movie.meta?.sram) {
            const sramBytes = Buffer.from(movie.meta.sram, 'base64');
            const sramPtr = (M as any)._getSpacePtr(3);
            if (sramPtr) (globalThis as any).HEAPU8.set(sramBytes, sramPtr);
        }
    }
    const out = new Map<number, Sample[]>(list.map(b => [b.addr, []]));
    const hits = new Map<number, number>(list.map(b => [b.addr, 0]));
    const stride = new Map<number, number>(list.map(b => [b.addr, 1]));
    const pending = new Map<number, { sample: Sample; s: number; nmi: number; target: number }>();   // return pc -> watch
    let frame = 0;
    for (const b of list) M.addExecBreakpoint(b.addr);
    M.onBreakpointHit = (e: { address: number }) => {
        const w = pending.get(e.address);
        if (w) {
            const r = c.cpu();
            if (r.sp === w.s) {
                pending.delete(e.address);
                if (!list.some(b => b.addr === e.address)) M.removeExecBreakpoint(e.address);
                const wram = c.wram();
                // an NMI between entry and return changes the frame counter: then snes9x is no oracle
                if ((wram[0x100] | wram[0x101] << 8) === w.nmi) w.sample.after = { regs: cpuRegs(c, stateD(c)), wram };
            }
        }
        const b = list.find(x => x.addr === e.address);
        if (!b) return false;
        const n = hits.get(b.addr)! + 1;
        hits.set(b.addr, n);
        const keep = out.get(b.addr)!;
        let k = stride.get(b.addr)!;
        if (keep.length >= samples) {            // full: thin out to every other one, double the stride
            const thin = keep.filter((_, i) => i < KEEP_FIRST || (i - KEEP_FIRST) % 2 === 0);
            keep.length = 0; keep.push(...thin);
            k *= 2; stride.set(b.addr, k);
        }
        if (n > KEEP_FIRST && (n - KEEP_FIRST) % k !== 0) return false;
        const regs = cpuRegs(c, stateD(c));
        const wram = c.wram();
        const sample: Sample = { frame, regs, wram };
        keep.push(sample);
        // the return address on the stack: RTL pops 3 bytes, RTS 2 (same bank)
        const st = (o: number) => wram[(regs.s + o) & 0xFFFF];
        const ret = b.ret === 'RTL'
            ? (st(3) << 16 | ((st(2) << 8 | st(1)) + 1) & 0xFFFF)
            : (regs.pb << 16 | ((st(2) << 8 | st(1)) + 1) & 0xFFFF);
        if (!pending.has(ret)) {
            pending.set(ret, { sample, s: regs.s + (b.ret === 'RTL' ? 3 : 2), nmi: wram[0x100] | wram[0x101] << 8, target: b.addr });
            M.addExecBreakpoint(ret);
        }
        return false;
    };
    for (; frame < frames; frame++) c.frame(movieFrames ? (movieFrames[frame] ?? 0) : 0);
    M.onBreakpointHit = null;
    return out;
}

function cachePath(rom: Uint8Array, b: Binding, samples: number, frames: number, movieFile?: string): string {
    const movieTag = movieFile ? basename(movieFile) : '';
    const key = createHash('sha256').update(rom).update(coreId()).update(`${b.addr} ${b.ret} ${samples} ${frames} ${movieTag}`).digest('hex').slice(0, 16);
    return join(OUT, 'states', `${b.addr.toString(16)}-${key}.bin`);
}

export function findCachePath(rom: Uint8Array, b: Binding, samples: number, frames: number, movieFile?: string): string {
    const expected = cachePath(rom, b, samples, frames, movieFile);
    if (existsSync(expected)) return expected;
    const dir = join(OUT, 'states');
    if (existsSync(dir)) {
        const prefix = `${b.addr.toString(16)}-`;
        const found = readdirSync(dir).find(f => f.startsWith(prefix) && f.endsWith('.bin'));
        if (found) return join(dir, found);
    }
    return expected;
}

function saveSamples(file: string, list: Sample[]): void {
    const meta = list.map(s => ({ frame: s.frame, regs: s.regs, after: s.after ? s.after.regs : null }));
    const head = Buffer.from(JSON.stringify(meta));
    const parts: Uint8Array[] = [Buffer.from(Uint32Array.of(head.length).buffer), head];
    for (const s of list) { parts.push(s.wram); if (s.after) parts.push(s.after.wram); }
    mkdirSync(join(OUT, 'states'), { recursive: true });
    writeFileSync(file, Buffer.concat(parts));
}

export function loadSamples(file: string): Sample[] {
    const buf = readFileSync(file);
    const n = buf.readUInt32LE(0), meta = JSON.parse(buf.subarray(4, 4 + n).toString());
    let at = 4 + n;
    const take = () => { const w = new Uint8Array(buf.subarray(at, at + WRAM_SIZE)); at += WRAM_SIZE; return w; };
    return meta.map((m: any) => {
        const s: Sample = { frame: m.frame, regs: m.regs, wram: take() };
        if (m.after) s.after = { regs: m.after, wram: take() };
        return s;
    });
}

// ---------- fuzz ----------

/** The WRAM a file's SOE_FUZZ_WRAM(address, bytes) lines name ($7E offsets). */
export function fuzzedWram(source: string): { at: number; bytes: number }[] {
    return [...source.matchAll(/SOE_FUZZ_WRAM\(\s*0x([0-9A-Fa-f]+)\s*,\s*(\d+)\s*\)/g)].map(m => ({ at: parseInt(m[1], 16), bytes: +m[2] }));
}

/** Variants of a real entry state: random A, X, Y (8-bit index keeps a 0 high byte), N V Z C, the 256 bytes of the
 * direct page, and `extra` WRAM. Deterministic (seeded by the sample's position). */
export function fuzz(s: Sample, n: number, seed: number, extra: { at: number; bytes: number }[] = []): Sample[] {
    let x = (seed * 2654435761 + 12345) >>> 0;
    const rnd = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x; };
    const out: Sample[] = [];
    for (let i = 0; i < n; i++) {
        const regs = { ...s.regs };
        const x8 = (regs.p & 0x10) !== 0;
        regs.a = rnd() & 0xFFFF;
        regs.x = rnd() & (x8 ? 0xFF : 0xFFFF);
        regs.y = rnd() & (x8 ? 0xFF : 0xFFFF);
        regs.p = (regs.p & ~0xC3) | (rnd() & 0xC3);
        const wram = new Uint8Array(s.wram);
        for (let k = 0; k < 0x100; k++) {
            const at = (regs.d + k) & 0xFFFF;
            if (at < 0x2000 && (at <= regs.s - 0x40 || at > regs.s)) wram[at] = rnd() & 0xFF;   // not the live stack
        }
        for (const e of extra) for (let k = 0; k < e.bytes; k++) wram[(e.at + k) & 0x1FFFF] = rnd() & 0xFF;
        out.push({ frame: s.frame, regs, wram });
    }
    return out;
}

// ---------- run ----------

/** What walk-check.mts watches: each instruction before it runs, each access to I/O (system bank, $2000-$7FFF) in it. */
export interface RunHook { step(pc24: number, op: number, s: number, cpu: any): void; io(off: number, write: boolean, v: number): void }

export function run(image: Uint8Array, s: Sample, limit = 3_000_000, trace?: string[], otherRom?: Uint8Array, ownAddr = -1, hook?: RunHook): Run {
    const bus = new SnesBus(image);
    bus.wram.set(s.wram);
    if ((s.regs.pc === 0xD2F4 || s.regs.pc === 0xD31E) && (s.regs.pb === 0x90 || s.regs.pb === 0xD0)) {
        (bus as any).mulA = s.wram[(s.regs.d + 0x12) & 0x1FFFF];
    }
    const io: string[] = [];
    let stackWrite = false, wild = false;
    const origBusWrite = bus.write.bind(bus);
    bus.write = (a: number, v: number) => {
        const bank = a >> 16, off = a & 0xFFFF;
        const w = (bank & 0x40) === 0 || bank === 0x7E ? off : -1;
        if (w >= 0 && w < cpu.s && w > s.regs.s - 0x200) stackWrite = true;
        origBusWrite(a, v);
    };
    const logged = {
        read: (a: number) => {
            // a load (not a pull: those read at S) from the stack below S: what is there differs by design
            const bank = a >> 16, off = a & 0xFFFF;
            const w = (bank & 0x40) === 0 || bank === 0x7E ? off : -1;
            if (w >= 0 && w < cpu.s && w > s.regs.s - 0x200) stackWrite = true;
            // the 4th MB holds the C code in one image and mirror bytes in the other, and bound entry points hold JML hooks
            if ((bank & 0x3F) >= 0x38 && (bank >= 0xC0 || (bank >= 0x80 && off >= 0x8000))) stackWrite = true;
            if (otherRom && (a < ownAddr || a >= ownAddr + 5) && ((bank & 0x40) !== 0 || off >= 0x8000) && image[a & 0x3FFFFF] !== otherRom[a & 0x3FFFFF]) stackWrite = true;
            if (hook && (bank & 0x40) === 0 && off >= 0x2000 && off < 0x8000) hook.io(off, false, 0);
            if ((bank & 0x40) === 0 && off === 0x2142) return bus.wram[(s.regs.d + 0x9F) & 0x1FFFF];
            return bus.read(a);
        },
        write: (a: number, v: number) => {
            const bank = a >> 16, off = a & 0xFFFF;
            // a store (not a push: those write at S) into the stack below S, where the C keeps its frames
            const w = (bank & 0x40) === 0 || bank === 0x7E ? off : -1;
            if (w >= 0 && w < cpu.s && w > s.regs.s - 0x200) stackWrite = true;
            // every system bank ($00-$3F, $80-$BF) reaches the same I/O: `STA $4202` with DB $80 and soe_io_write16(0x4202) match
            if ((bank & 0x40) === 0 && off >= 0x2000 && off < 0x8000) { io.push(`${hex(off)}=${v.toString(16)}`); hook?.io(off, true, v); }
            bus.write(a, v);
        },
    };
    const cpu = new Cpu65816(logged);
    Object.assign(cpu, { a: s.regs.a, x: s.regs.x, y: s.regs.y, s: s.regs.s, d: s.regs.d, db: s.regs.db, pb: s.regs.pb, pc: s.regs.pc, p: s.regs.p });
    const entryS = s.regs.s;
    let minS = entryS;
    const callS: { s: number; prevS: number }[] = [{ s: entryS, prevS: -1 }];
    try {
        for (let n = 0; ; n++) {
            if (n > limit) throw new Error(`no return after ${limit} instructions`);
            if (trace) {
                const [l] = disassemble(image, cpu.pb << 16 | cpu.pc, 1, (cpu.p & 0x20) !== 0, (cpu.p & 0x10) !== 0);
                trace.push(`${hex(cpu.pb << 16 | cpu.pc)} ${l.text.padEnd(18)} A=${hex(cpu.a, 4)} X=${hex(cpu.x, 4)} Y=${hex(cpu.y, 4)} S=${hex(cpu.s, 4)} D=${hex(cpu.d, 4)} P=${hex(cpu.p, 2)}`);
            }
            const op = bus.read(cpu.pb << 16 | cpu.pc), prevS = cpu.s;
            hook?.step(cpu.pb << 16 | cpu.pc, op, cpu.s, cpu);
            cpu.step();
            if (cpu.s < minS) minS = cpu.s;
            if (op === 0x20 || op === 0xFC || op === 0x22) callS.push({ s: cpu.s, prevS });
            else if (op === 0x60 || op === 0x6B || op === 0x40) {
                if (op === 0x40) wild = true;
                const top = callS.pop();
                if (top && top.prevS >= 0 && cpu.s !== top.prevS) stackWrite = true;
            } else if (callS.length > 0 && cpu.s > callS[callS.length - 1].s) stackWrite = true;
            if (cpu.s > entryS) break;
        }
    } catch (e: any) {
        return { regs: snap(cpu), wram: bus.wram, io, minS, steps: cpu.steps, error: e.message, stackWrite, wild };
    }
    return { regs: snap(cpu), wram: bus.wram, io, minS, steps: cpu.steps, stackWrite, wild };
}

const snap = (c: any): Regs => ({ a: c.a, x: c.x, y: c.y, s: c.s, d: c.d, db: c.db, p: c.p, pb: c.pb, pc: c.pc });

/** The first difference between two end states, or null. Dead stack: bank-0 bytes in (min S, entry S]. */
function diff(x: { regs: Regs; wram: Uint8Array; io?: string[] }, y: { regs: Regs; wram: Uint8Array; io?: string[] }, entryS: number, minS: number): string | null {
    for (const k of ['pc', 'pb', 's', 'a', 'x', 'y', 'p', 'd', 'db'] as const)
        if (x.regs[k] !== y.regs[k]) return `${k.toUpperCase()} ${hex(x.regs[k], 4)} vs ${hex(y.regs[k], 4)}`;
    const bytes: string[] = [];
    for (let i = 0; i < WRAM_SIZE; i++) {
        if (x.wram[i] === y.wram[i] || (i > minS && i <= entryS)) continue;
        bytes.push(`${hex(0x7E0000 + i)} ${x.wram[i].toString(16)} vs ${y.wram[i].toString(16)}`);
        if (bytes.length >= 4) break;
    }
    if (bytes.length) return 'WRAM ' + bytes.join(', ');
    if (x.io && y.io && x.io.join() !== y.io.join()) return `I/O writes ${x.io.slice(0, 6).join(' ')} vs ${y.io.slice(0, 6).join(' ')}`;
    return null;
}

/** Copies of `image`, each with one operand bit of one of the routine's first instructions flipped. */
function mutations(image: Uint8Array, b: Binding, cdl: Uint8Array | null, max = 8): { image: Uint8Array; what: string }[] {
    const out: { image: Uint8Array; what: string }[] = [];
    // the routine's own code first: a walk also lists the code it tails into, which may sit below the entry
    // ($8F:9AC6 jumps to $8F:9937 and $8F:9967) and which its states seldom run
    const body = walk(image, b.addr, cdl).sort((x, y) => Number(x.pc < b.addr) - Number(y.pc < b.addr));
    for (const l of body) {
        if (out.length >= max) break;
        if (l.bytes.length < 2 || /^(B..|BRL|REP|SEP|JSL|JSR|JML|JMP|PEA)/.test(l.text)) continue;
        for (const bit of [0x01, 0x02]) {
            if (out.length >= max) break;
            const m = new Uint8Array(image);
            m[(l.pc & 0x3FFFFF) + 1] ^= bit;
            out.push({ image: m, what: `${hex(l.pc)} ${l.text}, operand bit ${bit === 1 ? 0 : 1} flipped` });
        }
        if (l.bytes.length >= 3 && out.length < max) {
            const m2 = new Uint8Array(image);
            m2[(l.pc & 0x3FFFFF) + 2] ^= 0x01;
            out.push({ image: m2, what: `${hex(l.pc)} ${l.text}, operand bit 8 flipped` });
        }
    }
    if (!out.length) {
        for (const l of body) {
            if (out.length >= max) break;
            if (l.bytes.length === 1 && /^(SEC|CLC|TAX|TXA|TAY|TYA|TYX|TXY|INX|DEX|INY|DEY|INC|DEC|ASL|LSR|TDC|XBA)$/.test(l.text.split(" ")[0])) {
                const m = new Uint8Array(image);
                m[l.pc & 0x3FFFFF] = 0xEA; // NOP
                out.push({ image: m, what: `${hex(l.pc)} ${l.text}, replaced with NOP` });
            } else if (/^PEA/.test(l.text) && l.bytes.length >= 3) {
                const m1 = new Uint8Array(image);
                m1[(l.pc & 0x3FFFFF) + 1] ^= 0x01;
                out.push({ image: m1, what: `${hex(l.pc)} ${l.text}, low operand bit 0 flipped` });
                const m2 = new Uint8Array(image);
                m2[(l.pc & 0x3FFFFF) + 2] ^= 0x01;
                out.push({ image: m2, what: `${hex(l.pc)} ${l.text}, high operand bit 0 flipped` });
            }
        }
    }
    return out;
}

// ---------- main ----------

if (import.meta.url === `file://${process.argv[1]}`) {
    const a = process.argv.slice(2), opt = (n: string) => { const i = a.indexOf('--' + n); return i < 0 ? null : a.splice(i, 2)[1]; };
    const fresh = a.includes('--fresh'), captureOnly = a.includes('--capture-only'), optimize = a.includes('--optimize');
    const romPath: string = require('../rom').baseRomOrExit('evermore', opt('rom'));
    const movieOpt = opt('movie');
    let frames = Number(opt('frames') || 0);
    if (!frames) {
        if (movieOpt) {
            const raw = readFileSync(movieOpt, 'utf8');
            const movie = T.parseMovie(raw);
            frames = movie.count;
        } else {
            frames = REFERENCE_FRAMES;
        }
    }
    const samples = Number(opt('samples') || 48), fuzzN = Number(opt('fuzz') ?? 16);
    const traceArg = opt('trace');
    const names = a.filter(x => !x.startsWith('--'));
    const rom = stripHeader(new Uint8Array(readFileSync(romPath)));
    const list = bindings(sourceFiles()).filter(b => !names.length || names.includes(b.name));
    const toCapture = list.filter(b => fresh || !existsSync(findCachePath(rom, b, samples, frames, movieOpt ?? undefined)));
    if (captureOnly) {
        // child: one batch (the core allows 64 exec breakpoints: the routines plus their pending returns)
        const got = await capture(rom, toCapture, samples, frames, movieOpt ?? undefined);
        for (const b of toCapture) saveSamples(cachePath(rom, b, samples, frames, movieOpt ?? undefined), got.get(b.addr)!);
        process.exit(0);
    }
    if (toCapture.length) {
        console.log(`capturing entry states of ${toCapture.length} routine(s) over ${frames} frames …`);
        const batches: Binding[][] = [];
        for (let i = 0; i < toCapture.length; i += CAPTURE_BATCH) batches.push(toCapture.slice(i, i + CAPTURE_BATCH));
        await Promise.all(batches.map(batch => new Promise<void>((resolve, reject) => {
            const args = [process.argv[1], '--capture-only', '--rom', romPath, '--samples', String(samples), '--frames', String(frames), ...(movieOpt ? ['--movie', movieOpt] : []), ...(fresh ? ['--fresh'] : []), ...batch.map(b => b.name)];
            const p = spawn(process.execPath, args, { stdio: ['ignore', 'inherit', 'inherit'] });
            p.on('exit', code => (code === 0 ? resolve() : reject(new Error(`capture of ${batch.map(b => b.name).join(' ')}: exit ${code}`))));
        })));
    }
    const built = await buildImage(rom, undefined, { optimize });
    const vanilla: Uint8Array = require('../table-hack/tables').build(rom, []).image;
    const cdl = cdlFor(rom);
    if (traceArg) {
        // --trace <name>:<state index>[:<fuzz variant>]: both instruction traces of one entry state
        const [tn, ti, tk] = traceArg.split(':');
        const b = list.find(x => x.name === tn)!;
        let st = loadSamples(findCachePath(rom, b, samples, frames, movieOpt ?? undefined))[Number(ti || 0)];
        if (tk !== undefined) st = fuzz(st, fuzzN, b.addr ^ Number(ti), fuzzedWram(readFileSync(join(REPO, b.file), 'utf8')))[Number(tk)];
        const dp = Array.from(st.wram.subarray(st.regs.d, st.regs.d + 0x100), v => v.toString(16).padStart(2, '0'));
        for (let row = 0; row < 0x100; row += 32) console.log(`DP+${row.toString(16).padStart(2, '0')}: ${dp.slice(row, row + 32).join(' ')}`);
        for (const [label, img] of [['ROM', vanilla], ['C', built.image]] as const) {
            const t: string[] = [];
            const res = run(img, st, 100_000, t);
            console.log(`--- ${label}: ${t.length} instructions${res.error ? ', ' + res.error : ''}`);
            console.log(t.slice(0, 400).join('\n'));
        }
        process.exit(0);
    }
    const lines = ['# G1: bound C routines against the ROM', '', `Reference: power-on, no input, ${frames} frames. ${samples} sampled entry states per routine. Code: ${optimize ? 'SOE_OPTIMIZE variants' : 'documented (default)'}.`, '',
        '| routine | states | interpreter = snes9x | C = ROM | fuzzed: C = ROM | mutation caught | instructions per call, ROM / C |', '|---|---|---|---|---|---|---|'];
    let failed = 0;
    for (const b of list) {
        const ss = loadSamples(findCachePath(rom, b, samples, frames, movieOpt ?? undefined));
        let oracle = 0, oracleN = 0, ok = 0, firstFail = '', oracleFail = '', romSteps = 0, cSteps = 0;
        let mutCaught = false;
        const muts = mutations(vanilla, b, cdl);
        let waits = 0;   // real states the ROM itself does not return from in the harness (a wait on the NMI: the VRAM queue)
        for (const s of ss) {
            const v = run(vanilla, s);
            if (v.error && /^no return after/.test(v.error)) { waits++; continue; }
            const c = run(built.image, s, Math.max(3_000_000, v.steps * 64));   // a long loop (the LZSS decompressor)
            const minS = Math.min(v.minS, c.minS);
            romSteps += v.steps; cSteps += c.steps;
            if (s.after) {
                oracleN++;
                const d = v.error || diff(v, s.after, s.regs.s, Math.min(v.minS, s.regs.s - 0x200));
                if (!d) oracle++; else if (!oracleFail) oracleFail = `frame ${s.frame}: ${d}`;
            }
            const d = v.error ? `vanilla: ${v.error}` : c.error ? `C: ${c.error}` : diff(v, c, s.regs.s, minS);
            if (!d) ok++; else if (!firstFail) firstFail = `frame ${s.frame}, entry ${JSON.stringify(s.regs)}: ${d}`;
            for (const mut of mutCaught ? [] : muts) {
                const m = run(mut.image, s);
                if (m.error || diff(v, m, s.regs.s, Math.min(v.minS, m.minS))) { mutCaught = true; break; }
            }
        }
        let fz = 0, fzN = 0, fuzzFail = '', mutFuzz = false;
        // SOE_FUZZ_A(mask, value): the C describes entries with (A & mask) == value; the rest are not the routine's.
        const fuzzA = /SOE_FUZZ_A\(\s*0x([0-9A-Fa-f]+)\s*,\s*0x([0-9A-Fa-f]+)\s*\)/.exec(readFileSync(join(REPO, b.file), 'utf8'));
        const only = fuzzA ? { mask: parseInt(fuzzA[1], 16), value: parseInt(fuzzA[2], 16) } : null;
        const extra = fuzzedWram(readFileSync(join(REPO, b.file), 'utf8'));
        ss.forEach((s0, i) => {
            for (const [k, s] of fuzz(s0, fuzzN, b.addr ^ i, extra).entries()) {
                if (only && (s.regs.a & only.mask) !== only.value) continue;
                const v = run(vanilla, s, 200_000, undefined, built.image, b.addr);
                // no return from this state, it uses the stack below S, or it left through an RTI (a junk pointer: a fuzzed
                // record's behaviour sent $8F:CC1E's JMP ($CBE0,x) to one)
                if (v.error || v.stackWrite || v.wild) continue;
                fzN++;
                // the C may run 50x the ROM's instructions (a byte loop with exact flags): a long fuzzed loop needs more than 4M
                const c = run(built.image, s, Math.max(4_000_000, v.steps * 64));
                const d = c.error ? `C: ${c.error}` : diff(v, c, s.regs.s, Math.min(v.minS, c.minS));
                if (!d) fz++; else if (!fuzzFail) fuzzFail = `fuzzed state ${b.name}:${i}:${k} (frame ${s.frame}), entry ${JSON.stringify(s.regs)}: ${d}`;
                // the real states may never take the mutated path: then a fuzzed one must show it
                for (const mut of mutCaught || mutFuzz ? [] : muts) {
                    const m = run(mut.image, s, 200_000);
                    if (m.error || diff(v, m, s.regs.s, Math.min(v.minS, m.minS))) { mutFuzz = true; break; }
                }
            }
        });
        const compared = ss.length - waits;
        const pass = ok === compared && compared > 0 && (mutCaught || mutFuzz) && oracle === oracleN && fz === fzN;
        if (!pass) failed++;
        lines.push(`| \`${b.name}\` ${hex(b.addr)} | ${compared}${waits ? ` (+${waits} the ROM waits on the NMI)` : ''} | ${oracle}/${oracleN} | ${ok}/${compared} | ${fz}/${fzN} | ${muts.length ? (mutCaught ? 'yes' : mutFuzz ? 'yes (fuzzed)' : '**no**') : 'no operand'} | ${(romSteps / Math.max(1, compared)).toFixed(0)} / ${(cSteps / Math.max(1, compared)).toFixed(0)} |`);
        if (firstFail) lines.push(`|  | C differs | ${firstFail.replace(/\|/g, '/')} | | | | |`);
        if (fuzzFail) lines.push(`|  | fuzzed: C differs | ${fuzzFail.replace(/\|/g, '/')} | | | | |`);
        if (oracleFail) lines.push(`|  | interpreter differs | ${oracleFail.replace(/\|/g, '/')} | | | | |`);
    }
    lines.push('', failed ? `**${failed} routine(s) fail G1.**` : `All ${list.length} routine(s) pass G1.`);
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, 'G1.md'), lines.join('\n') + '\n');
    console.log(lines.join('\n'));
    process.exit(failed ? 1 : 0);
}
