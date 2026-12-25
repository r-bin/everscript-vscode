// A first draft of a routine's register-exact C, from its asm (docs/reverse-engineering/c-to-rom.md §10a): SOE_BIND, the marks (SOE_AT,
// SOE_AT_LOOP, SOE_PUSH, SOE_LOAD), I/O through soe_io_*, bound callees by name, the flags someone reads, and structured
// control flow (if, do/while, for, switch-free). Names come from what the project already knows: the routine's knowledge entry,
// soe_ram.h, the ROM data entries. It invents none: an address nobody has named stays an address.
//
// The draft is the asm's meaning, not its transcript: registers are written only where the asm's value lives on, a flag only
// where a branch, a call, a push or the caller reads it. G1 and walk-check are its proof; this file is not one.
//
//   node tools/c-to-rom/draft.mts [--out <dir>] [--stdout] [--force] <name | bus address> ...
//   node tools/c-to-rom/draft.mts <new name>=<bus address>              a point inside a routine (an interrupt handler behind its REP)
//   node tools/c-to-rom/draft.mts --replace <name | bus address> ...     the drafted body into the file that binds the routine already
//
// How it works: the blocks reachable from the entry (branches, jumps, falling through; another routine's entry ends the path as a
// tail), register and flag liveness on the asm, symbolic values inside a block, everything alive stored in the record at a block's
// end, then the dominator tree as nested C. What it cannot say (TCS, PER, RTI, a jump table it does not know, a width it cannot
// tell) it refuses with the address.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { REPO, stripHeader } from './emu.mts';
import { cdlFor, tableCases, walk } from './disasm.mts';
import { bindings, sourceFiles, type Binding } from './build.mts';
import { dbIo, dbRelative, dbRisky, dbUnmapped } from './manifest.mts';

const require = createRequire(import.meta.url);
const { OPCODES, MODE_SIZE } = require('../../dist/platform/snes/opcodes-65816') as { OPCODES: { mnemonic: string; mode: string }[]; MODE_SIZE: Record<string, number | string> };

export class Refuse extends Error {}
class Loose extends Error {}
class Again extends Error {}   // a push turned out to be written to on the stack: the analysis starts over, knowing it
const H = (v: number, n: number) => (v >>> 0).toString(16).toUpperCase().padStart(n, '0');
const bus = (off: number) => 0x800000 | (off & 0x3FFFFF);

// ---- What the project knows -------------------------------------------------------------------------------------------------

export interface Routine { name: string; addr: number; end: number; title: string }
/** Open Evermore's code kind: one routine per file, its first line the title, its second the span. */
export function routines(): Routine[] {
    const dir = join(REPO, 'out/open-evermore/code'), out: Routine[] = [];
    for (const f of readdirSync(dir)) {
        if (!f.endsWith('.asm')) continue;
        const t = readFileSync(join(dir, f), 'utf8').split('\n', 2);
        const m = /\$([0-9A-F]{2}):([0-9A-F]{4})-\$([0-9A-F]{2}):([0-9A-F]{4})/.exec(t[1] ?? '');
        if (!m) continue;
        out.push({ name: f.slice(0, -4), addr: parseInt(m[1] + m[2], 16), end: parseInt(m[3] + m[4], 16), title: (t[0] ?? '').replace(/^;\s*/, '').replace(/\s*\(\$[^)]*\)\s*$/, '') });
    }
    return out;
}

const KNOWLEDGE = join(REPO, 'src/games/evermore/localizations/knowledge');
/** The prose of a routine's knowledge entry: its first paragraph, without links and lists. */
function knowledge(name: string): { text: string; confidence: string } | null {
    const f = join(KNOWLEDGE, 'routines', name + '.md');
    if (!existsSync(f)) return null;
    const [, fm = '', body = ''] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(readFileSync(f, 'utf8')) ?? [];
    const para = body.split(/\n\s*\n/).map(p => p.trim()).find(p => p && !/^(#|-|\||`{3}|Previously|\*)/.test(p)) ?? '';
    return { text: para.replace(/\s*\n\s*/g, ' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\//g, '* /').replace(/\*\*/g, ''), confidence: /^confidence:\s*(\S+)/m.exec(fm)?.[1] ?? '' };
}

interface Named { name: string; size: number }
/** soe_ram.h: WRAM offset to name; the smallest entry that holds an address wins. */
function ramNames(): Map<number, Named> {
    const t = readFileSync(join(REPO, 'reconstructed-c/include/soe_ram.h'), 'utf8'), m = new Map<number, Named>();
    for (const x of t.matchAll(/^#define (\w+)_ADDR 0x([0-9A-F]+)u\n#define \1_SIZE (\d+)/gm)) {
        const at = parseInt(x[2], 16), size = +x[3], old = m.get(at);
        if (!old || size < old.size) m.set(at, { name: x[1], size });
    }
    return m;
}
/** ROM data entries (tables): bus address to name. */
function romNames(): Map<number, { name: string; title: string }> {
    const m = new Map<number, { name: string; title: string }>();
    for (const kind of ['tables', 'data', 'rom']) {
        const dir = join(KNOWLEDGE, kind);
        if (!existsSync(dir)) continue;
        for (const f of readdirSync(dir)) {
            if (!f.endsWith('.md')) continue;
            const t = readFileSync(join(dir, f), 'utf8'), a = /^addr:\s*"?([0-9A-Fa-f]{6})/m.exec(t), n = /^name:\s*(\w+)/m.exec(t);
            if (a && n) m.set(parseInt(a[1], 16) & 0x3FFFFF, { name: n[1], title: (/^title:\s*(.*)$/m.exec(t)?.[1] ?? '').replace(/^"|"$/g, '') });
        }
    }
    return m;
}

export interface Project {
    rom: Uint8Array; cdl: Uint8Array | null; ram: Map<number, Named>; tables: Map<number, { name: string; title: string }>;
    byAddr: Map<number, Routine>; bound: Map<number, Binding>;
    /** Entries something calls (JSR, JSL), jumps to from another bank, or reaches by no visible flow (a table's handlers). */
    called: Set<number>;
    /** Targets of a JSR, of a JSL: how a routine is entered, which frame its return takes. */
    jsr: Set<number>; jsl: Set<number>;
    /** Clocks a direct call of this bound C may take at most (null: a loop, no bound). */
    bounds: Map<number, number | null>;
    /** Rows whose DB-relative operands need no gate on the entry DB. */
    freeDb: Set<number>;
}

const isRec = (p: Project, at: number) => !!p.cdl && (at & 0x3FFFFF) < p.cdl.length && (p.cdl[at & 0x3FFFFF] & 0x01) !== 0;

/** Everything the drafts share, read once. */
export function loadProject(): Project {
    const rom = stripHeader(new Uint8Array(readFileSync(require('../rom').baseRomOrExit('evermore'))));
    const cdl = cdlFor(rom), list = routines(), byAddr = new Map(list.map(r => [r.addr & 0x3FFFFF, r]));
    const called = new Set<number>(), flowed = new Set<number>(), jsr = new Set<number>(), jsl = new Set<number>();
    for (const r of list) {
        const f = cdl ? cdl[r.addr & 0x3FFFFF] : 0;
        for (const l of walk(rom, r.addr, cdl, !!(f & 0x20), !!(f & 0x10), 4000)) {
            if (l.pc < r.addr || l.pc > r.end) continue;
            const op = l.bytes[0], w = l.bytes[1] | (l.bytes[2] ?? 0) << 8, bank = l.pc & 0xFF0000;
            if (op === 0x20) { called.add((bank | w) & 0x3FFFFF); jsr.add((bank | w) & 0x3FFFFF); }
            if (op === 0x22) jsl.add((w | l.bytes[3] << 16) & 0x3FFFFF);
            if (op === 0x22 || op === 0x5C) called.add((w | l.bytes[3] << 16) & 0x3FFFFF);
            if (op === 0x4C) flowed.add((bank | w) & 0x3FFFFF);
            const mode = OPCODES[op].mode;
            if (mode === 'rel8') flowed.add((bank | ((l.pc + 2 + ((l.bytes[1] << 24) >> 24)) & 0xFFFF)) & 0x3FFFFF);
            if (op === 0x82) flowed.add((bank | ((l.pc + 3 + ((w << 16) >> 16)) & 0xFFFF)) & 0x3FFFFF);
            if (![0x60, 0x6B, 0x40, 0x80, 0x82, 0x4C, 0x5C, 0x6C, 0x7C, 0xDC, 0xDB, 0x00].includes(op)) flowed.add((l.pc + l.bytes.length) & 0x3FFFFF);
        }
    }
    for (const r of list) if (!flowed.has(r.addr & 0x3FFFFF)) called.add(r.addr & 0x3FFFFF);
    const bound = new Map(bindings(sourceFiles()).map(b => [b.addr & 0x3FFFFF, b]));
    const freeDb = new Set<number>(), bounds = new Map<number, number | null>(), mf = join(REPO, 'out/recomp/asar/recomp/bindings.json');
    if (existsSync(mf)) for (const b of (JSON.parse(readFileSync(mf, 'utf8')) as { bindings: { entry: string | number; bound: number | null; moves_stack?: boolean; wdb?: boolean; sdb?: boolean }[] }).bindings) {
        if (!b.wdb && !b.sdb && !b.any_db) freeDb.add((typeof b.entry === 'number' ? b.entry : parseInt(b.entry.replace(/[^0-9A-Fa-f]/g, ''), 16)) & 0x3FFFFF);
        bounds.set((typeof b.entry === 'number' ? b.entry : parseInt(b.entry.replace(/[^0-9A-Fa-f]/g, ''), 16)) & 0x3FFFFF, b.moves_stack ? null : b.bound);
    }
    return { rom, cdl, ram: ramNames(), tables: romNames(), byAddr, bound, called, jsr, jsl, bounds, freeDb };
}

// ---- Blocks -----------------------------------------------------------------------------------------------------------------

interface Ins { pc: number; op: number; mn: string; mode: string; v: number; len: number; m8: boolean; x8: boolean; next: number }
type End = { k: 'br'; taken: number; not: number; ins: Ins } | { k: 'go'; to: number } | { k: 'ret'; ins: Ins } | { k: 'tail'; to: number; ins: Ins | null }
    | { k: 'table'; ins: Ins; cases: [number, number][] } | { k: 'stp'; ins: Ins } | { k: 'rom'; ins: Ins };
interface Block { at: number; ins: Ins[]; end: End; m8: boolean; x8: boolean; preds: number[]; succ: number[] }

const COND: Record<number, true> = { 0x10: true, 0x30: true, 0x50: true, 0x70: true, 0x90: true, 0xB0: true, 0xD0: true, 0xF0: true };

function decode(p: Project, pc: number, m8: boolean, x8: boolean): Ins {
    const at = pc & 0x3FFFFF, op = p.rom[at], f = p.cdl && at < p.cdl.length ? p.cdl[at] : 0;
    if (f & 1) { m8 = !!(f & 0x20); x8 = !!(f & 0x10); }
    const { mnemonic: mn, mode } = OPCODES[op];
    let size = MODE_SIZE[mode] as number | string;
    if (size === 'M') size = m8 ? 1 : 2;
    if (size === 'X') size = x8 ? 1 : 2;
    let v = 0;
    for (let i = 0; i < (size as number); i++) v |= p.rom[at + 1 + i] << (8 * i);
    const len = 1 + (size as number);
    return { pc, op, mn, mode, v: v >>> 0, len, m8, x8, next: (pc & 0xFF0000) | ((pc + len) & 0xFFFF) };
}

/** Is this address another routine, which a jump or a fall-through enters as a tail? */
function isOther(p: Project, at: number, entry: number, inline: Set<number>): boolean {
    const o = at & 0x3FFFFF;
    return o !== (entry & 0x3FFFFF) && !inline.has(o) && (p.bound.has(o) || (p.byAddr.has(o) && p.called.has(o)));
}

function blocks(p: Project, entry: number, inline: Set<number>): Map<number, Block> {
    const f = p.cdl ? p.cdl[entry & 0x3FFFFF] : 0;
    const all = new Map<number, Ins>(), leaders = new Set<number>([entry]), todo: [number, boolean, boolean][] = [[entry, !!(f & 0x20), !!(f & 0x10)]];
    const ends = new Map<number, End>();                                   // by the pc of the last instruction
    while (todo.length) {
        let [pc, m8, x8] = todo.pop()!;
        for (;;) {
            const seen = all.get(pc);
            if (seen) { if (!isRec(p, pc) && (seen.m8 !== m8 || seen.x8 !== x8)) throw new Refuse(`two widths at $${H(pc, 6)}`); break; }
            const i = decode(p, pc, m8, x8);
            all.set(pc, i);
            m8 = i.m8; x8 = i.x8;
            if (all.size > 3000) throw new Refuse('more than 3000 instructions');
            if (i.mn === 'REP') { if (i.v & 0x20) m8 = false; if (i.v & 0x10) x8 = false; }
            if (i.mn === 'SEP') { if (i.v & 0x20) m8 = true; if (i.v & 0x10) x8 = true; }
            const bank = pc & 0xFF0000, go = (to: number): End => {
                if (isOther(p, to, entry, inline)) return { k: 'tail', to, ins: i };
                leaders.add(to); todo.push([to, m8, x8]);
                return { k: 'go', to };
            };
            if (COND[i.op]) {
                const t = bank | ((i.next + ((i.v << 24) >> 24)) & 0xFFFF);
                for (const to of [t, i.next]) { leaders.add(to); if (!isOther(p, to, entry, inline)) todo.push([to, m8, x8]); }
                ends.set(pc, { k: 'br', taken: t, not: i.next, ins: i });
                break;
            }
            if (i.op === 0x80) { ends.set(pc, go(bank | ((i.next + ((i.v << 24) >> 24)) & 0xFFFF))); break; }
            if (i.op === 0x82) { ends.set(pc, go(bank | ((i.next + ((i.v << 16) >> 16)) & 0xFFFF))); break; }
            if (i.op === 0x4C) { ends.set(pc, go(bank | i.v)); break; }
            if (i.op === 0x5C) { ends.set(pc, (i.v & 0x3F0000) === (pc & 0x3F0000) ? go(bank | (i.v & 0xFFFF)) : { k: 'tail', to: i.v, ins: i }); break; }
            if (i.op === 0x60 || i.op === 0x6B) { ends.set(pc, { k: 'ret', ins: i }); break; }
            if (i.op === 0x7C) {
                const me = p.byAddr.get(entry & 0x3FFFFF), own = !!me && !!p.cdl && (pc & 0x3FFFFF) >= (me.addr & 0x3FFFFF) && (pc & 0x3FFFFF) <= (me.end & 0x3FFFFF);
                const cases = own ? tableCases(p.rom, p.cdl!, pc, i.v) : [];   // another routine's table: a jump out of this one
                for (const [, to] of cases) {
                    const o = to & 0x3FFFFF;
                    if (!p.bound.has(o) && !p.jsr.has(o) && !p.jsl.has(o)) inline.add(o);   // a handler only this jump reaches: part of the routine
                    leaders.add(to);
                    if (!isOther(p, to, entry, inline)) todo.push([to, m8, x8]);
                }
                ends.set(pc, { k: 'table', ins: i, cases });
                break;
            }
            if (i.op === 0xDB || i.op === 0x00 || i.op === 0x02) { ends.set(pc, { k: 'stp', ins: i }); break; }
            if (i.op === 0x40 || i.op === 0x6C || i.op === 0xDC) { ends.set(pc, { k: 'rom', ins: i }); break; }   // RTI, a jump through RAM: the ROM's
            if ([0x62, 0xCB, 0xFB, 0x42].includes(i.op)) throw new Refuse(`${i.mn} at $${H(pc, 6)}`);
            if (isOther(p, i.next, entry, inline)) { ends.set(pc, { k: 'tail', to: i.next, ins: null }); break; }
            pc = i.next;
        }
    }
    const out = new Map<number, Block>();
    for (const at of leaders) {
        const first = all.get(at);
        if (!first) {                                                       // a branch straight to another routine
            const f0 = p.cdl ? p.cdl[at & 0x3FFFFF] : 0;
            out.set(at, { at, ins: [], end: { k: 'tail', to: at, ins: null }, m8: !!(f0 & 0x20), x8: !!(f0 & 0x10), preds: [], succ: [] });
            continue;
        }
        const list: Ins[] = [];
        let pc = at, end: End | undefined;
        for (;;) {
            const i = all.get(pc);
            if (!i) throw new Refuse(`no code at $${H(pc, 6)}`);
            end = ends.get(pc);
            if (!end || end.k === 'tail' && end.ins === null) list.push(i);
            if (end) break;
            pc = i.next;
            if (leaders.has(pc)) { end = { k: 'go', to: pc }; break; }
        }
        out.set(at, { at, ins: list, end: end!, m8: first.m8, x8: first.x8, preds: [], succ: [] });
    }
    for (const b of out.values()) {
        b.succ = b.end.k === 'br' ? (b.end.taken === b.end.not ? [b.end.not] : [b.end.taken, b.end.not]) : b.end.k === 'go' ? [b.end.to] : b.end.k === 'table' ? [...new Set(b.end.cases.map(c => c[1]))] : [];
        for (const s of b.succ) out.get(s)!.preds.push(b.at);
    }
    return out;
}

// ---- Liveness ---------------------------------------------------------------------------------------------------------------

const AL = 1, AH = 2, X = 4, Y = 8, FN = 16, FV = 32, FZ = 64, FC = 128, XI = 256, YI = 512;
const A = AL | AH, NZ = FN | FZ, ALLF = FN | FV | FZ | FC, ALL = A | X | Y | ALLF;

function modeUse(i: Ins): number {
    if (['dpx', 'absx', 'longx', 'idpx', 'iabsx'].includes(i.mode)) return X | XI;
    if (['dpy', 'absy', 'idpy', 'ildpy', 'isry'].includes(i.mode)) return Y | YI;
    return 0;
}
/** What an instruction reads and what it writes, registers and flags. */
function usedef(i: Ins): [number, number] {
    const a = i.m8 ? AL : A, mu = modeUse(i), acc = i.mode === 'acc';
    switch (i.mn) {
        case 'LDA': return [mu, a | NZ];
        case 'STA': return [mu | a, 0];
        case 'LDX': return [mu, X | XI | NZ];
        case 'LDY': return [mu, Y | YI | NZ];
        case 'STX': return [mu | X, 0];
        case 'STY': return [mu | Y, 0];
        case 'STZ': return [mu, 0];
        case 'ADC': case 'SBC': return [mu | a | FC, a | ALLF];
        case 'AND': case 'ORA': case 'EOR': return [mu | a, a | NZ];
        case 'CMP': return [mu | a, NZ | FC];
        case 'CPX': return [X, NZ | FC];
        case 'CPY': return [Y, NZ | FC];
        case 'BIT': return [mu | a, i.mode === 'immM' ? FZ : NZ | FV];
        case 'TSB': case 'TRB': return [a, FZ];
        case 'INC': case 'DEC': return acc ? [a, a | NZ] : [mu, NZ];
        case 'INA': case 'DEA': return [a, a | NZ];
        case 'ASL': case 'LSR': return acc ? [a, a | NZ | FC] : [mu, NZ | FC];
        case 'ROL': case 'ROR': return acc ? [a | FC, a | NZ | FC] : [mu | FC, NZ | FC];
        case 'INX': case 'DEX': return [X, X | XI | NZ];
        case 'INY': case 'DEY': return [Y, Y | YI | NZ];
        case 'TAX': return [i.x8 ? AL : A, X | XI | NZ];
        case 'TAY': return [i.x8 ? AL : A, Y | YI | NZ];
        case 'TXA': return [X, a | NZ];
        case 'TYA': return [Y, a | NZ];
        case 'TXY': return [X, Y | YI | NZ];
        case 'TYX': return [Y, X | XI | NZ];
        case 'TDC': return [0, A | NZ];
        case 'TCD': return [A, NZ];
        case 'TCS': return [A, 0];
        case 'TXS': return [X, 0];
        case 'TSC': return [0, A | NZ];
        case 'TSX': return [0, X | XI | NZ];
        case 'XBA': return [A, A | NZ];
        case 'PHA': return [a, 0];
        case 'PHX': return [X, 0];
        case 'PHY': return [Y, 0];
        case 'PHP': return [ALLF, 0];
        case 'PLA': return [0, a | NZ];
        case 'PLX': return [0, X | XI | NZ];
        case 'PLY': return [0, Y | YI | NZ];
        case 'PLP': return [0, ALLF];
        case 'PLB': case 'PLD': return [0, NZ];
        case 'CLC': case 'SEC': return [0, FC];
        case 'CLV': return [0, FV];
        case 'REP': case 'SEP': return [i.mn === 'SEP' && i.v & 0x10 ? X | Y : 0, (i.v & 1 ? FC : 0) | (i.v & 2 ? FZ : 0) | (i.v & 0x40 ? FV : 0) | (i.v & 0x80 ? FN : 0)];
        case 'MVN': case 'MVP': return [A | X | Y, A | X | Y | XI | YI];
        case 'JSR': case 'JSL': return [ALL | (i.mode === 'iabsx' ? X | XI : 0), ALL | XI | YI];
        default: return [0, 0];
    }
}
const BRANCH_USE: Record<number, number> = { 0x10: FN, 0x30: FN, 0x50: FV, 0x70: FV, 0x90: FC, 0xB0: FC, 0xD0: FZ, 0xF0: FZ };

interface Live { after: Map<Ins, number>; out: Map<number, number>; in: Map<number, number> }
function liveness(bs: Map<number, Block>, exact: Set<number>): Live {
    const lin = new Map<number, number>(), out = new Map<number, number>(), after = new Map<Ins, number>();
    for (let changed = true; changed;) {
        changed = false;
        for (const b of [...bs.values()].reverse()) {
            let l = b.end.k === 'br' ? BRANCH_USE[b.end.ins.op] : b.end.k === 'go' ? 0 : ALL | (b.end.k === 'table' ? XI : 0);
            let o = 0;
            for (const s of b.succ) o |= lin.get(s) ?? 0;
            out.set(b.at, b.succ.length ? o : ALL);
            l |= o;
            for (let k = b.ins.length - 1; k >= 0; k--) {
                const i = b.ins[k], [u, d] = usedef(i);
                after.set(i, l);
                l = (l & ~d) | u;
            }
            if (exact.has(b.at)) l |= ALL;
            if (lin.get(b.at) !== l) { lin.set(b.at, l); changed = true; }
        }
    }
    return { after, out, in: lin };
}

// ---- Values -----------------------------------------------------------------------------------------------------------------

interface Ref { space: 'dp' | 'ram' | 'any'; at: number | null; w: number }       // a memory read inside a value
/** A value the C can write down: its text now, what the text reads, and how it was made. Shared by reference: a register and
 * the flags of its load are one object, so storing it in the record renames it for both. */
interface Val { t: string; p: number; w: 8 | 16; c?: number; wide?: boolean; regs: Set<string>; mem: Ref[]; op?: string; l?: Val; r?: Val; raw?: number }
const PREC: Record<string, number> = { '*': 8, '+': 7, '-': 7, '<<': 6, '>>': 6, '&': 3, '^': 2, '|': 1 };
const PRIMARY = 10;

const num = (v: number, w: number) => v < 10 ? `${v}u` : w === 8 ? `0x${H(v, 2)}u` : `0x${H(v, 4)}u`;
const konst = (v: number, w: 8 | 16): Val => ({ t: num(v, w), p: PRIMARY, w, c: v, regs: new Set(), mem: [] });
const atom = (t: string, w: 8 | 16, regs: string[] = [], mem: Ref[] = []): Val => ({ t, p: PRIMARY, w, regs: new Set(regs), mem });
const join2 = (a: Val, b: Val) => ({ regs: new Set([...a.regs, ...b.regs]), mem: [...a.mem, ...b.mem] });
/** The value cut to its width, where C's int arithmetic may have left more. */
const cut = (v: Val): string => v.wide ? `(uint${v.w}_t)(${v.t})` : v.t;
const operand = (v: Val, op: string, right: boolean): string => {
    if (v.wide && ['>>', '&&', '<', '=='].includes(op)) return cut(v);
    if (v.p === PRIMARY) return v.t;
    if (!right && v.op === op && '+&|^'.includes(op)) return v.t;
    if (!right && (op === '+' || op === '-') && (v.op === '+' || v.op === '-')) return v.t;
    return `(${v.t})`;
};
function bin(op: string, a: Val, b: Val, w: 8 | 16): Val {
    const mask = w === 8 ? 0xFF : 0xFFFF;
    if (a.c !== undefined && b.c !== undefined) {
        const x = a.c, y = b.c;
        const v = op === '+' ? x + y : op === '-' ? x - y : op === '&' ? x & y : op === '|' ? x | y : op === '^' ? x ^ y : op === '<<' ? x << y : x >> y;
        return konst(v & mask, w);
    }
    if (op === '&' && b.c !== undefined && b.c === mask) return a;
    if (op === '&' && b.c === 0 && a.op !== 'io') return konst(0, w);
    if ((op === '+' || op === '-' || op === '|' || op === '^' || op === '<<' || op === '>>') && b.c === 0) return a;
    if ((op === '<<' || op === '>>') && a.op === op && a.r?.c !== undefined && b.c !== undefined && !(op === '>>' && a.l!.wide)) return bin(op, a.l!, konst(a.r.c + b.c, 8), w);
    if ((op === '+' || op === '-') && (a.op === '+' || a.op === '-') && a.r?.c !== undefined && b.c !== undefined) {
        const s = (a.op === '+' ? a.r.c : -a.r.c) + (op === '+' ? b.c : -b.c);
        return s === 0 ? a.l! : bin(s > 0 ? '+' : '-', a.l!, konst(Math.abs(s) & mask, w), w);
    }
    if (op === '&' && a.op === '&' && a.r?.c !== undefined && b.c !== undefined) return bin('&', a.l!, konst(a.r.c & b.c, w), w);
    if (op === '&' && a.op === 'xba' && b.c === 0xFF) return bin('>>', a.l!, konst(8, 8), w);
    if (op === '&' && a.op === 'xba' && b.c === 0xFF00) return bin('<<', a.l!, konst(8, 8), w);
    const wide = op === '+' || op === '-' || op === '<<' ? true : op === '&' ? !!(a.wide && b.wide) || (a.wide === true && b.c === undefined) : op === '>>' ? false : !!(a.wide || b.wide);
    return { t: `${operand(a, op, false)} ${op} ${op === '<<' || op === '>>' ? String(b.c ?? b.t) : operand(b, op, true)}`, p: PREC[op], w, wide, op, l: a, r: b, ...join2(a, b) };
}

interface Cond { t: string; not: string; regs: Set<string>; mem: Ref[] }
const pbit = (bit: string): Cond => ({ t: `r->p & ${bit}`, not: `!(r->p & ${bit})`, regs: new Set(['p']), mem: [] });
type Flag = { k: 'p' } | { k: 'nz'; v: Val } | { k: 'cmp'; a: Val; b: Val } | { k: 'k'; c: boolean } | { k: 'cond'; c: Cond } | { k: 'and'; a: Val; b: Val };
const IN_P: Flag = { k: 'p' };

// ---- One routine ------------------------------------------------------------------------------------------------------------

interface Slot { name: string; byte: number; of: number; c?: number; kind: string; m8?: boolean; x8?: boolean }   // one byte on the stack
type Stmt = string | { if: string; not: string; then: Stmt[]; else: Stmt[] } | { loop: Stmt[] } | { do: Stmt[]; while: string } | { label: number } | { goto: number }
    | { brk: true } | { cont: true } | { ret: true };

const isIoAddr = (a: number) => (a >= 0x2100 && a < 0x2184) || a === 0x4016 || a === 0x4017 || (a >= 0x4200 && a < 0x4220) || (a >= 0x4300 && a < 0x4380);
const IO_NAMES: Record<number, string> = { 0x2100: 'INIDISP', 0x2101: 'OBSEL', 0x2102: 'OAMADDL', 0x2104: 'OAMDATA', 0x2105: 'BGMODE', 0x2106: 'MOSAIC', 0x2107: 'BG1SC', 0x2108: 'BG2SC', 0x2109: 'BG3SC', 0x210A: 'BG4SC', 0x210B: 'BG12NBA', 0x210C: 'BG34NBA', 0x210D: 'BG1HOFS', 0x210E: 'BG1VOFS', 0x210F: 'BG2HOFS', 0x2110: 'BG2VOFS', 0x2111: 'BG3HOFS', 0x2112: 'BG3VOFS', 0x2113: 'BG4HOFS', 0x2114: 'BG4VOFS', 0x2115: 'VMAIN', 0x2116: 'VMADDL', 0x2118: 'VMDATAL', 0x2119: 'VMDATAH', 0x211A: 'M7SEL', 0x211B: 'M7A', 0x211C: 'M7B', 0x211D: 'M7C', 0x211E: 'M7D', 0x211F: 'M7X', 0x2120: 'M7Y', 0x2121: 'CGADD', 0x2122: 'CGDATA', 0x2123: 'W12SEL', 0x2124: 'W34SEL', 0x2125: 'WOBJSEL', 0x2126: 'WH0', 0x2127: 'WH1', 0x2128: 'WH2', 0x2129: 'WH3', 0x212A: 'WBGLOG', 0x212B: 'WOBJLOG', 0x212C: 'TM', 0x212D: 'TS', 0x212E: 'TMW', 0x212F: 'TSW', 0x2130: 'CGWSEL', 0x2131: 'CGADSUB', 0x2132: 'COLDATA', 0x2133: 'SETINI', 0x2134: 'MPYL', 0x2135: 'MPYM', 0x2136: 'MPYH', 0x2137: 'SLHV', 0x2138: 'OAMDATAREAD', 0x2139: 'VMDATALREAD', 0x213B: 'CGDATAREAD', 0x213C: 'OPHCT', 0x213D: 'OPVCT', 0x213E: 'STAT77', 0x213F: 'STAT78', 0x2140: 'APUIO0', 0x2141: 'APUIO1', 0x2142: 'APUIO2', 0x2143: 'APUIO3', 0x2180: 'WMDATA', 0x2181: 'WMADDL', 0x2183: 'WMADDH', 0x4200: 'NMITIMEN', 0x4201: 'WRIO', 0x4202: 'WRMPYA', 0x4203: 'WRMPYB', 0x4204: 'WRDIVL', 0x4206: 'WRDIVB', 0x4207: 'HTIMEL', 0x4209: 'VTIMEL', 0x420B: 'MDMAEN', 0x420C: 'HDMAEN', 0x420D: 'MEMSEL', 0x4210: 'RDNMI', 0x4211: 'TIMEUP', 0x4212: 'HVBJOY', 0x4214: 'RDDIVL', 0x4216: 'RDMPYL', 0x4217: 'RDMPYH', 0x4218: 'JOY1L', 0x421A: 'JOY2L' };

export interface Draft { name: string; addr: number; ret: 'RTL' | 'RTS'; file: string; text: string; inlined: number[]; gotos: number; insns: number; callees: number[]; romCalls: number[]; loops: number; defs: string[]; protos: string[]; func: string }

class Drafter {
    private bs: Map<number, Block>;
    private live!: Live;
    private exact = new Set<number>();
    private heads = new Set<number>();
    private uses = new Set<string>();                       // #define lines, I/O names
    private protos = new Map<string, string>();
    private vars = new Map<string, string>();               // local variables: name to type
    private varReads = new Map<string, number>();
    private temps = 0;
    private callees = new Set<number>();
    private romCalls = new Set<number>();
    private stackIn = new Map<number, Slot[]>();
    private dbIn = new Map<number, number | null>();
    private pIn = new Map<number, [boolean, boolean]>();
    private siteName = new Map<number, string>();
    // the block being written
    private out: Stmt[] = [];
    private a: { k: 'r' } | { k: 'full'; v: Val } | { k: 'lo'; v: Val } = { k: 'r' };
    private x: Val | null = null;
    private y: Val | null = null;
    private n: Flag = IN_P; private z: Flag = IN_P; private c: Flag = IN_P; private v: Flag = IN_P;
    private stack: Slot[] = [];
    private db: number | null = null;
    private pm = false; private px = false;                 // the M and X bits r->p holds
    private notes = 0;
    private extra: Val[] = [];
    private liveNow = ALL;
    private entryA = true; private entryX = true; private entryY = true;
    private ptrRead = new Set<number>();
    private text = '';
    private inlined = new Set<number>();

    private p: Project; private entry: number; private name: string;
    constructor(p: Project, entry: number, name: string, inline: Set<number>) {
        this.p = p; this.entry = entry; this.name = name;
        this.bs = blocks(p, entry, new Set(inline));
        for (const at of this.bs.keys()) if (at !== entry && p.byAddr.has(at & 0x3FFFFF) && this.bs.get(at)!.ins.length) this.inlined.add(at);
        for (;;) try { this.flow(); break; } catch (e) {
            if (!(e instanceof Loose || e instanceof Again)) throw e;
            this.bs = blocks(p, entry, new Set(inline));
            if (e instanceof Loose) this.loose = true;                         // its depth follows the data (an expression evaluator): the walk's stack
            this.eager = false;
            this.stackIn.clear(); this.dbIn.clear(); this.pIn.clear(); this.pushConst.clear(); this.siteName.clear(); this.under.clear();
        }
        for (const b of this.bs.values()) b.preds = [];
        for (const b of this.bs.values()) for (const s of b.succ) this.bs.get(s)!.preds.push(b.at);
        const far = [...this.bs.values()].filter(b => b.ins.some(i => this.under.has(i) || i.mn === 'TCS' || i.mn === 'TXS')).map(b => b.at);
        while (far.length) for (const s of this.bs.get(far.pop()!)!.succ) if (!this.movedIn.has(s)) { this.movedIn.add(s); far.push(s); }
        this.order();
        if (this.heads.size) this.eager = true;                                // the C may stop at a loop head: M and X in r->p are the asm's there
        this.ret = this.retKind();
    }
    /** How the routine returns: as its callers enter it; else its own returns; else what it ends in. */
    private ret: 'RTL' | 'RTS' = 'RTL';
    private retKind(): 'RTL' | 'RTS' {
        const o = this.entry & 0x3FFFFF, l = this.p.jsl.has(o), s = this.p.jsr.has(o);
        if (l !== s) return l ? 'RTL' : 'RTS';
        const own = new Set<'RTL' | 'RTS'>(), tails = new Set<'RTL' | 'RTS'>();
        for (const b of this.bs.values()) {
            if (b.end.k === 'ret') own.add(b.end.ins.op === 0x6B ? 'RTL' : 'RTS');
            if (b.end.k === 'tail') { const k = this.retOf(b.end.to); if (k) tails.add(k); }
            if (b.end.k === 'table') { const k = this.tableRet(b.end.ins); if (k) tails.add(k); }
        }
        const all = own.size ? own : tails;
        return all.size === 1 ? [...all][0] : 'RTS';                         // both: the RTL is one on another stack (ring_close)
    }
    /** Blocks written as labels and gotos: a jump table, a loop with two entries. */
    private flat = false;

    // -- graph --
    private rpo: number[] = [];
    private idom = new Map<number, number>();
    private loops = new Map<number, Set<number>>();
    private order(): void {
        const seen = new Set<number>(), post: number[] = [];
        const dfs = (n: number) => {
            const st: [number, number][] = [[n, 0]];
            seen.add(n);
            while (st.length) {
                const top = st[st.length - 1], s = this.bs.get(top[0])!.succ;
                if (top[1] < s.length) { const t = s[top[1]++]; if (!seen.has(t)) { seen.add(t); st.push([t, 0]); } }
                else { post.push(top[0]); st.pop(); }
            }
        };
        dfs(this.entry);
        this.rpo = post.reverse();
        for (const b of [...this.bs.keys()]) if (!seen.has(b)) this.bs.delete(b);
        for (const b of this.bs.values()) b.preds = b.preds.filter(x => seen.has(x));
        const at = new Map(this.rpo.map((b, i) => [b, i]));
        this.idom.set(this.entry, this.entry);
        for (let ch = true; ch;) {
            ch = false;
            for (const b of this.rpo.slice(1)) {
                let d = -1;
                for (const q of this.bs.get(b)!.preds) {
                    if (!this.idom.has(q)) continue;
                    if (d < 0) { d = q; continue; }
                    let u = d, w = q;
                    while (u !== w) { while (at.get(u)! > at.get(w)!) u = this.idom.get(u)!; while (at.get(w)! > at.get(u)!) w = this.idom.get(w)!; }
                    d = u;
                }
                if (this.idom.get(b) !== d) { this.idom.set(b, d); ch = true; }
            }
        }
        const dom = (a: number, b: number) => { for (let k = b; ; k = this.idom.get(k)!) { if (k === a) return true; if (k === this.entry) return false; } };
        for (const b of this.bs.values()) for (const s of b.succ) {
            if (at.get(s)! > at.get(b.at)!) continue;
            if (!dom(s, b.at)) { this.flat = true; continue; }                // a loop with two entries
            const body = this.loops.get(s) ?? new Set([s]), todo = [b.at];
            while (todo.length) { const k = todo.pop()!; if (body.has(k)) continue; body.add(k); todo.push(...this.bs.get(k)!.preds); }
            this.loops.set(s, body);
        }
        for (const b of this.bs.values()) if (b.end.k === 'table' && b.succ.length) this.flat = true;
        for (const b of this.bs.values()) for (const s of b.succ) if (at.get(s)! <= at.get(b.at)!) { this.heads.add(s); this.exact.add(s); }
    }
    private pos(b: number): number { return this.rpo.indexOf(b); }

    // -- stack, DB and P's width bits at each block, before anything is written --
    private flow(): void {
        const f = this.bs.get(this.entry)!;
        this.stackIn.set(this.entry, []); this.dbIn.set(this.entry, null); this.pIn.set(this.entry, [f.m8, f.x8]);
        const sites = new Map<number, { kind: string; ats: Set<number> }>();
        const todo = [this.entry];
        const after = (b: Block, i: Ins): Ins => b.ins[b.ins.indexOf(i) + 1] ?? (b.end.k === 'br' || b.end.k === 'ret' || b.end.k === 'stp' || b.end.k === 'rom' || b.end.k === 'table' ? b.end.ins : null)
            ?? (b.end.k === 'tail' ? b.end.ins : null) ?? (b.succ.length ? { ...i, m8: this.bs.get(b.succ[0])!.m8, x8: this.bs.get(b.succ[0])!.x8 } : i);
        const alike = (a: Slot[], c: Slot[]) => a.length === c.length && a.every((q, k) => q.byte === c[k].byte && q.of === c[k].of);
        let guard = 0;
        while (todo.length) {
            if (++guard > 20000) throw new Refuse('the stack never settles');
            const b = this.bs.get(todo.shift()!)!;
            const st = this.stackIn.get(b.at)!.map(s => ({ ...s }));
            let db = this.dbIn.get(b.at)!;
            let [pm, px] = this.eager ? [b.m8, b.x8] : this.pIn.get(b.at)!;
            const push = (i: Ins, kind: string, bytes: number, c?: number) => {
                const prev = b.ins[b.ins.indexOf(i) - 1];                  // LDA #n; PHA
                if (c === undefined && prev?.next === i.pc && (prev.mode === 'immM' || prev.mode === 'immX') && { PHA: 'LDA', PHX: 'LDX', PHY: 'LDY' }[i.mn as 'PHA'] === prev.mn) c = prev.v;
                if (c !== undefined) this.pushConst.set(i.pc, c); else this.pushConst.delete(i.pc);
                const nm = `s${H(i.pc & 0xFFFF, 4)}`;
                if (this.written.has(nm)) { c = undefined; this.pushConst.delete(i.pc); }
                sites.set(i.pc, { kind, ats: new Set([i.pc]) });
                for (let k = bytes - 1; k >= 0; k--) st.push({ name: nm, byte: k, of: bytes, c: c === undefined ? undefined : c >> (8 * k) & 0xFF, kind, m8: pm, x8: px });
            };
            for (const i of b.ins) {
                switch (i.mn) {
                    case 'PHA': push(i, 'a', i.m8 ? 1 : 2); break;
                    case 'PHX': push(i, 'x', i.x8 ? 1 : 2); break;
                    case 'PHY': push(i, 'y', i.x8 ? 1 : 2); break;
                    case 'PHP': pm = i.m8; px = i.x8; push(i, 'p', 1); break;
                    case 'PHB': push(i, 'db', 1, db ?? undefined); break;
                    case 'PHK': push(i, 'k', 1, i.pc >> 16); break;
                    case 'PHD': push(i, 'd', 2); break;
                    case 'PEA': push(i, 'pea', 2, i.v); break;
                    case 'PEI': push(i, 'pei', 2); break;
                    case 'PLA': case 'PLX': case 'PLY': case 'PLP': case 'PLD': case 'PLB': {
                        const n = i.mn === 'PLB' || i.mn === 'PLP' ? 1 : i.mn === 'PLD' ? 2 : i.mn === 'PLA' ? (i.m8 ? 1 : 2) : i.x8 ? 1 : 2;
                        if (st.length < n) { st.length = 0; this.under.add(i); if (i.mn === 'PLB') db = null; if (i.mn === 'PLP') { const nx = after(b, i); pm = nx.m8; px = nx.x8; } break; }
                        const got = st.splice(st.length - n, n);
                        if (i.mn === 'PLB') db = got[0].c ?? null;
                        if (i.mn === 'PLP') { if (got[0].kind !== 'p') throw new Refuse(`PLP at $${H(i.pc, 6)} of no PHP`); pm = got[0].m8!; px = got[0].x8!; }
                        break;
                    }
                    case 'STA': {   // STA n,s: the pushed value is a variable from the push on, whatever constant it starts as
                        if (i.mode !== 'sr') break;
                        for (let k = 0; k < (i.m8 ? 1 : 2); k++) { const q = st[st.length - i.v - k]; if (q && !this.written.has(q.name)) { this.written.add(q.name); if (q.c !== undefined) throw new Again(); } }
                        break;
                    }
                    case 'MVN': case 'MVP': db = i.v & 0xFF; break;
                    case 'JSR': case 'JSL': {
                        const nx = after(b, i);
                        pm = nx.m8; px = nx.x8;
                        break;
                    }
                    case 'TCS': case 'TXS': st.length = 0; break;
                }
            }
            for (const s0 of [...b.succ]) {
                let s = s0;
                // the same code with another stack is another block (a copy, its key's top byte counts them)
                if (this.loose && this.stackIn.has(s) && (this.vague.has(s) || !alike(this.stackIn.get(s)!, st))) {
                    let ch = !this.vague.has(s);
                    this.vague.add(s); this.stackIn.set(s, []);
                    if (this.dbIn.get(s) !== db && this.dbIn.get(s) !== null) { this.dbIn.set(s, null); ch = true; }
                    const w = this.pIn.get(s)!;
                    if (w[0] !== pm || w[1] !== px) this.eager = true;
                    if (ch) todo.push(s);
                    continue;
                }
                for (let k = 1; this.stackIn.has(s) && !alike(this.stackIn.get(s)!, st); k++) {
                    if (k > 3) throw new Loose(`stack depths without end at $${H(s0, 6)}`);
                    s = (s0 & 0xFFFFFF) + k * 0x1000000;
                    if (!this.bs.has(s)) { const o = this.bs.get(s0)!; this.bs.set(s, { ...o, at: s, ins: o.ins.map(q => ({ ...q })), end: { ...o.end, ...('ins' in o.end && o.end.ins ? { ins: { ...o.end.ins } } : {}) } as End, preds: [], succ: [...o.succ] }); }
                }
                if (s !== s0) {
                    b.succ = b.succ.map(q => q === s0 ? s : q);
                    if (b.end.k === 'go') b.end.to = s;
                    if (b.end.k === 'br') { if (b.end.taken === s0) b.end.taken = s; if (b.end.not === s0) b.end.not = s; }
                    if (b.end.k === 'table') b.end.cases = b.end.cases.map(c => c[1] === s0 ? [c[0], s] : c);
                }
                const have = this.stackIn.get(s);
                if (!have) { this.stackIn.set(s, st.map(q => ({ ...q }))); this.dbIn.set(s, db); this.pIn.set(s, [pm, px]); todo.push(s); continue; }
                let ch = false;
                have.forEach((q, k) => {
                    const t = st[k];
                    if (q.name !== t.name) { const n = [q.name, t.name].sort()[0], o = q.name === n ? t.name : q.name; this.siteName.set(parseInt(o.slice(1), 16), n); if (q.name !== n) { q.name = n; ch = true; } }
                    if (q.c !== t.c && q.c !== undefined) { q.c = undefined; ch = true; }
                });
                if (this.dbIn.get(s) !== db && this.dbIn.get(s) !== null) { this.dbIn.set(s, null); ch = true; }
                const w = this.pIn.get(s)!;
                if (w[0] !== pm || w[1] !== px) this.eager = true;
                if (ch) todo.push(s);
            }
        }
        // names: what was pushed, numbered only when two sites push the same thing
        const kinds: Record<string, string> = { a: 'saved_a', x: 'saved_x', y: 'saved_y', p: 'saved_p', db: 'caller_db', d: 'caller_d', pei: 'saved_word' }, used = new Map<string, number>();
        const root = (s: string): string => { for (;;) { const n = this.siteName.get(parseInt(s.slice(1), 16)); if (!n || n === s) return s; s = n; } };
        const final = new Map<string, string>();
        for (const [pc, s] of [...sites].sort((a, b) => a[0] - b[0])) {
            const key = root(`s${H(pc & 0xFFFF, 4)}`);
            if (final.has(key)) continue;
            const base = kinds[s.kind] ?? 'pushed', k = (used.get(base) ?? 0) + 1;
            used.set(base, k);
            final.set(key, k === 1 ? base : `${base}_${k}`);
        }
        this.nameOf = pc => final.get(root(`s${H(pc & 0xFFFF, 4)}`))!;
        for (const st of this.stackIn.values()) for (const q of st) q.name = final.get(root(q.name)) ?? q.name;
    }
    private pushConst = new Map<number, number>();
    private written = new Set<string>();                    // pushes a STA n,s writes to
    private eager = false;
    private loose = false; private vague = new Set<number>();   // blocks entered with more than one stack: what is on it is the walk's
    private moved = false; private movedIn = new Set<number>(); // blocks a pull of the caller's bytes or a TCS lies before
    private under = new Set<Ins>();                         // pulls that reach past the routine's own pushes
    private pulledP: [boolean, boolean] = [false, false];
    private nameOf: (pc: number) => string = () => '';

    // -- names of memory --
    private ramText(at: number): string {
        const hit = this.p.ram.get(at);
        if (hit) return `${hit.name}_ADDR`;
        if (at >= 0x100) for (let k = at - 1; k > at - 0x400 && k >= 0; k--) {
            const e = this.p.ram.get(k);
            if (e && k + e.size > at && e.size <= 0x400) return `${e.name}_ADDR + ${num(at - k, at - k < 256 ? 8 : 16)}`;
            if (e && k + e.size <= at) break;
        }
        return `0x${H(at, at > 0xFFFF ? 5 : 4)}u`;
    }
    private io(at: number): string {
        const n = IO_NAMES[at];
        if (!n) return `0x${H(at, 4)}u`;
        this.uses.add(`#define ${n.padEnd(11)} 0x${H(at, 4)}u`);
        return n;
    }
    private romAddr(at: number): string {
        const t = this.p.tables.get(at & 0x3FFFFF);
        if (!t) return `0x${H(at, 6)}u`;
        const n = t.name.toUpperCase();
        this.uses.add(`#define ${n} 0x${H(at, 6)}u   /* ${t.title.replace(/\*\//g, '')} */`);
        return n;
    }

    /** Does the routine reach I/O registers under the entry DB? Then that is a system bank. */
    private sysEntry(): boolean {
        this.sysDb ??= [...this.bs.values()].some(b => b.ins.some(i => dbRelative(i.op) && i.len === 3 && isIoAddr(i.v)));
        return this.sysDb;
    }
    private sysDb: boolean | null = null;
    /** The C lvalue of an operand, what it reads, and whether it is an I/O register. */
    private mem(i: Ins, w: 8 | 16): { t: string; ref: Ref; regs: Set<string>; io?: string } {
        const v = i.v, wn = String(w), regs = new Set<string>();
        const idx = (which: 'x' | 'y', scaledBase: string): string => {
            const q = this.index(which);
            q.regs.forEach(g => regs.add(g));
            if (q.c !== undefined && /^0x/.test(scaledBase)) return `${scaledBase} + ${q.t}`;
            return scaledBase === '' ? cut(q) : `${scaledBase} + ${q.wide ? cut(q) : q.p === PRIMARY ? q.t : `(${q.t})`}`;
        };
        const dpName = (o: number) => `0x${H(o, 2)}u`;
        const known = this.db, wram = known === 0x7E || known === 0x7F, bankHi = known === 0x7F ? 0x10000 : 0;
        const sys = known !== null && (known & 0x40) === 0;
        switch (i.mode) {
            case 'dp': regs.add('d'); return { t: `DP${wn}(r, ${dpName(v)})`, ref: { space: 'dp', at: v, w: w / 8 }, regs };
            case 'dpx': regs.add('d'); return { t: `DP${wn}(r, ${idx('x', dpName(v))})`, ref: { space: 'dp', at: null, w: w / 8 }, regs };
            case 'dpy': regs.add('d'); return { t: `DP${wn}(r, ${idx('y', dpName(v))})`, ref: { space: 'dp', at: null, w: w / 8 }, regs };
            case 'abs':
                if (isIoAddr(v) && !wram) return { t: '', ref: { space: 'any', at: null, w: 0 }, regs, io: this.io(v) };
                if (v >= 0x2000 && v < 0x8000 && !wram && (sys || this.sysEntry())) return { t: '', ref: { space: 'any', at: null, w: 0 }, regs, io: `0x${H(v, 4)}u` };   // open bus
                if (wram || sys && v < 0x2000) return { t: `RAM${wn}(${this.ramText(bankHi + v)})`, ref: { space: 'ram', at: bankHi + v, w: w / 8 }, regs };
                if (sys && v >= 0x8000) return { t: `ROM${wn}(${this.romAddr(known << 16 | v)})`, ref: { space: 'ram', at: -1, w: 0 }, regs };
                regs.add('db');
                return { t: `ABS${wn}(r, ${this.ramText(v)})`, ref: { space: 'ram', at: v, w: w / 8 }, regs };
            case 'absx': case 'absy': {
                const r = i.mode === 'absx' ? 'x' : 'y';
                if (isIoAddr(v) && !wram) return { t: '', ref: { space: 'any', at: null, w: 0 }, regs, io: idx(r, this.io(v)) };
                if (wram) return { t: `RAM${wn}(${v || bankHi ? idx(r, this.ramText(bankHi + v)) : idx(r, '')})`, ref: { space: 'ram', at: null, w: w / 8 }, regs };
                if (sys && v >= 0x8000) return { t: `ROM${wn}(${idx(r, this.romAddr(known << 16 | v))})`, ref: { space: 'ram', at: -1, w: 0 }, regs };
                if (sys) return { t: `LONG${wn}(${idx(r, `0x${H(known << 16 | v, 6)}u`)})`, ref: { space: 'any', at: null, w: w / 8 }, regs };
                regs.add('db');
                return { t: `ABSI${wn}(r, ${this.ramText(v)}, ${idx(r, '')})`, ref: { space: 'any', at: null, w: w / 8 }, regs };
            }
            case 'long': case 'longx': {
                const b = v >> 16, lo = v & 0xFFFF, x = i.mode === 'longx';
                if ((b === 0x7E || b === 0x7F)) { const o = (b === 0x7F ? 0x10000 : 0) + lo; return { t: `RAM${wn}(${x ? (o ? idx('x', this.ramText(o)) : idx('x', '')) : this.ramText(o)})`, ref: { space: 'ram', at: x ? null : o, w: w / 8 }, regs }; }
                if (!(b & 0x40) && isIoAddr(lo)) return { t: '', ref: { space: 'any', at: null, w: 0 }, regs, io: x ? idx('x', this.io(lo)) : this.io(lo) };
                if (!(b & 0x40) && lo < 0x2000 && !x) return { t: `RAM${wn}(${this.ramText(lo)})`, ref: { space: 'ram', at: lo, w: w / 8 }, regs };
                if ((b & 0x40) || lo >= 0x8000) { const n = this.romAddr(v); return { t: `ROM${wn}(${x ? idx('x', n) : n})`, ref: { space: 'ram', at: -1, w: 0 }, regs }; }
                return { t: `LONG${wn}(${x ? idx('x', `0x${H(v, 6)}u`) : `0x${H(v, 6)}u`})`, ref: { space: 'any', at: null, w: w / 8 }, regs };
            }
            case 'idp': case 'idpx': case 'idpy': {
                regs.add('d'); regs.add('db');
                if (i.mode !== 'idpx') this.ptrRead.add(v);
                const ptr = i.mode === 'idpx' ? `DP16(r, ${idx('x', dpName(v))})` : `DP16(r, ${dpName(v)})`;
                if (wram) return { t: `RAM${wn}(${bankHi ? '0x10000u + ' : ''}${i.mode === 'idpy' ? idx('y', ptr) : ptr})`, ref: { space: 'any', at: null, w: w / 8 }, regs };
                return { t: i.mode === 'idpy' ? `ABSI${wn}(r, ${ptr}, ${idx('y', '')})` : `ABS${wn}(r, ${ptr})`, ref: { space: 'any', at: null, w: w / 8 }, regs };
            }
            case 'ildp': case 'ildpy':
                regs.add('d'); this.ptrRead.add(v);
                return { t: `LONG${wn}(${i.mode === 'ildpy' ? idx('y', `SOE_DPPTR(r, ${dpName(v)})`) : `SOE_DPPTR(r, ${dpName(v)})`})`, ref: { space: 'any', at: null, w: w / 8 }, regs };
            case 'isry': {
                const s = this.slot(v, 2, i);
                s.regs.forEach(g => regs.add(g)); regs.add('db');
                return { t: wram ? `RAM${wn}(${bankHi ? '0x10000u + ' : ''}${idx('y', s.t)})` : `ABSI${wn}(r, ${s.t}, ${idx('y', '')})`, ref: { space: 'any', at: null, w: w / 8 }, regs };
            }
            default: throw new Refuse(`mode ${i.mode} at $${H(i.pc, 6)}`);
        }
    }
    /** `n,s`: the local the byte(s) were pushed as. */
    private slot(n: number, bytes: number, i: Ins): Val {
        const at = this.stack.length - n;
        if (n < 1 || at < 0 || at - (bytes - 1) < 0) return this.local(`soe_stack${8 * bytes}(0x${H(i.pc, 6)}u)`, 'stacked', bytes);
        return this.fromSlots(Array.from({ length: bytes }, (_, k) => this.stack[at - k]), i);
    }
    /** Bytes of the stack, lowest first, as a value. */
    private fromSlots(s: Slot[], i: Ins): Val {
        const w = (8 * s.length) as 8 | 16;
        if (s.every(q => q.c !== undefined)) return konst(s.reduce((v, q, k) => v | q.c! << (8 * k), 0), w);
        const read = (q: Slot) => this.varReads.set(q.name, (this.varReads.get(q.name) ?? 0) + 1);
        if (s.length === 1) {
            read(s[0]);
            if (s[0].of === 1) return atom(s[0].name, 8, ['$' + s[0].name]);
            return s[0].byte === 0 ? atom(`(uint8_t)${s[0].name}`, 8, ['$' + s[0].name]) : atom(`(uint8_t)(${s[0].name} >> 8)`, 8, ['$' + s[0].name]);
        }
        if (s[0].name === s[1].name && s[0].of === 2 && s[0].byte === 0) { read(s[0]); return atom(s[0].name, 16, ['$' + s[0].name]); }
        const lo = this.fromSlots([s[0]], i), hi = this.fromSlots([s[1]], i);
        return bin('|', bin('<<', { ...hi, w: 16 }, konst(8, 8), 16), { ...lo, w: 16 }, 16);
    }

    // -- registers as values --
    private a16(): Val { if (this.a.k === 'lo') this.putA(); return this.a.k === 'full' ? this.a.v : atom('r->a', 16, ['a']); }
    private a8(): Val {
        if (this.a.k === 'lo') return this.a.v;
        if (this.a.k === 'r') return atom('SOE_A8(r)', 8, ['a']);
        const v = this.a.v;
        if (v.c !== undefined) return konst(v.c & 0xFF, 8);
        return { t: `(uint8_t)${v.p === PRIMARY ? v.t : `(${v.t})`}`, p: 9, w: 8, regs: v.regs, mem: v.mem };
    }
    private rx(): Val { return this.x ?? atom('r->x', 16, ['x']); }
    private ry(): Val { return this.y ?? atom('r->y', 16, ['y']); }
    /** An index register for an address: stored in the record first unless it is simple. */
    private index(which: 'x' | 'y'): Val {
        const v = which === 'x' ? this.x : this.y;
        if (v && v.c === undefined && (v.p !== PRIMARY || v.mem.length)) this.put(which);
        return which === 'x' ? this.rx() : this.ry();
    }

    private emit(s: string): void { this.out.push(s); }

    /** Everything alive now that names a value: the registers not in the record yet and the flags still to be worked out. */
    private roots(): Val[] {
        const l = this.liveNow, vs: Val[] = [...this.extra];
        if (this.a.k !== 'r' && l & (this.a.k === 'lo' ? AL : A)) vs.push(this.a.v);
        if (this.x && l & X) vs.push(this.x);
        if (this.y && l & Y) vs.push(this.y);
        for (const [f, bit] of [[this.n, FN], [this.z, FZ], [this.c, FC], [this.v, FV]] as [Flag, number][]) {
            if (!(l & bit)) continue;
            if (f.k === 'nz') vs.push(f.v);
            if (f.k === 'cmp' || f.k === 'and') vs.push(f.a, f.b);
            if (f.k === 'cond') vs.push(f.c as unknown as Val);
        }
        return vs;
    }
    private busy = new Set<string>();
    /** Before `hit` changes: every live value whose text would change with it is stored, in its own register or a local. */
    private protect(hit: (v: Val) => boolean): void {
        for (const v of new Set(this.roots())) {
            if (!hit(v)) continue;
            const l = this.liveNow;
            const isCond = 'not' in v;
            if (!isCond) {
                if (this.a.k !== 'r' && this.a.v === v && !this.busy.has('a')) { this.putA(); continue; }
                if (this.x === v && !this.busy.has('x')) { this.put('x'); continue; }
                if (this.y === v && !this.busy.has('y')) { this.put('y'); continue; }
            }
            void l;
            const nm = `kept${++this.temps > 1 ? '_' + this.temps : ''}`;
            if (isCond) {
                const c = v as unknown as Cond;
                this.vars.set(nm, 'bool');
                this.emit(`${nm} = ${/^\w+$/.test(c.t) ? c.t : /[<>=!]/.test(c.t) ? c.t : `(${c.t}) != 0`};`);
                c.t = nm; c.not = `!${nm}`; c.regs = new Set(); c.mem = [];
            } else {
                this.vars.set(nm, `uint${v.w}_t`);
                this.emit(`${nm} = ${v.wide ? cut(v) : v.t};`);
                this.rename(v, atom(nm, v.w));
            }
        }
    }
    private rename(v: Val, to: Val): void {
        v.t = to.t; v.p = to.p; v.regs = to.regs; v.mem = to.mem; v.wide = false; v.op = undefined; v.l = v.r = undefined; v.c = to.c;
    }
    private assign(lv: string, v: Val): string {
        if (!(v.w === 8 && v.wide && /^r->[xy]$/.test(lv)) && v.op && v.l && v.r && v.l.t === lv && ['+', '-', '&', '|', '^'].includes(v.op)) {
            if (v.r.c === 1 && (v.op === '+' || v.op === '-')) return `${lv}${v.op}${v.op};`;
            return `${lv} ${v.op}= ${v.r.t};`;
        }
        return `${lv} = ${cut(v)};`;
    }
    private put(which: 'x' | 'y'): void {
        const v = which === 'x' ? this.x : this.y;
        if (!v) return;
        const lv = `r->${which}`;
        this.busy.add(which);
        this.protect(q => q !== v && q.regs.has(which));
        this.busy.delete(which);
        this.emit(this.assign(lv, v));
        this.rename(v, atom(lv, v.w, [which]));
        if (which === 'x') this.x = null; else this.y = null;
    }
    private putA(): void {
        const a = this.a;
        if (a.k === 'r') return;
        this.busy.add('a');
        this.protect(q => q !== a.v && q.regs.has('a'));
        this.busy.delete('a');
        if (a.k === 'full') { this.emit(this.assign('r->a', a.v)); this.rename(a.v, atom('r->a', 16, ['a'])); }
        else { this.emit(`soe_set_a8(r, ${cut(a.v)});`); this.rename(a.v, atom('SOE_A8(r)', 8, ['a'])); }
        this.a = { k: 'r' };
    }
    private setA(v: Val, m8: boolean): void {
        if (m8) {
            if (this.a.k === 'full' && this.liveNow & AH) { const keep = this.a.v; this.a = { k: 'full', v: keep }; this.putA(); }
            this.a = { k: 'lo', v };
        } else this.a = { k: 'full', v };
    }

    // -- flags --
    private setNZ(v: Val): void { this.n = this.z = { k: 'nz', v }; }
    private flagCond(which: 'n' | 'z' | 'c' | 'v'): Cond {
        const f = this[which];
        const mk = (t: string, not: string, ...vs: Val[]): Cond => ({ t, not, regs: new Set(vs.flatMap(q => [...q.regs])), mem: vs.flatMap(q => q.mem) });
        if (f.k === 'cond') return f.c;
        if (f.k === 'k') return mk(f.c ? 'true' : 'false', f.c ? 'false' : 'true');
        if (which === 'z') {
            if (f.k === 'nz') { const t = f.v.wide ? cut(f.v) : f.v.p >= 4 ? f.v.t : `(${f.v.t})`; return mk(`${t} == 0`, `${t} != 0`, f.v); }
            if (f.k === 'cmp') { const [s, t] = [operand(f.a, '==', false), operand(f.b, '==', true)]; return mk(`${s} == ${t}`, `${s} != ${t}`, f.a, f.b); }
            if (f.k === 'and') { const q = bin('&', f.a, f.b, f.a.w); if (q.c !== undefined) return mk(q.c === 0 ? 'true' : 'false', q.c === 0 ? 'false' : 'true'); return mk(`${q.p === PRIMARY ? q.t : `(${q.t})`} == 0`, `${q.p === PRIMARY ? q.t : `(${q.t})`} != 0`, f.a, f.b); }
        }
        if (which === 'n') {
            const v = f.k === 'nz' ? f.v : f.k === 'cmp' ? bin('-', f.a, f.b, f.a.w) : null;
            if (v) { const t = `(int${v.w}_t)${v.p === PRIMARY ? v.t : `(${v.t})`}`; return mk(`${t} < 0`, `${t} >= 0`, v); }
        }
        if (which === 'c' && f.k === 'cmp') { const [s, t] = [operand(f.a, '<', false), operand(f.b, '<', true)]; return mk(`${s} >= ${t}`, `${s} < ${t}`, f.a, f.b); }
        return pbit({ n: 'SOE_N', z: 'SOE_Z', c: 'SOE_C', v: 'SOE_V' }[which]);
    }
    /** The flags of `want` that are not in r->p yet are written there. */
    private putFlags(want: number): void {
        const nz = (v: Val) => { const t = v.w === 8 ? `soe_nz8(r, ${cut(v)});` : `soe_nz16(r, ${cut(v)});`; this.beforeP(v); this.emit(t); };
        const { n, z, c } = this;
        if (n.k === 'cmp' && z === n && want & (FN | FZ | FC)) {
            const both = this.c === n || !(want & FC) || this.c.k !== 'p';
            this.beforeP(n.a, n.b);
            if (both && (this.c === n || !(want & FC))) { this.emit(`soe_cmp${n.a.w}(r, ${cut(n.a)}, ${cut(n.b)});`); if (this.c === n) this.c = IN_P; else if (!(want & FC)) this.c = this.c.k === 'p' ? IN_P : this.c; }
            else if (this.c.k === 'p') { const d = bin('-', n.a, n.b, n.a.w); this.emit(`soe_nz${n.a.w}(r, ${cut(d)});`); }
            else this.emit(`soe_cmp${n.a.w}(r, ${cut(n.a)}, ${cut(n.b)});`);
            this.n = this.z = IN_P;
        } else {
            if (c.k === 'cmp' && want & FC) { const q = this.flagCond('c'); this.protectP(); this.emit(`soe_carry(r, ${q.t});`); this.c = IN_P; }
            if (want & NZ && n.k === 'nz' && z === n) { nz(n.v); this.n = this.z = IN_P; }
            else {
                if (want & FN && n.k !== 'p') {
                    const q = this.flagCond('n'); this.protectP();
                    this.emit(`r->p = (uint8_t)((r->p & ~SOE_N) | (${q.t} ? SOE_N : 0));`); this.n = IN_P;
                }
                if (want & FZ && z.k !== 'p') {
                    if (z.k === 'and') { this.beforeP(z.a, z.b); this.emit(`soe_bit_imm(r, ${cut(z.a)}, ${cut(z.b)});`); }
                    else { const q = this.flagCond('z'); this.protectP(); this.emit(`r->p = (uint8_t)((r->p & ~SOE_Z) | (${q.t} ? SOE_Z : 0));`); }
                    this.z = IN_P;
                }
            }
        }
        if (want & FC && this.c.k !== 'p') { const q = this.flagCond('c'); this.protectP(); this.emit(`soe_carry(r, ${q.t});`); this.c = IN_P; }
        if (want & FV && this.v.k !== 'p') { const q = this.flagCond('v'); this.protectP(); this.emit(q.t === 'false' ? 'r->p &= (uint8_t)~SOE_V;' : `r->p = (uint8_t)((r->p & ~SOE_V) | (${q.t} ? SOE_V : 0));`); this.v = IN_P; }
    }
    /** r->p is about to change: conditions that read it are kept. */
    private protectP(): void { this.protect(q => q.regs.has('p')); }
    private beforeP(...keep: Val[]): void { this.protect(q => !keep.includes(q) && q.regs.has('p')); }
    private putWidths(m8: boolean, x8: boolean): void {
        const on = [this.pm !== m8 && m8 ? 'SOE_M' : '', this.px !== x8 && x8 ? 'SOE_X' : ''].filter(Boolean), off = [this.pm !== m8 && !m8 ? 'SOE_M' : '', this.px !== x8 && !x8 ? 'SOE_X' : ''].filter(Boolean);
        if (on.length || off.length) this.protectP();
        if (on.length) this.emit(`r->p |= ${on.join(' | ')};`);
        if (off.length) this.emit(`r->p &= (uint8_t)~${off.length > 1 ? `(${off.join(' | ')})` : off[0]};`);
        this.pm = m8; this.px = x8;
    }
    /** The record as the asm's registers are now, for whoever reads it next. */
    private settle(want: number): void {
        this.liveNow = want;
        for (let k = 0; k < 4; k++) {
            const pend: ('a' | 'x' | 'y')[] = [];
            if (this.a.k !== 'r' && want & (this.a.k === 'lo' ? AL : A)) pend.push('a');
            if (this.x && want & X) pend.push('x');
            if (this.y && want & Y) pend.push('y');
            if (!pend.length) break;
            const rs = this.roots(), own = { a: this.a.k === 'r' ? null : this.a.v, x: this.x, y: this.y };
            const free = pend.find(g => !rs.some(v => v !== own[g] && v.regs.has(g))) ?? pend[0];
            if (free === 'a') this.putA(); else this.put(free);
        }
        this.putFlags(want);
    }

    // -- memory --
    private clash(ref: Ref): (v: Val) => boolean {
        return v => v.mem.some(m => {
            if (m.at === -1) return false;                                     // ROM
            if (m.space === 'any' || ref.space === 'any' || m.at === null || ref.at === null) return !(m.space === 'dp' && ref.space === 'ram' && ref.at !== null && ref.at >= 0x2000) && !(ref.space === 'dp' && m.space === 'ram' && m.at !== null && m.at >= 0x2000);
            if (m.space !== ref.space) return (m.space === 'ram' ? m.at : ref.at) < 0x2000;
            return m.at < ref.at + ref.w && ref.at < m.at + m.w;
        });
    }
    private note(i: Ins, what: string): void {
        if (this.notes >= 4) { this.emit(`SOE_AT(0x${H(i.pc & 0xFFFF, 4)});`); this.notes = 0; }
        this.notes++;
        this.emit(what);
    }
    /** An I/O register named through a DB nobody knows here: memory when the row is entered with DB $7E. */
    private byDb(i: Ins): boolean { return this.db === null && dbRelative(i.op); }
    private store(i: Ins, w: 8 | 16, val: Val): void {
        const m = this.mem(i, w);
        if (m.io !== undefined) {
            const dma = /MDMAEN|WMDATA|HDMAEN/.test(m.io);
            if (dma) this.protect(q => q.mem.some(r => r.at !== -1));
            if (this.byDb(i)) { this.protect(q => q !== val && q.mem.length > 0); this.emit(`soe_db_write${w}(r, ${m.io}, ${cut(val)});`); }
            else this.emit(`soe_io_write${w}(${m.io}, ${cut(val)});`);
            this.notes = 0;
            return;
        }
        if (i.mode === 'dp' && [...this.ptrRead].some(o => i.v < o + 3 && i.v + w / 8 > o)
            && !(val.op && val.l?.t === m.t && val.r?.c !== undefined)) { this.emit(`SOE_AT(0x${H(i.pc & 0xFFFF, 4)});`); this.notes = 0; this.ptrRead.clear(); }
        this.protect(q => q !== val && this.clash(m.ref)(q));
        this.emit(this.assign(m.t, val.c !== undefined ? konst(val.c, w) : val));
    }
    private load(i: Ins, w: 8 | 16): Val {
        if (i.mode === 'immM' || i.mode === 'immX' || i.mode === 'imm8') return konst(i.v, w);
        if (i.mode === 'sr') return this.slot(i.v, w / 8, i);
        const m = this.mem(i, w);
        if (m.io !== undefined) {
            const v = `io_value${this.vars.has('io_value') ? '_' + (++this.temps) : ''}`;
            void v;
            this.notes = 0;
            return { ...atom(this.byDb(i) ? `soe_db_read${w}(r, ${m.io})` : `soe_io_read${w}(${m.io})`, w), op: 'io' };
        }
        return this.hold({ ...atom(m.t, w, [...m.regs], [m.ref]) });
    }
    /** A value read once into a local when it is an I/O read (one access, at its place in the order). */
    private once(v: Val, name: string): Val {
        if (v.op !== 'io') return v;
        const nm = this.vars.has(name) ? `${name}_${++this.temps}` : name;
        this.vars.set(nm, `uint${v.w}_t`);
        this.emit(`${nm} = ${v.t};`);
        return atom(nm, v.w);
    }
    /** A register's value about to be used: stored first when the asm keeps it, so nothing is worked out twice. */
    private useA(m8: boolean, after: number): Val {
        const v = this.a.k === 'r' ? null : this.a.v;
        const shared = v && ((this.n.k === 'nz' && this.n.v === v && after & FN) || (this.z.k === 'nz' && this.z.v === v && after & FZ));
        if (v && v.c === undefined && (v.p !== PRIMARY || v.mem.length) && (shared || after & (this.a.k === 'lo' ? AL : A))) this.putA();
        return this.hold(m8 ? this.a8() : this.a16());
    }
    private useI(which: 'x' | 'y', after: number): Val {
        const v = which === 'x' ? this.x : this.y;
        if (v && v.c === undefined && (v.p !== PRIMARY || v.mem.length) && after & (which === 'x' ? X : Y)) this.put(which);
        return this.hold(which === 'x' ? this.rx() : this.ry());
    }
    /** An operand on its way: should a statement change what its text reads before it is used, it is kept (protect). */
    private hold(v: Val): Val { this.extra.push(v); return v; }

    private noteLoad(i: Ins, which: 'x' | 'y', after: number): void {
        const v = which === 'x' ? this.x : this.y;
        if (!(after & (which === 'x' ? XI : YI)) || !v || v.c !== undefined) return;
        const sys = this.db !== null && !(this.db & 0x40);
        if (!i.x8 && !sys && !this.sysIndexed(i, which)) return;
        this.put(which);
        this.note(i, `SOE_LOAD(0x${H(i.pc & 0xFFFF, 4)}, r->${which});`);
    }
    /** Is the index used later where the walk's guess is not enough: a `long,x` below bank $C0 or a table jump (X), a `[dp],y` (Y)?
     *  The byte's region, and so its clocks, are the index's: a table runs from ROM or WRAM into the next bank's low half. */
    private sysIndexed(i: Ins, which: string): boolean {
        void i;
        for (const b of this.bs.values()) {
            for (const j of b.ins) if (which === 'y' ? j.mode === 'ildpy' : (j.mode === 'longx' && ((j.v >> 16) & 0xC0) !== 0xC0) || j.mode === 'iabsx') return true;
            if (which === 'x' && b.end.k === 'table') return true;
        }
        return false;
    }

    private call(i: Ins, target: number, ret: 'RTL' | 'RTS', tail: boolean): void {
        const o = target & 0x3FFFFF, b = this.p.bound.get(o);
        if (b && this.callsC(target, ret, tail)) {
            this.protos.set(b.name, `void ${b.name}_bind(soe_regs r);   /* $${H(b.addr >> 16, 2)}:${H(b.addr & 0xFFFF, 4)} */`);
            this.emit(`${b.name}_bind(soe_pass(r));`);
            this.callees.add(o);
        } else {
            const nm = b?.name ?? this.p.byAddr.get(o)?.name;
            const macro = `soe_call_${ret === 'RTL' ? 'rtl' : 'rts'}`;
            this.emit(`${macro}(0x${H(bus(target), 6)}u, r);${nm ? `   /* ${nm} */` : ''}`);
            this.romCalls.add(o);
        }
        void i;
        this.notes = 0;
    }
    /** Does the C at `target` begin with its entry's mark? */
    private marked(target: number): boolean {
        const b = this.p.bound.get(target & 0x3FFFFF);
        return !!b && new RegExp(`SOE_AT(_LOOP)?\\(0x${H(target & 0xFFFF, 4)}\\b`, 'i').test(readFileSync(join(REPO, b.file), 'utf8'));
    }
    /** Does every DB-relative operand that DB could move into I/O run under a DB the routine set, and every callee that has one too? */
    private ownDb = true; private wramDb = false;
    private dbCalls = new Set<number>();                    // callees with such operands that run under the entry DB
    private seeDb(i: Ins): void {
        if (this.db !== null) return;
        if (i.mn === 'JSR' || i.mn === 'JSL') { const o = (i.mn === 'JSR' ? (i.pc & 0xFF0000) | i.v : i.v) & 0x3FFFFF; if (i.mode === 'iabsx') this.ownDb = false; else if (!this.p.freeDb.has(o)) this.dbCalls.add(bus(o)); return; }
        const l = { pc: i.pc, bytes: [i.op, i.v & 0xFF, i.v >> 8 & 0xFF, i.v >> 16 & 0xFF].slice(0, i.len), text: '', m8: i.m8, x8: i.x8, cdl: null };
        if (dbRelative(i.op) && (dbRisky(l) || dbIo(l))) this.ownDb = false;
        if (dbRelative(i.op) && dbUnmapped(l)) this.wramDb = true;
    }
    /** Entries where a mod of the recomp decides (its src/soe_bindings.c: the aggro cap, sleep and spawn of the widescreen mode, the tick's and the
     *  run's conveniences): called through the recomp, never as C from C. */
    private static readonly HOOKED = new Set([0x8FC40F, 0x8FD69B, 0x8FD715, 0x8FD879, 0x8FDDBB, 0x8EE41E, 0x9082A8].map(a => a & 0x3FFFFF));
    /** Does this file call the routine at `target` as C (its entry then carries the mark), or hand it to the ROM code? */
    private callsC(target: number, ret: 'RTL' | 'RTS', tail: boolean): boolean {
        const o = target & 0x3FFFFF, b = this.p.bound.get(o), bound = this.p.bounds.get(o);
        if (tail && (this.stack.length || ret !== this.ret || this.loose || this.moved)) return false;      // it returns through a frame no C call has
        return !!b && !Drafter.HOOKED.has(o) && o !== (this.entry & 0x3FFFFF) && b.ret === ret && bound !== null && bound !== undefined && bound <= 8000;
    }

    private step(i: Ins): void {
        const after = this.live.after.get(i)!, w: 8 | 16 = i.m8 ? 8 : 16, xw: 8 | 16 = i.x8 ? 8 : 16;
        // while the operands are worked out, what this instruction overwrites is dead already, but for what it reads itself
        const [use, def] = usedef(i), before = (after & ~def) | use;
        this.extra = [];
        this.liveNow = before;
        const acc = i.mode === 'acc';
        const setX = (v: Val) => { this.liveNow = after; this.extra = [v]; this.x = v; this.setNZ(v); this.entryX = false; };
        const setY = (v: Val) => { this.liveNow = after; this.extra = [v]; this.y = v; this.setNZ(v); this.entryY = false; };
        const big = (v: Val) => v.t.length > 90;
        const newA = (v: Val) => {
            this.liveNow = after; this.extra = [v];
            this.setA(v, i.m8); this.setNZ(v); this.entryA = false;
            if (big(v) && after & AL) this.putA();
        };
        switch (i.mn) {
            case 'NOP': case 'WDM': return;
            case 'LDA': {
                const v = this.load(i, w);
                if (v.op === 'io') { this.setA(v, i.m8); this.setNZ(v); this.entryA = false; this.liveNow = after | AL; this.putA(); return; }
                newA(v);
                return;
            }
            case 'LDX': case 'LDY': {
                const which = i.mn === 'LDX' ? 'x' : 'y', v = this.load(i, xw);
                (which === 'x' ? setX : setY)(v);
                if (v.op === 'io') { this.put(which); return; }
                this.noteLoad(i, which, after);
                return;
            }
            case 'STA': { const v = this.useA(i.m8, after); this.stackStore(i, v) || this.store(i, w, v); return; }
            case 'STX': { const v = this.useI('x', after); this.store(i, xw, xw === 8 && v.t === 'r->x' ? atom('(uint8_t)r->x', 8, ['x']) : v); return; }
            case 'STY': { const v = this.useI('y', after); this.store(i, xw, xw === 8 && v.t === 'r->y' ? atom('(uint8_t)r->y', 8, ['y']) : v); return; }
            case 'STZ': this.store(i, w, konst(0, w)); return;
            case 'AND': case 'ORA': case 'EOR': {
                const m = this.once(this.load(i, w), 'io_value'), a = this.useA(i.m8, 0);
                newA(bin(i.mn === 'AND' ? '&' : i.mn === 'ORA' ? '|' : '^', a, m, w));
                return;
            }
            case 'ADC': case 'SBC': this.adc(i, w, after); return;
            case 'CMP': case 'CPX': case 'CPY': {
                const cw = i.mn === 'CMP' ? w : xw, m = this.once(this.load(i, cw), 'io_value');
                const a = i.mn === 'CMP' ? this.useA(i.m8, after) : this.useI(i.mn === 'CPX' ? 'x' : 'y', after);
                const f: Flag = m.c === 0 ? { k: 'nz', v: { ...a, w: cw } } : { k: 'cmp', a: { ...a, w: cw }, b: m };
                this.n = this.z = f; this.c = m.c === 0 ? { k: 'k', c: true } : f;
                return;
            }
            case 'BIT': {
                const m = this.once(this.load(i, w), 'io_value'), a = this.useA(i.m8, after);
                if (i.mode === 'immM') { this.z = { k: 'and', a, b: m }; return; }
                if (after & FV && after & FN) {
                    this.beforeP(a, m); this.emit(`soe_bit${w}(r, ${cut(a)}, ${cut(m)});`); this.n = this.z = this.v = IN_P; return;
                }
                this.z = { k: 'and', a, b: m };
                this.n = { k: 'nz', v: m };
                const t = bin('&', m, konst(w === 8 ? 0x40 : 0x4000, w), w);
                this.v = { k: 'cond', c: { t: `(${t.t}) != 0`, not: `(${t.t}) == 0`, regs: t.regs, mem: t.mem } };
                return;
            }
            case 'TSB': case 'TRB': {
                const m = this.mem(i, w), a = this.useA(i.m8, after);
                if (m.io !== undefined) throw new Refuse(`${i.mn} on an I/O register at $${H(i.pc, 6)}`);
                if (after & FZ) { this.beforeP(a); this.emit(`soe_bit_imm(r, ${m.t}, ${cut(a)});`); this.z = IN_P; }
                this.protect(q => q !== a && this.clash(m.ref)(q));
                this.emit(i.mn === 'TSB' ? `${m.t} |= ${cut(a)};` : `${m.t} &= (uint${w}_t)~${a.p === PRIMARY ? a.t : `(${a.t})`};`);
                return;
            }
            case 'INC': case 'DEC': case 'INA': case 'DEA': {
                const plus = i.mn[0] === 'I';
                if (acc || i.mode === 'imp') { newA(bin(plus ? '+' : '-', this.useA(i.m8, 0), konst(1, w), w)); return; }
                const m = this.mem(i, w);
                if (m.io !== undefined) throw new Refuse(`${i.mn} on an I/O register at $${H(i.pc, 6)}`);
                this.protect(this.clash(m.ref));
                this.emit(`${m.t}${plus ? '++' : '--'};`);
                this.setNZ(atom(m.t, w, [...m.regs], [m.ref]));
                return;
            }
            case 'ASL': case 'LSR': case 'ROL': case 'ROR': this.shift(i, w, acc, after); return;
            case 'INX': case 'DEX': setX(bin(i.mn === 'INX' ? '+' : '-', this.useI('x', 0), konst(1, xw), xw)); this.x!.w = xw; if (i.x8) this.noteLoadX8(i, 'x', after); return;
            case 'INY': case 'DEY': setY(bin(i.mn === 'INY' ? '+' : '-', this.useI('y', 0), konst(1, xw), xw)); this.y!.w = xw; if (i.x8) this.noteLoadX8(i, 'y', after); return;
            case 'TAX': case 'TAY': {
                const which = i.mn === 'TAX' ? 'x' : 'y', v = i.x8 ? this.useA(true, after) : (this.useA(i.m8, after), this.a16());
                (which === 'x' ? setX : setY)({ ...v });
                this.noteLoad(i, which, after);
                return;
            }
            case 'TXA': case 'TYA': {
                const v = this.useI(i.mn === 'TXA' ? 'x' : 'y', after);
                if (i.m8) newA(v.c !== undefined ? konst(v.c & 0xFF, 8) : v.w === 8 && v.p === PRIMARY && !/^r->/.test(v.t) ? { ...v } : { t: `(uint8_t)${v.p === PRIMARY ? v.t : `(${v.t})`}`, p: 9, w: 8, regs: v.regs, mem: v.mem });
                else newA({ ...v, w: 16 });
                return;
            }
            case 'TXY': setY({ ...this.useI('x', after) }); return;
            case 'TYX': setX({ ...this.useI('y', after) }); return;
            case 'TDC': { const v = atom('r->d', 16, ['d']); this.a = { k: 'full', v }; this.setNZ(v); this.entryA = false; return; }
            case 'TCD': { const v = this.useA(false, after); const full = this.a16(); void v; this.protect(q => q !== full && q.regs.has('d')); this.emit(`r->d = ${cut(full)};`); this.setNZ({ ...full }); return; }
            case 'TSC': case 'TSX': {
                const v = this.local(`soe_s(0x${H(i.pc, 6)}u)`, 'stack', 2);
                if (i.mn === 'TSX') { setX(v); return; }
                this.a = { k: 'full', v }; this.setNZ(v); this.entryA = false; this.liveNow = after;
                return;
            }
            case 'TCS': case 'TXS': {
                if (i.mn === 'TCS') { this.useA(false, A); this.a16(); this.putA(); } else { this.useI('x', X); this.put('x'); }
                this.emit(`soe_${i.mn.toLowerCase()}(0x${H(i.pc, 6)}u, r);`);
                this.stack.length = 0; this.notes = 0;
                return;
            }
            case 'XBA': {
                const full = this.a16(), low = bin('>>', full, konst(8, 8), 16);
                if (full.c !== undefined) { const c = (full.c << 8 | full.c >> 8) & 0xFFFF; this.a = { k: 'full', v: konst(c, 16) }; this.setNZ(konst(c & 0xFF, 8)); this.entryA = false; return; }
                const base = operand(full, '<<', false);
                const v: Val = { t: `${base} << 8 | ${full.wide ? cut(full) : base} >> 8`, p: 1, w: 16, wide: true, op: 'xba', l: full, regs: full.regs, mem: full.mem };
                this.a = { k: 'full', v }; this.entryA = false;
                this.setNZ({ t: `(uint8_t)(${low.t})`, p: 9, w: 8, regs: full.regs, mem: full.mem });
                return;
            }
            case 'CLC': this.c = { k: 'k', c: false }; return;
            case 'SEC': this.c = { k: 'k', c: true }; return;
            case 'CLV': this.v = { k: 'k', c: false }; return;
            case 'SED':
                if (this.entryD() && [...this.bs.values()].some(b => b.ins.some(j => /^(ADC|SBC)$/.test(j.mn) && (j.m8 || j.mn === 'SBC')))) throw new Refuse(`SED at $${H(i.pc, 6)} before more than 16-bit ADCs`);
                this.protectP(); this.emit('r->p |= SOE_D;'); return;
            case 'CLI': case 'SEI': case 'CLD': this.protectP(); this.emit(i.mn === 'SEI' ? 'r->p |= SOE_I;' : `r->p &= (uint8_t)~${i.mn === 'CLI' ? 'SOE_I' : 'SOE_D'};`); return;
            case 'REP': case 'SEP': {
                const on = i.mn === 'SEP', k: Flag = { k: 'k', c: on };
                if (i.v & 0x0C) { this.protectP(); this.emit(on ? `r->p |= 0x${H(i.v & 0x0C, 2)}u;` : `r->p &= (uint8_t)~0x${H(i.v & 0x0C, 2)}u;`); }
                if (i.v & 1) this.c = k; if (i.v & 2) this.z = k; if (i.v & 0x40) this.v = k; if (i.v & 0x80) this.n = k;
                if (on && i.v & 0x20 && !i.m8 && this.a.k === 'full' && after & AH) this.putA();
                if (!on && i.v & 0x20 && i.m8 && this.a.k === 'lo') this.putA();
                if (this.eager) this.putWidths(this.widthAfter(i)[0], this.widthAfter(i)[1]);
                if (on && i.v & 0x10 && !i.x8) {
                    if (after & X) this.x = bin('&', this.useI('x', 0), konst(0xFF, 16), 16);
                    if (after & Y) this.y = bin('&', this.useI('y', 0), konst(0xFF, 16), 16);
                }
                return;
            }
            case 'PHA': this.push(i, this.useA(i.m8, after | 0), this.entryA); return;
            case 'PHX': this.push(i, this.asW(this.useI('x', after), xw), this.entryX); return;
            case 'PHY': this.push(i, this.asW(this.useI('y', after), xw), this.entryY); return;
            case 'PHP': this.liveNow = after | ALLF; this.putFlags(ALLF); this.liveNow = after; this.putWidths(i.m8, i.x8); this.push(i, atom('r->p', 8, ['p']), false); return;
            case 'PHB': this.push(i, this.db === null ? atom('r->db', 8, ['db']) : konst(this.db, 8), true); return;
            case 'PHK': this.push(i, konst(i.pc >> 16, 8), true); return;
            case 'PHD': this.push(i, atom('r->d', 16, ['d']), true); return;
            case 'PEA': this.push(i, konst(i.v, 16), true); return;
            case 'PEI': this.push(i, atom(`DP16(r, 0x${H(i.v, 2)}u)`, 16, ['d'], [{ space: 'dp', at: i.v, w: 2 }]), false); return;
            case 'PLA': newA(this.pull(w / 8, i)); return;
            case 'PLX': setX(this.pull(xw / 8, i)); return;
            case 'PLY': setY(this.pull(xw / 8, i)); return;
            case 'PLP': { const v = this.pull(1, i, true); this.protectP(); this.emit(`r->p = ${v.t};`); this.n = this.z = this.c = this.v = IN_P; [this.pm, this.px] = this.pulledP; return; }
            case 'PLB': { const v = this.pull(1, i); this.protect(q => q !== v && q.regs.has('db')); if (v.c === undefined || v.c !== this.db) this.emit(`r->db = ${cut(v)};`); this.db = v.c ?? null; this.setNZ(v); return; }
            case 'PLD': { const v = this.pull(2, i); this.protect(q => q !== v && q.regs.has('d')); this.emit(`r->d = ${cut(v)};`); this.setNZ(v); return; }
            case 'MVN': case 'MVP': {
                this.liveNow = after | A | X | Y;
                this.settle((after & ~(A | X | Y)) | A | X | Y);
                this.protect(q => q.mem.some(r => r.at !== -1));
                this.emit(`soe_${i.mn.toLowerCase()}(r, 0x${H(i.v & 0xFF, 2)}u, 0x${H(i.v >> 8 & 0xFF, 2)}u);`);
                this.db = i.v & 0xFF; this.entryA = this.entryX = this.entryY = false;
                return;
            }
            case 'JSR': case 'JSL': {
                this.settle(ALL);
                this.putWidths(i.m8, i.x8);
                if (i.mode === 'iabsx') {
                    const bank = i.pc & 0xFF0000;
                    this.emit(`soe_call_rts(0x${H(bank, 6)}u | LONG16(0x${H(bank, 6)}u | (0x${H(i.v, 4)}u + r->x)), r);`);
                    this.notes = 0;
                } else this.call(i, i.mn === 'JSR' ? (i.pc & 0xFF0000) | i.v : i.v, i.mn === 'JSR' ? 'RTS' : 'RTL', false);
                this.entryA = this.entryX = this.entryY = true;               // the walk sees what the callee returned
                return;
            }
            default: throw new Refuse(`${i.mn} at $${H(i.pc, 6)}`);
        }
    }
    /** A value the walk reads off the asm's stack, at its place in the order. */
    private local(t: string, name: string, bytes: number): Val {
        const nm = this.fresh(name, 8 * bytes);
        this.emit(`${nm} = ${t};`);
        this.varReads.set(nm, 1);
        this.notes = 0; this.ptrRead.clear();
        return atom(nm, (8 * bytes) as 8 | 16);
    }
    /** The widths the code behind a PLP runs with. */
    private pOut(i: Ins): [boolean, boolean] {
        const n = decode(this.p, i.next, i.m8, i.x8);
        return [n.m8, n.x8];
    }
    private asW(v: Val, w: 8 | 16): Val { return w === 8 && v.w !== 8 && v.c === undefined ? { t: `(uint8_t)${v.p === PRIMARY ? v.t : `(${v.t})`}`, p: 9, w: 8, regs: v.regs, mem: v.mem } : { ...v, w }; }
    private noteLoadX8(i: Ins, which: 'x' | 'y', after: number): void { void i; void which; void after; }   // INX of a known X stays known

    private stackStore(i: Ins, v: Val): boolean {
        if (i.mode !== 'sr') return false;
        const bytes = i.m8 ? 1 : 2, at = this.stack.length - i.v;
        if (at < 0 || at - (bytes - 1) < 0) { this.note(i, `SOE_PUSH(0x${H(i.pc & 0xFFFF, 4)}, ${cut(v)});`); return true; }   // past its own pushes
        const s = Array.from({ length: bytes }, (_, k) => this.stack[at - k]);
        if (s.some(q => !q) || s[0].of !== bytes || s[0].byte !== 0 || (bytes === 2 && s[1].name !== s[0].name)) throw new Refuse(`$${H(i.pc, 6)} stores across pushes`);
        const nm = s[0].name;
        for (const q of this.stack) if (q.name === nm) q.c = undefined;
        this.protect(q => q !== v && q.regs.has('$' + nm));
        this.vars.set(nm, `uint${8 * bytes}_t`);
        this.emit(`${nm} = ${cut(v)};`);
        this.varReads.set(nm, (this.varReads.get(nm) ?? 0) + 1);
        this.note(i, `SOE_PUSH(0x${H(i.pc & 0xFFFF, 4)}, ${nm});`);
        return true;
    }
    private push(i: Ins, v: Val, known: boolean): void {
        const bytes = v.w / 8, nm = this.nameOf(i.pc), kind = { PHA: 'a', PHX: 'x', PHY: 'y', PHP: 'p', PHB: 'db', PHK: 'k', PHD: 'd', PEA: 'pea', PEI: 'pei' }[i.mn]!;
        const c = this.pushConst.has(i.pc) && !this.sharedSite(i.pc) ? v.c : undefined;
        if (c === undefined) {
            this.protect(q => q !== v && q.regs.has('$' + nm));
            this.vars.set(nm, `uint${v.w}_t`);
            this.emit(`${nm} = ${cut(v)};`);
        }
        if (!known && v.c === undefined) { this.note(i, `SOE_PUSH(0x${H(i.pc & 0xFFFF, 4)}, ${nm});`); this.varReads.set(nm, (this.varReads.get(nm) ?? 0) + 1); }
        for (let k = bytes - 1; k >= 0; k--) this.stack.push({ name: nm, byte: k, of: bytes, c: c === undefined ? undefined : c >> (8 * k) & 0xFF, kind, m8: i.m8, x8: i.x8 });
    }
    /** Two push sites meet in one local: then even a constant has to be stored. */
    private sharedSite(pc: number): boolean {
        const me = this.nameOf(pc);
        for (const b of this.bs.values()) for (const i of b.ins) if (i.pc !== pc && /^P(H|E)/.test(i.mn) && this.nameOf(i.pc) === me) return true;
        // a constant pushed before a join keeps its value only if the flow pass saw it so
        return false;
    }
    private pull(bytes: number, i: Ins, p = false): Val {
        if (this.under.has(i)) {                                            // the caller's bytes (its return address, or a value it left)
            this.stack.length = 0;
            if (p) { const w = this.pOut(i); this.pulledP = w; }
            return this.local(`soe_pull${8 * bytes}(0x${H(i.pc, 6)}u)`, 'pulled', bytes);
        }
        const s = this.stack.splice(this.stack.length - bytes, bytes).reverse();
        if (p) this.pulledP = [s[0].m8!, s[0].x8!];
        return this.fromSlots(s, i);
    }

    /** Does the routine count in decimal (SED before its ADCs)? */
    private entryD(): boolean { return [...this.bs.values()].some(b => b.ins.some(j => j.mn === 'SED')); }
    private adc(i: Ins, w: 8 | 16, after: number): void {
        const dec = this.entryD(), m0 = this.once(this.load(i, w), 'io_value'), sub = i.mn === 'SBC', full = dec || (after & FV) !== 0 || (after & FC) !== 0;
        const a = this.useA(i.m8, 0);
        this.entryA = false;
        if (full) {
            this.extra.push(a, m0);
            const save = this.liveNow; this.liveNow = FC;
            const nz = [this.n, this.z] as const;
            this.putFlags(FC);
            [this.n, this.z] = nz;
            this.liveNow = save; this.extra.length = 0;
            const v: Val = { t: `soe_${sub ? 'sbc' : 'adc'}${w}${dec ? '_decimal' : ''}(r, ${cut(a)}, ${cut(m0)})`, p: PRIMARY, w, regs: new Set([...a.regs, ...m0.regs, 'p']), mem: [...a.mem, ...m0.mem] };
            this.n = this.z = this.c = this.v = IN_P;
            this.setA(v, i.m8);
            this.liveNow = after | AL;
            this.putA();
            return;
        }
        let v: Val;
        if (this.c.k === 'k') v = this.c.c === sub ? bin(sub ? '-' : '+', a, m0, w) : bin(sub ? '-' : '+', bin(sub ? '-' : '+', a, m0, w), konst(1, w), w);
        else {
            const q = this.flagCond('c');
            const bit: Val = q.regs.has('p') && q.t === 'r->p & SOE_C' ? { t: 'r->p & SOE_C', p: 3, w, regs: new Set(['p']), mem: [] } : { t: `${q.t} ? 1 : 0`, p: 0, w, regs: q.regs, mem: q.mem };
            v = sub ? bin('+', bin('-', bin('-', a, m0, w), konst(1, w), w), bit, w) : bin('+', bin('+', a, m0, w), bit, w);
        }
        this.setA(v, i.m8); this.setNZ(v);
        if (v.t.length > 90 && after & AL) this.putA();
    }

    private shift(i: Ins, w: 8 | 16, acc: boolean, after: number): void {
        const left = i.mn === 'ASL' || i.mn === 'ROL', roll = i.mn[0] === 'R', top = w === 8 ? 0x80 : 0x8000;
        if (acc) {
            const a = this.useA(i.m8, 0);
            this.entryA = false;
            if (roll && !(this.c.k === 'k' && !this.c.c)) {
                if (after & FC) {
                    this.extra.push(a);
                    this.putFlags(FC);
                    this.extra.length = 0;
                    this.setA({ t: `soe_${left ? 'rol' : 'ror'}${w}(r, ${cut(a)})`, p: PRIMARY, w, regs: new Set([...a.regs, 'p']), mem: a.mem }, i.m8);
                    this.n = this.z = this.c = IN_P;
                    this.liveNow = after | AL;
                    this.putA();
                    return;
                }
                if (this.c.k === 'k') {
                    const v1 = bin('|', bin(left ? '<<' : '>>', a, konst(1, 8), w), konst(left ? 1 : top, w), w);
                    this.setA(v1, i.m8); this.setNZ(v1);
                    return;
                }
                const q = this.flagCond('c'), bit = left ? '1' : `0x${H(top, w / 4)}`;
                const sh = bin(left ? '<<' : '>>', a, konst(1, 8), w);
                const v: Val = { t: `${operand(sh, '|', false)} | (${/[&|]/.test(q.t) ? `(${q.t})` : q.t} ? ${bit} : 0)`, p: 1, w, wide: left, regs: new Set([...a.regs, ...q.regs]), mem: [...a.mem, ...q.mem] };
                this.setA(v, i.m8); this.setNZ(v);
                return;
            }
            if (after & FC && (a.mem.length || a.p !== PRIMARY) && (a.t.length > 40 || a.mem.length)) {
                // the bit that falls out is read later: keep the value it comes from
                this.setA(a, i.m8); this.liveNow = after | AL; this.putA();
                const b = i.m8 ? this.a8() : this.a16();
                const nm = this.fresh('before', w);
                this.emit(`${nm} = ${cut(b)};`);
                const kept = atom(nm, w), v0 = bin(left ? '<<' : '>>', kept, konst(1, 8), w);
                this.c = { k: 'cond', c: { t: `(${nm} & ${num(left ? top : 1, w)}) != 0`, not: `(${nm} & ${num(left ? top : 1, w)}) == 0`, regs: new Set(), mem: [] } };
                this.setA(v0, i.m8); this.setNZ(v0);
                return;
            }
            const v = bin(left ? '<<' : '>>', a, konst(1, 8), w), t = bin('&', a, konst(left ? top : 1, w), w);
            this.c = t.c !== undefined ? { k: 'k', c: t.c !== 0 } : { k: 'cond', c: { t: `(${t.t}) != 0`, not: `(${t.t}) == 0`, regs: new Set(t.regs), mem: [...t.mem] } };
            this.setA(v, i.m8); this.setNZ(v);
            return;
        }
        const m = this.mem(i, w);
        if (m.io !== undefined) throw new Refuse(`${i.mn} on an I/O register at $${H(i.pc, 6)}`);
        if (roll) {
            this.putFlags(FC);
            this.protect(q => this.clash(m.ref)(q) || q.regs.has('p'));
            this.emit(`${m.t} = soe_${left ? 'rol' : 'ror'}${w}(r, ${m.t});`);
            this.n = this.z = this.c = IN_P;
            return;
        }
        if (after & FC) {
            this.c = IN_P;
            this.protect(q => q.regs.has('p') || this.clash(m.ref)(q));
            this.emit(`soe_carry(r, (${m.t} & ${num(left ? top : 1, w)}) != 0);`);
        } else this.protect(this.clash(m.ref));
        this.emit(left ? `${m.t} = (uint${w}_t)(${m.t} << 1);` : `${m.t} >>= 1;`);
        this.setNZ(atom(m.t, w, [...m.regs], [m.ref]));
    }
    private fresh(base: string, w: number): string {
        let nm = base;
        for (let k = 2; this.vars.has(nm); k++) nm = `${base}_${k}`;
        this.vars.set(nm, `uint${w}_t`);
        return nm;
    }

    // -- one block: its statements and, for a branch, its condition --
    private code = new Map<number, { out: Stmt[]; cond?: Cond }>();
    private write(b: Block): void {
        this.out = [];
        this.a = { k: 'r' }; this.x = this.y = null;
        this.n = this.z = this.c = this.v = IN_P;
        this.stack = this.stackIn.get(b.at)!.map(q => ({ ...q }));
        this.db = this.dbIn.get(b.at)!;
        [this.pm, this.px] = this.eager ? [b.m8, b.x8] : this.pIn.get(b.at)!;
        this.moved = this.movedIn.has(b.at) || b.ins.some(i => this.under.has(i) || i.mn === 'TCS' || i.mn === 'TXS');
        this.notes = 0; this.extra = []; this.ptrRead.clear();
        this.entryA = this.entryX = this.entryY = b.at === this.entry;
        this.liveNow = this.live.in.get(b.at)!;
        if (b.ins.length || b.end.k !== 'tail' || b.end.ins) this.emit(`${this.heads.has(b.at) ? 'SOE_AT_LOOP' : 'SOE_AT'}(0x${H(b.at & 0xFFFF, 4)}${this.heads.has(b.at) ? ', r' : ''});`);
        for (const i of b.ins) { this.seeDb(i); this.step(i); }
        if (b.end.k === 'tail' && !this.p.freeDb.has(b.end.to & 0x3FFFFF) && this.db === null) this.dbCalls.add(bus(b.end.to));
        if (b.end.k === 'table' && this.db === null) this.ownDb = false;
        const live = this.live.out.get(b.at)!;
        if (b.end.k === 'br') {
            const c = this.flagCond(({ 0x10: 'n', 0x30: 'n', 0x50: 'v', 0x70: 'v', 0x90: 'c', 0xB0: 'c', 0xD0: 'z', 0xF0: 'z' } as Record<number, 'n' | 'z' | 'c' | 'v'>)[b.end.ins.op]);
            const set = [0x30, 0x70, 0xB0, 0xF0].includes(b.end.ins.op);     // taken when the flag is set
            const own: Cond = { ...c, regs: new Set(c.regs), mem: [...c.mem] };
            this.extra.push(own as unknown as Val);
            const flag = this[({ 0x10: 'n', 0x30: 'n', 0x50: 'v', 0x70: 'v', 0x90: 'c', 0xB0: 'c', 0xD0: 'z', 0xF0: 'z' } as Record<number, 'n' | 'z' | 'c' | 'v'>)[b.end.ins.op]];
            // a value that ends in its register anyway is read there
            if (live & A || live & X || live & Y) { this.extra.pop(); this.settleRegs(live, flag); const c2 = this.flagCond(({ 0x10: 'n', 0x30: 'n', 0x50: 'v', 0x70: 'v', 0x90: 'c', 0xB0: 'c', 0xD0: 'z', 0xF0: 'z' } as Record<number, 'n' | 'z' | 'c' | 'v'>)[b.end.ins.op]); Object.assign(own, { ...c2, regs: new Set(c2.regs), mem: [...c2.mem] }); this.extra.push(own as unknown as Val); }
            this.liveNow = live;
            this.putFlags(live & ALLF);
            this.extra.length = 0;
            this.code.set(b.at, { out: this.out, cond: set ? own : { ...own, t: own.not, not: own.t } });
            return;
        }
        if (b.end.k === 'go') { this.settle(live); this.code.set(b.at, { out: this.out }); return; }
        this.settle(ALL);
        const ins = b.end.k === 'tail' ? b.end.ins : b.end.ins, last = ins ?? b.ins[b.ins.length - 1];
        if (last) this.putWidths(this.widthAfter(last)[0], this.widthAfter(last)[1]);
        else this.putWidths(b.m8, b.x8);                                       // a branch straight into another routine
        if (b.end.k === 'ret') {
            if (this.stack.length || (b.end.ins.op === 0x6B ? 'RTL' : 'RTS') !== this.ret) this.emit('soe_own_return(r);');
            this.out.push({ ret: true });
        }
        else if (b.end.k === 'stp') { this.emit('soe_stp();'); this.out.push({ ret: true }); }
        else if (b.end.k === 'rom') {
            this.emit(`soe_call_rtl(0x${H(bus(b.end.ins.pc), 6)}u, r);   /* ${b.end.ins.mn === 'RTI' ? 'the RTI' : 'the jump through RAM'}: the ROM code goes on there */`);
            this.out.push({ ret: true });
        }
        else if (b.end.k === 'table') {
            const bank = b.end.ins.pc & 0xFF0000, kind = this.tableRet(b.end.ins) ?? this.ret;
            if (b.end.cases.length) {
                const by = new Map<number, number[]>();
                for (const [x, to] of b.end.cases) by.set(to, [...(by.get(to) ?? []), x]);
                this.emit('switch (r->x) {');
                for (const [to, xs] of by) {
                    this.labels.add(to);
                    while (xs.length > 8) this.emit(xs.splice(0, 8).map(x => `case ${num(x, 16)}:`).join(' '));
                    this.emit(`${xs.map(x => `case ${num(x, 16)}:`).join(' ')} goto ${this.label(to)};`);
                }
                this.emit('default: break;'); this.emit('}');
            }
            this.emit(`soe_call_${kind.toLowerCase()}(0x${H(bank, 6)}u | LONG16(0x${H(bank, 6)}u | (0x${H(b.end.ins.v, 4)}u + r->x)), r);   /* a jump: the handler returns for this routine */`);
            this.out.push({ ret: true });
        } else {
            const kind = this.retOf(b.end.to) ?? this.ret;
            if (!b.ins.length && !b.end.ins && !(this.callsC(b.end.to, kind, true) && this.marked(b.end.to))) this.emit(`SOE_AT(0x${H(b.at & 0xFFFF, 4)});`);
            this.call(last!, b.end.to, kind, true);
            this.out.push({ ret: true });
        }
        this.code.set(b.at, { out: this.out });
    }
    private widthAfter(i: Ins): [boolean, boolean] {
        let { m8, x8 } = i;
        if (i.mn === 'REP') { if (i.v & 0x20) m8 = false; if (i.v & 0x10) x8 = false; }
        if (i.mn === 'SEP') { if (i.v & 0x20) m8 = true; if (i.v & 0x10) x8 = true; }
        if (i.mn === 'PLP') { m8 = this.pm; x8 = this.px; }
        return [m8, x8];
    }
    private settleRegs(want: number, flag: Flag): void {
        const keep = this.liveNow;
        this.liveNow = want | (flag === this.n ? FN : 0) | (flag === this.z ? FZ : 0) | (flag === this.c ? FC : 0) | (flag === this.v ? FV : 0);
        for (let k = 0; k < 4; k++) {
            const pend: ('a' | 'x' | 'y')[] = [];
            if (this.a.k !== 'r' && want & (this.a.k === 'lo' ? AL : A)) pend.push('a');
            if (this.x && want & X) pend.push('x');
            if (this.y && want & Y) pend.push('y');
            if (!pend.length) break;
            const rs = this.roots(), own = { a: this.a.k === 'r' ? null : this.a.v, x: this.x, y: this.y };
            const free = pend.find(g => !rs.some(v => v !== own[g] && v.regs.has(g))) ?? pend[0];
            if (free === 'a') this.putA(); else this.put(free);
        }
        this.liveNow = keep;
    }
    private retOf(target: number, depth = 0): 'RTL' | 'RTS' | null {
        const b = this.p.bound.get(target & 0x3FFFFF);
        if (b) return b.ret;
        if (depth > 6) return null;
        const f = this.p.cdl ? this.p.cdl[target & 0x3FFFFF] : 0;
        const ls = walk(this.p.rom, target, this.p.cdl, !!(f & 0x20), !!(f & 0x10), 3000);
        for (const l of ls) { if (l.bytes[0] === 0x6B) return 'RTL'; if (l.bytes[0] === 0x60 && !l.text.startsWith('RTS to')) return 'RTS'; }
        for (const l of ls) if (l.bytes[0] === 0x5C) return this.retOf(l.bytes[1] | l.bytes[2] << 8 | l.bytes[3] << 16, depth + 1);
        return null;
    }
    private tableRet(i: Ins): 'RTL' | 'RTS' | null {
        const bank = i.pc & 0xFF0000, at = (bank | i.v) & 0x3FFFFF, kinds = new Set<'RTL' | 'RTS'>();
        for (let k = 0; k < 64; k++) {
            const to = bank | this.p.rom[at + 2 * k] | this.p.rom[at + 2 * k + 1] << 8;
            if (!isRec(this.p, to)) break;
            const r = this.retOf(to);
            if (r) kinds.add(r);
        }
        return kinds.size === 1 ? [...kinds][0] : null;
    }

    // -- nesting --
    private labels = new Set<number>();
    private written = new Set<number>();
    private isExit(b: number): boolean {
        const c = this.code.get(b)!, e = this.bs.get(b)!.end;
        return e.k !== 'br' && e.k !== 'go' && c.out.length <= 6;
    }
    private build(): Stmt[] {
        const kids = new Map<number, number[]>();
        for (const b of this.rpo.slice(1)) { const d = this.idom.get(b)!; kids.set(d, [...(kids.get(d) ?? []), b]); }
        const fwd = (b: number) => this.bs.get(b)!.preds.filter(q => this.pos(q) < this.pos(b)).length;
        type Ctx = { next: number | null; loop: { head: number; follow: number | null; nextIsHead: boolean } | null };
        const done = new Set<number>();
        const jump = (from: number, to: number, ctx: Ctx): Stmt[] => {
            if (this.pos(to) <= this.pos(from)) {                            // back to a loop's head
                if (ctx.loop?.head === to) return ctx.next === to ? [] : [{ cont: true }];
                this.labels.add(to); return [{ goto: to }];
            }
            if (ctx.next === to) return [];
            if (fwd(to) === 1 && this.idom.get(to) === from && !hoisted.has(to)) return tree(to, ctx);
            if (this.isExit(to) && fwd(to) > 1) return structuredClone(this.code.get(to)!.out);
            if (ctx.loop && ctx.loop.follow === to) return [{ brk: true }];
            this.labels.add(to);
            return [{ goto: to }];
        };
        const hoisted = new Set<number>();
        const merges = (b: number, inLoop: Set<number> | null) => (kids.get(b) ?? []).filter(k => !hoisted.has(k) && (fwd(k) > 1 && !this.isExit(k)) && (!inLoop || inLoop.has(k)));
        const tree = (b: number, ctx: Ctx): Stmt[] => {
            const body = this.loops.get(b);
            if (!body) return plain(b, ctx, null);
            // what the loop's blocks leave to, outside it, follows the loop
            const outs = this.rpo.filter(k => !body.has(k) && body.has(this.idom.get(k)!)
                && (!this.isExit(k) || (fwd(k) === 1 && this.bs.get(this.idom.get(k)!)!.succ.includes(b))));
            outs.forEach(k => hoisted.add(k));
            const follow = outs[0] ?? (ctx.next !== null && [...body].some(k => this.bs.get(k)!.succ.includes(ctx.next!)) ? ctx.next : null);
            const inner = plain(b, { next: b, loop: { head: b, follow, nextIsHead: true } }, body);
            const res: Stmt[] = [{ label: b }, this.tidyLoop(inner)];
            outs.forEach((k, n) => { this.placed.add(k); res.push({ label: k }, ...tree(k, { next: outs[n + 1] ?? ctx.next, loop: ctx.loop })); });
            return res;
        };
        const plain = (b: number, ctx: Ctx, inLoop: Set<number> | null): Stmt[] => {
            if (done.has(b)) throw new Refuse(`block $${H(b, 6)} twice`);
            done.add(b);
            const ms = merges(b, inLoop), first = ms[0] ?? ctx.next, c = this.code.get(b)!, e = this.bs.get(b)!.end;
            const res: Stmt[] = [...c.out], here: Ctx = { next: first, loop: ctx.loop };
            if (e.k === 'br') {
                if (e.taken === e.not) res.push(...jump(b, e.not, here));
                else res.push({ if: c.cond!.t, not: c.cond!.not, then: jump(b, e.taken, here), else: jump(b, e.not, here) });
            } else if (e.k === 'go') res.push(...jump(b, e.to, here));
            ms.forEach((k, n) => res.push({ label: k }, ...tree(k, { next: ms[n + 1] ?? ctx.next, loop: ctx.loop })));
            return res;
        };
        return tree(this.entry, { next: null, loop: null });
    }
    private label(k: number): string { return `at_${H(k & 0xFFFF, 4)}${k > 0xFFFFFF ? `_${(k >>> 24) + 1}` : ''}`; }
    /** The blocks one after another, their edges as gotos: for control flow that does not nest. */
    private lines(): Stmt[] {
        const out: Stmt[] = [], go = (to: number, next: number | undefined): Stmt[] => { if (to === next) return []; this.labels.add(to); return [{ goto: to }]; };
        this.rpo.forEach((k, n) => {
            const b = this.bs.get(k)!, c = this.code.get(k)!, next = this.rpo[n + 1], e = b.end;
            out.push({ label: k }, ...c.out);
            if (e.k === 'go') out.push(...go(e.to, next));
            if (e.k === 'br' && e.taken === e.not) out.push(...go(e.not, next));
            else if (e.k === 'br') {
                if (e.taken === next) out.push({ if: c.cond!.not, not: c.cond!.t, then: go(e.not, undefined), else: [] });
                else out.push({ if: c.cond!.t, not: c.cond!.not, then: go(e.taken, undefined), else: [] }, ...go(e.not, next));
            }
        });
        // labels a switch names were added while the blocks were written
        for (const b of this.bs.values()) if (b.end.k === 'table') for (const [, to] of b.end.cases) this.labels.add(to);
        return out;
    }
    private placed = new Set<number>();
    /** `for (;;) { ...; if (c) continue; break; }` as `do { ... } while (c)`. */
    private tidyLoop(body: Stmt[]): Stmt {
        const has = (l: Stmt[], what: 'cont'): boolean => l.some(s => typeof s === 'object' && (what in s || ('if' in s && (has(s.then, what) || has(s.else, what)))));
        const last = body[body.length - 1];
        if (last && typeof last === 'object' && 'if' in last) {
            const brk = (l: Stmt[]) => l.length === 1 && typeof l[0] === 'object' && 'brk' in l[0], rest = body.slice(0, -1);
            if (!has(rest, 'cont')) {
                if (!last.then.length && brk(last.else)) return { do: rest, while: last.if };
                if (!last.else.length && brk(last.then)) return { do: rest, while: last.not };
            }
        }
        return { loop: body };
    }

    // -- text --
    private render(l: Stmt[], ind: number, tail: boolean): string[] {
        const pad = ' '.repeat(ind), out: string[] = [];
        l.forEach((s, k) => {
            const end = tail && k === l.length - 1;
            if (typeof s === 'string') { out.push(...this.wrap(pad, s)); return; }
            if ('label' in s) { if (this.labels.has(s.label) && !this.written.has(s.label)) { this.written.add(s.label); out.push(`${' '.repeat(Math.max(0, ind - 4))}${this.label(s.label)}:`); } return; }
            if ('goto' in s) { out.push(`${pad}goto ${this.label(s.goto)};`); return; }
            if ('brk' in s) { out.push(`${pad}break;`); return; }
            if ('cont' in s) { out.push(`${pad}continue;`); return; }
            if ('ret' in s) { if (!end) out.push(`${pad}return;`); return; }
            if ('loop' in s) { out.push(`${pad}for (;;) {`, ...this.render(s.loop, ind + 4, false), `${pad}}`); return; }
            if ('do' in s) { out.push(`${pad}do {`, ...this.render(s.do, ind + 4, false), `${pad}} while (${s.while});`); return; }
            let { then: t, else: e } = s, c = s.if;
            if (!t.length && !e.length) return;
            const leaves = (q: Stmt[]): boolean => { const z = q[q.length - 1]; return !!z && typeof z === 'object' && ('ret' in z || 'goto' in z || 'brk' in z || 'cont' in z || ('if' in z && z.then.length > 0 && z.else.length > 0 && leaves(z.then) && leaves(z.else))); };
            if (!t.length || (leaves(e) && !leaves(t) && e.length <= t.length)) { [t, e] = [e, t]; c = s.not; }
            if (leaves(t) && e.length) {
                out.push(`${pad}if (${c}) {`, ...this.render(t, ind + 4, false), `${pad}}`, ...this.render(e, ind, end));
                return;
            }
            out.push(`${pad}if (${c}) {`, ...this.render(t, ind + 4, end));
            if (e.length) out.push(`${pad}} else {`, ...this.render(e, ind + 4, end));
            out.push(`${pad}}`);
        });
        return out;
    }
    private wrap(pad: string, s: string): string[] {
        if (pad.length + s.length <= 130) return [pad + s];
        const cutAt = s.lastIndexOf(' ', 128 - pad.length);
        return cutAt < 20 ? [pad + s] : [pad + s.slice(0, cutAt), ...this.wrap(pad + '    ', s.slice(cutAt + 1))];
    }

    /** Blocks in the order a reader meets them; the stores to locals nobody reads are dropped. */
    draft(): Draft {
        this.live = liveness(this.bs, this.exact);
        for (const b of this.rpo) this.write(this.bs.get(b)!);
        let tree: Stmt[] | null = null;
        if (!this.flat) try { tree = this.build(); } catch (e) { if (!(e instanceof Refuse)) throw e; this.labels.clear(); }
        let body = this.render(tree ?? this.lines(), 4, true);
        // `label:` needs a statement behind it; a break out of a loop to code that follows it needs none
        body = body.filter((l, k) => !(/^\s*at_\w+:$/.test(l) && !body.some(q => q.includes(`goto ${l.trim().slice(0, -1)};`)) && k >= 0));
        // a value kept that nothing read after all; then the kept ones numbered as they come
        for (let again = true; again;) {
            again = false;
            const all = body.join('\n');
            for (const n of [...this.vars.keys()].filter(q => /^kept/.test(q))) {
                if ((all.match(new RegExp(`\\b${n}\\b`, 'g')) ?? []).length !== 1) continue;
                const k = body.findIndex(l => new RegExp(`^\\s*${n} = (?!.*soe_(io|pull|stack|adc|sbc|ro)).*;$`).test(l));
                if (k >= 0) { body.splice(k, 1); this.vars.delete(n); again = true; break; }
            }
        }
        const order = [...new Set((body.join('\n').match(/\bkept(_\d+)?\b/g) ?? []))].filter(n => this.vars.has(n)), to = new Map(order.map((n, k) => [n, k ? `kept_${k + 1}` : 'kept']));
        body = body.map(l => l.replace(/\bkept(_\d+)?\b/g, n => to.get(n) ?? n));
        for (const [n, t] of order.map(n => [n, this.vars.get(n)!])) { this.vars.delete(n); this.vars.set(' ' + to.get(n)!, t); }
        for (const n of [...this.vars.keys()].filter(q => q[0] === ' ')) { const t = this.vars.get(n)!; this.vars.delete(n); this.vars.set(n.slice(1), t); }
        const joined = body.join('\n');
        const decl: string[] = [];
        for (const [n, t] of this.vars) {
            const reads = (joined.match(new RegExp(`\\b${n}\\b`, 'g')) ?? []).length, writes = (joined.match(new RegExp(`^\\s*${n} = `, 'gm')) ?? []).length;
            if (reads === writes) body = body.filter(l => !new RegExp(`^\\s*${n} = r->\\w+;$`).test(l));
            if (body.some(l => new RegExp(`\\b${n}\\b`).test(l))) decl.push(`    ${t} ${n};`);
        }
        const ret = this.ret, bank = H(this.entry >> 16, 2), at = H(this.entry & 0xFFFF, 4);
        const known = this.p.byAddr.get(this.entry & 0x3FFFFF), k = knowledge(this.name);
        const f = this.bs.get(this.entry)!;
        const first = f.ins[0] ?? null;
        const widths = `${f.m8 ? '8' : '16'}-bit A, ${f.x8 ? '8' : '16'}-bit X and Y`;
        void first;
        const head = [`$${bank}:${at} ${this.name}, ${ret}, ${widths}.`];
        if (known?.title) head.push(...fold(known.title + (/[.!?]$/.test(known.title) ? '' : '.')));
        if (k?.text && k.text.length > 20 && !known?.title.includes(k.text)) head.push('', ...fold(k.text.length > 700 ? k.text.slice(0, k.text.lastIndexOf('. ', 700) + 1) || k.text.slice(0, 700) : k.text));
        head.push('', ...fold(`Drafted from the asm by tools/c-to-rom/draft.mts${k?.confidence ? `; the description is the knowledge entry's (${k.confidence})` : ''}.`));
        const defs = [...this.uses].sort();
        const func = (this.ownDb && [...this.bs.values()].some(b => b.ins.some(i => i.mn === 'PLB')) ? `\nSOE_OWN_DB(${[this.name, ...[...this.dbCalls].map(c => `0x${H(c, 6)}`)].join(', ')})\n`
            : (this.wramDb ? `\nSOE_WRAM_DB(${this.name})\n` : '') + (this.dbCalls.size ? `\nSOE_ENTRY_DB(${[this.name, ...[...this.dbCalls].map(c => `0x${H(c, 6)}`)].join(', ')})\n` : ''))
            + `\nSOE_BIND(${this.name}, 0x${bank}${at}, ${ret})\n{\n${decl.length ? decl.join('\n') + '\n\n' : ''}${body.join('\n')}\n}\n`;
        this.text = `/*\n${head.map(l => l ? ` * ${l}` : ' *').join('\n')}\n */\n#include "soe.h"\n#include "soe_ram.h"\n`
            + (defs.length ? '\n' + defs.join('\n') + '\n' : '')
            + (this.protos.size ? '\n' + [...this.protos.values()].join('\n') + '\n' : '')
            + func;
        return { name: this.name, addr: this.entry, ret, file: `reconstructed-c/${bank}/${bank}${at}_${this.name}.c`, text: this.text, inlined: [...this.inlined], gotos: (this.text.match(/\bgoto /g) ?? []).length,
            insns: [...this.bs.values()].reduce((s, b) => s + b.ins.length + (b.end.k === 'go' || b.end.k === 'tail' && !b.end.ins ? 0 : 1), 0), callees: [...this.callees], romCalls: [...this.romCalls], loops: this.loops.size, defs, protos: [...this.protos.values()], func };
    }
}
const fold = (t: string, n = 118): string[] => {
    const out: string[] = [];
    let l = '';
    for (const w of t.split(/\s+/)) { if (l && l.length + 1 + w.length > n) { out.push(l); l = w; } else l = l ? l + ' ' + w : w; }
    return l ? [...out, l] : out;
};

/** One routine's draft; `inline` names entries (file offsets) to take into it instead of ending there. */
export function draft(p: Project, addr: number, inline: Set<number> = new Set()): Draft {
    const r = p.byAddr.get(addr & 0x3FFFFF);
    if (!r) throw new Refuse(`no routine known at $${H(addr, 6)}`);
    return new Drafter(p, bus(addr), r.name, inline).draft();
}

/** The drafted body into the file that already binds the routine: its header, names and other bindings stay. */
function replaceIn(p: Project, d: Draft, file: string): void {
    let t = readFileSync(file, 'utf8');
    const bind = new RegExp(`^SOE_BIND\\(\\s*${d.name}\\s*,[^)]*\\)(;?)[ \\t]*\\n?`, 'm').exec(t);
    if (bind?.[1]) t = t.slice(0, bind.index) + t.slice(bind.index + bind[0].length);           // named first, defined further down as a plain function
    const at = bind?.[1] ? new RegExp(`^(static )?void\\s+${d.name}_bind\\([^)]*\\)(?=\\s*\\{)`, 'm').exec(t)
        ?? new RegExp(`^SOE_BIND\\(\\s*${d.name}\\s*,[^)]*\\)(?=\\s*\\{)`, 'm').exec(t) : bind;
    if (!at) throw new Refuse(`no SOE_BIND of ${d.name} in ${file}`);
    let k = t.indexOf('{', at.index + at[0].length), depth = 0;
    for (; k < t.length; k++) { if (t[k] === '{') depth++; if (t[k] === '}' && --depth === 0) break; }
    const said = '/* The body is a draft (tools/c-to-rom/draft.mts --replace): the hand-written one was off where the recordings do not go\n * (the recomp\'s bind check: registers, flags or clocks). */\n';
    let own = d.func.replace(/^\n/, '');
    const gate = new RegExp(`(?:SOE_(?:OWN|ENTRY|WRAM)_DB\\(${d.name}[^)]*\\)\\n\\n)+`).exec(own);
    if (gate && !new RegExp(`SOE_DB_GATE\\(\\s*${d.name}\\s*\\)`).test(t)) own = gate[0].trimEnd() + '\n\n' + said + own.replace(gate[0], ''); else own = said + own.replace(gate?.[0] ?? '\0', '');
    t = t.slice(0, at.index) + own.trimEnd() + t.slice(k + 1);
    const add = [...d.defs.filter(l => !new RegExp(`^#define\\s+${/^#define (\w+)/.exec(l)![1]}\\b`, 'm').test(t)),
        ...d.protos.filter(l => { const n = /void (\w+)\(/.exec(l)![1]; return !new RegExp(`^(void ${n}\\(|SOE_BIND\\(${n.replace(/_bind$/, '')},)`, 'm').test(t.slice(0, at.index)); })];
    if (/\b\w+_ADDR\b/.test(d.func) && !t.includes('"soe_ram.h"')) t = t.replace('#include "soe.h"\n', '#include "soe.h"\n#include "soe_ram.h"\n');
    if (add.length) { const inc = [...t.matchAll(/^#include .*\n/gm)].pop()!, e = inc.index + inc[0].length; t = t.slice(0, e) + '\n' + add.join('\n') + '\n' + t.slice(e); }
    // the rating block's sizes and parity were the old body's: rate-files.mts --update writes a new one
    t = t.replace(/\/\*\s*\*\s*Routine Rating & Verification:[\s\S]*?\*\/\n?\n?/g, '');
    writeFileSync(file, t.trimEnd() + '\n');
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const a = process.argv.slice(2), oi = a.indexOf('--out');
    const out = oi >= 0 ? a[oi + 1] : null, stdout = a.includes('--stdout'), replace = a.includes('--replace'), force = replace || a.includes('--force');
    const names = a.filter((x, i) => !x.startsWith('--') && (oi < 0 || i !== oi + 1));
    if (a.includes('--open')) { const q = loadProject(); names.push(...[...q.byAddr.values()].filter(r => q.called.has(r.addr & 0x3FFFFF)).map(r => r.name)); }
    if (!names.length) { console.error('usage: draft.mts [--out <dir>] [--stdout] [--force] <name | bus address> ...'); process.exit(2); }
    const skip = new Set((process.env.DRAFT_SKIP ?? '').split(','));   // entries the recomp binds by hand
    const p = loadProject(), byName = new Map([...p.byAddr.values()].map(r => [r.name, r]));
    let bad = 0;
    // an address inside a routine under a name of its own (an interrupt handler behind its REP)
    const own = (n: string) => /^(\w+)=([0-9A-Fa-f]{6})$/.exec(n);
    for (const n of names) { const m = own(n); if (m) { const at = parseInt(m[2], 16); p.byAddr.set(at & 0x3FFFFF, { name: m[1], addr: at, end: at, title: '' }); p.called.add(at & 0x3FFFFF); } }
    for (const n of names) {
        const r = own(n) ? p.byAddr.get(parseInt(own(n)![2], 16) & 0x3FFFFF) : byName.get(n) ?? p.byAddr.get(parseInt(n.replace(/[$:]/g, ''), 16) & 0x3FFFFF);
        if (!r) { console.error(`${n}: unknown`); bad++; continue; }
        if (skip.has(r.name)) continue;
        if (p.bound.has(r.addr & 0x3FFFFF) && !force) { if (!a.includes('--open')) console.error(`${r.name}: bound already (--force to see a draft)`); continue; }
        try {
            const old = p.bound.get(r.addr & 0x3FFFFF);
            if (force) p.bound.delete(r.addr & 0x3FFFFF);
            const d = draft(p, r.addr);
            if (old) p.bound.set(r.addr & 0x3FFFFF, old);
            if (replace) { if (!old) throw new Refuse('not bound yet'); d.name = old.name; d.func = d.func.replaceAll(r.name, old.name); replaceIn(p, d, join(REPO, old.file)); console.log(`${d.name}: ${old.file}`); continue; }
            if (stdout) { console.log(d.text); continue; }
            const f = out ? join(out, d.file.split('/').pop()!) : join(REPO, d.file);
            mkdirSync(join(f, '..'), { recursive: true });
            writeFileSync(f, d.text);
            console.log(`${d.name}: ${f} (${d.insns} instructions, ${d.gotos} gotos)`);
        } catch (e) { if (!(e instanceof Refuse)) throw e; bad++; console.error(`${r.name}: refused, ${e.message}`); }
    }
    process.exitCode = bad ? 1 : 0;
}
