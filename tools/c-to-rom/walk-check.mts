// Walk check: the SOE_AT marks of each bound C routine against the path the ROM routine takes, from G1's entry states.
//
// The recomp charges a C run by walking the ROM's bytes from mark to mark (SecretOfEvermoreRecomp src/soe_cost.c): a
// conditional branch is taken exactly when its target is the next mark, the walk to an I/O access or a call goes on with
// the last mark still the target, and a return at depth 0 ends it. A wrong mark charges another path than the asm's: its
// cycles, pushes and calls. G1 cannot see that (its C image has no marks) and a replay sees it only as a desync, often
// far away. This runs both, on each sampled entry state:
//   - the vanilla routine on cpu65816.ts: the instructions it runs (the path);
//   - a C image built with SOE_MARK_TRACE (soe.h: each mark a store to $21FC): the C's events in order, marks, I/O
//     accesses, calls into ROM code (soe_call_rtl/rts), STP, block moves;
// then replays the walk's rules over the vanilla path with the C's events and names the first instruction where the walk
// would leave it (a branch it takes that the ROM did not take, or the other way round; an event it never reaches).
//
// The fuzzed states of G1 (--fuzz N each, default 16) count too, where the vanilla routine returns from them and G1
// keeps them (no stack use below S, no read of code the two images do not share).
// --explain prints the C events and the ROM path of the first difference.
//
//   node tools/c-to-rom/walk-check.mts [--rom <clean rom>] [--samples N] [--fuzz N] [name ...]   (after g1.mts captured the states)
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { stripHeader, hex, REFERENCE_FRAMES } from './emu.mts';
import { buildImage, bindings, sourceFiles, OUT, type Binding } from './build.mts';
import { run, loadSamples, findCachePath, fuzz, fuzzedWram, type Sample } from './g1.mts';

const require = createRequire(import.meta.url);
const { OPCODES, MODE_SIZE } = require('../../dist/platform/snes/opcodes-65816');

const CODE_BANKS = new Set([0xF8, 0xF9, 0xFA, 0xFB, 0xFC, 0xFD, 0xFE, 0xFF]);   // build.mts's
const MARK = 0x21FC;
const CONDITIONAL = new Set([0x10, 0x30, 0x50, 0x70, 0x90, 0xB0, 0xD0, 0xF0]);

/** One instruction the vanilla routine ran. */
interface Step { pc: number; op: number; len: number; s: number; io: number }
type Event = { k: 'mark'; pc: number } | { k: 'io'; addr: number } | { k: 'call'; target: number } | { k: 'stp' } | { k: 'move' };

function length(op: number, p: number): number {
    const mode = OPCODES[op].mode as string;
    if (mode === 'immM') return p & 0x20 ? 2 : 3;
    if (mode === 'immX') return p & 0x10 ? 2 : 3;
    return 1 + MODE_SIZE[mode];                 // MODE_SIZE counts the operand bytes
}

/** The vanilla path: every instruction, its length and S before it, the first I/O address it touched. */
function vanillaPath(image: Uint8Array, s: Sample, other?: Uint8Array, own = -1): { path: Step[]; error?: string; stackWrite?: boolean; wild?: boolean } {
    const path: Step[] = [];
    const r = run(image, s, other ? 200_000 : 400_000, undefined, other, own, {   // a fuzzed state: G1's limit
        step(pc, op, sp, cpu) { path.push({ pc, op, len: length(op, cpu.p), s: sp, io: -1 }); },
        io(off) { const last = path[path.length - 1]; if (last && last.io < 0) last.io = off; },
    });
    return { path, error: r.error, stackWrite: r.stackWrite, wild: r.wild };
}

/** The C's events: marks, I/O from the C code, calls into ROM code, STP, block moves. */
function cEvents(image: Uint8Array, s: Sample, sym: Record<string, number>, limit = 4_000_000): { events: Event[]; error?: string } {
    const events: Event[] = [];
    let inC = false, ioThisStep = false, markLo = -1, callS = -1;   // callS: S in a call into ROM code (its own marks are not ours)
    const calls = new Set([sym.soe_call_rtl, sym.soe_call_rts].filter(x => x !== undefined));
    const moves = new Set([sym.soe_mvn_7e, sym.soe_mvp_7e].filter(x => x !== undefined));
    const r = run(image, s, limit, undefined, undefined, -1, {
        step(pc, _op, sp, cpu) {
            if (callS >= 0 && sp > callS) callS = -1;              // back from soe_call_rtl/rts
            inC = CODE_BANKS.has(pc >> 16) && callS < 0; ioThisStep = false;
            if (!inC) return;
            if (calls.has(pc)) { events.push({ k: 'call', target: (cpu.x & 0xFF) << 16 | cpu.a }); callS = sp; inC = false; }
            else if (pc === sym.soe_stp) events.push({ k: 'stp' });
            else if (moves.has(pc)) events.push({ k: 'move' });
        },
        io(off, write, v) {
            if (!inC) return;
            if (write && off === MARK) { markLo = v; return; }
            if (write && off === MARK + 1) { events.push({ k: 'mark', pc: markLo | v << 8 }); return; }
            if (!ioThisStep) { ioThisStep = true; events.push({ k: 'io', addr: off }); }
        },
    });
    return { events, error: r.error };
}

const same = (a: number, b: number) => (a & 0xFFFF) === (b & 0xFFFF) && ((a >> 16) & 0x3F) === ((b >> 16) & 0x3F);
const show = (st: Step | undefined) => st ? hex(st.pc) : 'the end';

/** Replays the walk (soe_cost.c) over the vanilla path with the C's events; null when it follows the path to the end. */
function replay(path: Step[], events: Event[], image: Uint8Array): string | null {
    let i = 0, want = 0, landed = false, marked = false, depth = 0, started = false;
    const rom8 = (a: number) => image[a & 0x3FFFFF];
    // one instruction, as the walk takes it; an error when it leaves the vanilla path
    const step = (): string | null => {
        const st = path[i];
        if (!st) return 'walked past the end of the vanilla path';
        const next = path[i + 1];
        if (CONDITIONAL.has(st.op)) {
            const target = (st.pc & 0xFF0000) | ((st.pc + 2 + ((rom8(st.pc + 1) << 24) >> 24)) & 0xFFFF);
            const walkTakes = (target & 0xFFFF) === want, romTook = !!next && next.pc === target && target !== st.pc + 2;
            if (walkTakes !== romTook) return `${hex(st.pc)}: the walk ${walkTakes ? 'takes' : 'does not take'} the branch to ${hex(target & 0xFFFF, 4)} (next mark ${hex(want, 4)}), the ROM ${romTook ? 'took' : 'did not take'} it`;
        }
        if (st.op === 0x20 || st.op === 0x22 || st.op === 0xFC) depth++;
        if (st.op === 0x60 || st.op === 0x6B) {
            // an RTS to an address the routine pushed itself: the recomp's walk goes on at the mark ($8C:9A09)
            if (depth === 0 && want && next && (next.pc & 0xFFFF) === want) { i++; return null; }
            if (depth === 0) { i++; return want ? `${hex(st.pc)}: a return at depth 0 with a mark still ahead (${hex(want, 4)})` : null; }
            depth--;
        }
        if ((st.op === 0x54 || st.op === 0x44)) while (path[i + 1] && path[i + 1].pc === st.pc) i++;   // MVN/MVP: one walk step
        i++;
        return null;
    };
    for (const e of events) {
        if (e.k === 'mark') {
            want = e.pc;
            if (!started) {
                started = true;
                if ((path[0].pc & 0xFFFF) !== e.pc) return `the first mark ${hex(e.pc, 4)} is not the entry ${hex(path[0].pc)}`;
                continue;
            }
            if (landed && path[i] && (path[i].pc & 0xFFFF) === e.pc) { landed = false; marked = true; continue; }
            landed = false;
            for (let n = 0; ; n++) {
                const err = step(); if (err) return err;
                if (path[i] && (path[i].pc & 0xFFFF) === e.pc) { marked = true; break; }
                if (!path[i] || n > 4096) return `mark ${hex(e.pc, 4)} not reached (the ROM went on at ${show(path[i])})`;
            }
        } else if (e.k === 'io') {
            for (let n = 0; ; n++) {
                const st = path[i];
                if (!st || n > 4096) return `I/O $${hex(e.addr, 4)} not reached`;
                if (st.io === e.addr || (st.io >= 0 && (st.io & 0xFFFF) === e.addr)) { i++; landed = true; marked = false; break; }
                landed = false;
                const err = step(); if (err) return err;
            }
        } else if (e.k === 'call') {
            for (let n = 0; ; n++) {
                const st = path[i];
                if (!st || n > 4096) return `call to ${hex(e.target)} not reached`;
                if ((n > 0 || landed || marked) && same(st.pc, e.target)) return null;     // a tail, fallen into or marked: the ROM code finishes it
                marked = false;
                const bank = st.pc & 0xFF0000;
                const to = st.op === 0x22 ? rom8(st.pc + 1) | rom8(st.pc + 2) << 8 | rom8(st.pc + 3) << 16
                    : st.op === 0x20 ? bank | rom8(st.pc + 1) | rom8(st.pc + 2) << 8 : st.op === 0xFC ? e.target : -1;
                if (to >= 0 && same(to, e.target)) {
                    const sBefore = st.s, ret = (st.pc & 0xFF0000) | ((st.pc + st.len) & 0xFFFF);
                    i++;
                    while (path[i] && !(path[i].s === sBefore && path[i].pc === ret)) i++;
                    if (!path[i]) return `the call to ${hex(e.target)} at ${hex(st.pc)} never came back in the vanilla run`;
                    landed = true;
                    break;
                }
                const tail = (st.op === 0x4C && same(bank | rom8(st.pc + 1) | rom8(st.pc + 2) << 8, e.target))
                    || (st.op === 0x5C && same(rom8(st.pc + 1) | rom8(st.pc + 2) << 8 | rom8(st.pc + 3) << 16, e.target))
                    || (st.op === 0x80 && same(bank | ((st.pc + 2 + ((rom8(st.pc + 1) << 24) >> 24)) & 0xFFFF), e.target))
                    || (st.op === 0x82 && same(bank | ((st.pc + 3 + ((rom8(st.pc + 1) | rom8(st.pc + 2) << 8) << 16 >> 16)) & 0xFFFF), e.target));
                if (tail) return null;
                landed = false;
                const err = step(); if (err) return err;
            }
        } else if (e.k === 'stp') {
            for (let n = 0; ; n++) {
                const st = path[i];
                if (!st || n > 4096) return 'STP, BRK or COP not reached';
                if (st.op === 0xDB || st.op === 0x00 || st.op === 0x02) return null;
                landed = false;
                const err = step(); if (err) return err;
            }
        } else if (e.k === 'move') {
            for (let n = 0; ; n++) {
                const st = path[i];
                if (!st || n > 4096) return 'block move not reached';
                if (st.op === 0x54 || st.op === 0x44) { landed = false; const err = step(); if (err) return err; break; }
                landed = false;
                const err = step(); if (err) return err;
            }
        }
    }
    want = 0;
    for (let n = 0; i < path.length; n++) {
        const st = path[i];
        const err = step(); if (err) return err;
        if (depth === 0 && (st.op === 0x60 || st.op === 0x6B) && i >= path.length) return null;
        if (n > 8192) return 'no return after the last mark';
    }
    return i === path.length ? null : `the walk ended at ${show(path[i - 1])}, the ROM ran on to ${show(path[path.length - 1])}`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const a = process.argv.slice(2), opt = (n: string) => { const i = a.indexOf('--' + n); return i < 0 ? null : a.splice(i, 2)[1]; };
    const romPath: string = require('../rom').baseRomOrExit('evermore', opt('rom'));
    const samples = Number(opt('samples') || 48), fuzzN = Number(opt('fuzz') ?? 16), explain = a.includes('--explain');
    const names = a.filter(x => !x.startsWith('--'));
    const rom = stripHeader(new Uint8Array(readFileSync(romPath)));
    const all = bindings(sourceFiles());
    const list = all.filter(b => !names.length || names.includes(b.name))
        .filter(b => /SOE_AT(_LOOP)?\(/.test(readFileSync(join(process.cwd(), b.file), 'utf8')));
    const built = await buildImage(rom, join(OUT, 'obj-marks'), { marks: true });
    const vanilla: Uint8Array = require('../table-hack/tables').build(rom, []).image;
    const lines = ['# Walk check: SOE_AT marks against the ROM path (G1 entry states)', '', '| routine | states | walk follows the ROM | first difference |', '|---|---|---|---|'];
    let bad = 0, none = 0;
    for (const b of list) {
        const file = findCachePath(rom, b, samples, REFERENCE_FRAMES);
        if (!existsSync(file)) { none++; lines.push(`| \`${b.name}\` | 0 | no G1 states (run g1.mts ${b.name}) | |`); continue; }
        const real = loadSamples(file);
        // as G1: SOE_FUZZ_A(mask, value) keeps the fuzzed entries the C describes
        const fuzzA = /SOE_FUZZ_A\(\s*0x([0-9A-Fa-f]+)\s*,\s*0x([0-9A-Fa-f]+)\s*\)/.exec(readFileSync(join(process.cwd(), b.file), 'utf8'));
        const extra = fuzzedWram(readFileSync(join(process.cwd(), b.file), 'utf8'));
        const fuzzed = real.flatMap((s, i) => fuzz(s, fuzzN, b.addr ^ i, extra))
            .filter(s => !fuzzA || (s.regs.a & parseInt(fuzzA[1], 16)) === parseInt(fuzzA[2], 16));
        const ss = [...real, ...fuzzed];
        let ok = 0, first = '';
        const realIo = new Set<number>();
        for (const [n, s] of ss.entries()) {
            const v = n < real.length ? vanillaPath(vanilla, s) : vanillaPath(vanilla, s, built.image, b.addr);
            if (v.error) { ok++; continue; }                     // no return from this state in the vanilla run: nothing to walk
            if (n >= real.length && (v.stackWrite || v.wild)) { ok++; continue; }   // a fuzzed state G1 skips too (stack below S, other code, an RTI)
            const c = cEvents(built.image, s, built.symbols, Math.max(4_000_000, v.path.length * 64));   // as G1: the C may run 50x the ROM
            // a fuzzed index that lands a table access in the I/O window ($2000-$7FFF with DB a system bank: open bus, an
            // APU port mirror): I/O no real state does, which the recomp's soe_bus stops at and the game never does
            if (n < real.length) for (const e of c.events) { if (e.k === 'io') realIo.add(e.addr & 0xFFFF); }
            else if (c.events.some(e => e.k === 'io' && !realIo.has(e.addr & 0xFFFF))) { ok++; continue; }
            const d = c.error ? `C: ${c.error}` : replay(v.path, c.events, vanilla);
            if (!d) ok++; else if (!first) {
                first = `frame ${s.frame}: ${d}`;
                if (explain && !c.error) {                       // the first difference, with what led to it
                    console.log(`${b.name}, frame ${s.frame}: ${d}\nC events: ${c.events.map(e => e.k === 'mark' ? hex(e.pc, 4) : e.k === 'io' ? `io ${hex(e.addr, 4)}` : e.k === 'call' ? `call ${hex(e.target)}` : e.k).join(' ')}`);
                    console.log(`ROM path: ${v.path.map(st => hex(st.pc & 0xFFFF, 4)).join(' ')}`);
                }
            }
        }
        if (ok < ss.length) bad++;
        lines.push(`| \`${b.name}\` ${hex(b.addr)} | ${ss.length} | ${ok}/${ss.length} | ${first.replace(/\|/g, '/')} |`);
    }
    lines.push('', `${list.length - bad - none} of ${list.length} marked routine(s) walk the ROM path on every state; ${bad} do not; ${none} without states.`);
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, 'walk-check.md'), lines.join('\n') + '\n');
    console.log(lines.filter(l => !/\| (\d+)\/\1 \|/.test(l) || l.startsWith('#')).join('\n'));
    process.exitCode = bad ? 1 : 0;
}
