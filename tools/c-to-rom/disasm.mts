// A linear 65816 listing of the base ROM (or any image), for writing C against the asm. Operand widths come from the
// CDL library of the ROM where it recorded the instruction (ACC8/IDX8 on opcode heads, cdl-recorder skill), else
// from following REP/SEP from the given entry widths. `*` marks widths taken from the CDL; `?` code never recorded.
//   node tools/c-to-rom/disasm.mts <bus address hex> [count=40] [--walk] [--m8] [--x8] [--rom <file>]
// --walk: the whole routine (every path from the entry to its returns), not `count` linear instructions.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { stripHeader } from './emu.mts';

const require = createRequire(import.meta.url);
const { OPCODES, MODE_SIZE } = require('../../dist/platform/snes/opcodes-65816');

const h = (v: number, n: number) => v.toString(16).toUpperCase().padStart(n, '0');

/** HiROM: bus address to file offset (both the $C0+ and the $80+ upper-half forms). */
export const fileOffset = (bus: number) => bus & 0x3FFFFF;

export interface Line { pc: number; bytes: number[]; text: string; m8: boolean; x8: boolean; cdl: boolean | null; to?: number[] }

const CDL_CODE = 0x01, CDL_IDX8 = 0x10, CDL_ACC8 = 0x20;
const CDL_DIR = join(homedir(), 'Library/Application Support/Code/User/globalStorage/rbin.everscript/cdl-library');

/** rom.cdl of this ROM's CDL library (one flag byte per file offset), or null. */
export function cdlFor(rom: Uint8Array): Uint8Array | null {
    const f = join(CDL_DIR, createHash('sha1').update(rom.subarray(0, 0x300000)).digest('hex'), 'rom.cdl');
    try {
        return existsSync(f) ? new Uint8Array(readFileSync(f)) : null;
    } catch {
        return null;
    }
}

export function disassemble(rom: Uint8Array, pc: number, count: number, m8 = false, x8 = false, cdl: Uint8Array | null = null): Line[] {
    const out: Line[] = [];
    for (let i = 0; i < count; i++) {
        const at = fileOffset(pc), op = rom[at], { mnemonic, mode } = OPCODES[op];
        const flags = cdl && at < cdl.length ? cdl[at] : 0;
        if (flags & CDL_CODE) { m8 = (flags & CDL_ACC8) !== 0; x8 = (flags & CDL_IDX8) !== 0; }
        let size = MODE_SIZE[mode];
        if (size === 'M') size = m8 ? 1 : 2;
        if (size === 'X') size = x8 ? 1 : 2;
        const bytes = Array.from(rom.subarray(at, at + 1 + (size as number)));
        const v = bytes.slice(1).reduce((s, b, k) => s | b << (8 * k), 0);
        const next = (pc & 0xFF0000) | ((pc + bytes.length) & 0xFFFF);
        const rel = (d: number) => '$' + h((pc & 0xFF0000) | ((next + d) & 0xFFFF), 6);
        const arg: Record<string, string> = {
            imp: '', acc: 'A', imm8: `#$${h(v, 2)}`, immM: `#$${h(v, 2 * (size as number))}`, immX: `#$${h(v, 2 * (size as number))}`,
            dp: `$${h(v, 2)}`, dpx: `$${h(v, 2)},x`, dpy: `$${h(v, 2)},y`, idp: `($${h(v, 2)})`, idpx: `($${h(v, 2)},x)`,
            idpy: `($${h(v, 2)}),y`, ildp: `[$${h(v, 2)}]`, ildpy: `[$${h(v, 2)}],y`, abs: `$${h(v, 4)}`, absx: `$${h(v, 4)},x`,
            absy: `$${h(v, 4)},y`, long: `$${h(v, 6)}`, longx: `$${h(v, 6)},x`, sr: `$${h(v, 2)},s`, isry: `($${h(v, 2)},s),y`,
            rel8: rel((v << 24) >> 24), rel16: rel((v << 16) >> 16), iabs: `($${h(v, 4)})`, iabsx: `($${h(v, 4)},x)`,
            ilabs: `[$${h(v, 4)}]`, bm: `$${h(v & 0xFF, 2)},$${h(v >> 8, 2)}`, pea: `$${h(v, 4)}`, pei: `($${h(v, 2)})`,
        };
        out.push({ pc, bytes, text: `${mnemonic} ${arg[mode]}`.trim(), m8, x8, cdl: cdl ? (flags & CDL_CODE) !== 0 : null });
        if (mnemonic === 'REP') { if (v & 0x20) m8 = false; if (v & 0x10) x8 = false; }
        if (mnemonic === 'SEP') { if (v & 0x20) m8 = true; if (v & 0x10) x8 = true; }
        pc = next;
    }
    return out;
}

/** The entries of the table a `JMP (abs,x)` at `pc` reads that lead to recorded code: [X, target]. The words run up to the first
 * handler behind the table; an entry the recordings never took is left out. */
export function tableCases(rom: Uint8Array, cdl: Uint8Array, pc: number, table: number): [number, number][] {
    const bank = pc & 0xFF0000, out: [number, number][] = [], code = (a: number) => { const f = fileOffset(bank | (a & 0xFFFF)); return f < cdl.length && (cdl[f] & CDL_CODE) !== 0; };
    let end = 0x10000;
    for (let k = 0; k < 256 && table + 2 * k < end; k++) {
        if (code(table + 2 * k)) break;
        const at = fileOffset(bank | (table + 2 * k)), w = rom[at] | rom[at + 1] << 8;
        if (w > table && w < end) end = w;
        if (code(w)) out.push([2 * k, bank | w]);
    }
    return out;
}

/** Every instruction reachable from `entry` inside its bank without following calls: branches and jumps with a
 * fixed target are followed, RTS/RTL/RTI and indirect jumps end a path; with `tables` and a CDL, `JMP ($table,x)` follows its
 * table's words while each points at recorded code (`$8F:9EC3`'s edge handlers; only build.mts's return check). Sorted by address. */
/** `tails`: file offsets the walk does not enter (code a C runs as ROM through soe_call_*, reached by a tail jump or by
 * falling into it). BRK, COP and STP end a path: they halt this game's CPU.
 * `tables` as a set of low addresses (the marks of a C): the handlers with a mark are the C's own and are followed (Line.to). */
export function walk(rom: Uint8Array, entry: number, cdl: Uint8Array | null, m8 = false, x8 = false, max = 2000,
    tails: Set<number> = new Set(), calls = false, tables: boolean | Set<number> = false): Line[] {
    const seen = new Map<number, Line>();
    const todo: [number, boolean, boolean][] = [[entry, m8, x8]];
    while (todo.length && seen.size < max) {
        let [pc, pm, px] = todo.pop()!;
        const path: Line[] = [];
        while (!seen.has(pc) && seen.size < max && !(pc !== entry && tails.has(pc & 0x3FFFFF))) {
            const [l] = disassemble(rom, pc, 1, pm, px, cdl);
            seen.set(pc, l);
            path.push(l);
            ({ m8: pm, x8: px } = l);
            const op = l.bytes[0];
            if (l.text.startsWith('REP')) { if (l.bytes[1] & 0x20) pm = false; if (l.bytes[1] & 0x10) px = false; }
            if (l.text.startsWith('SEP')) { if (l.bytes[1] & 0x20) pm = true; if (l.bytes[1] & 0x10) px = true; }
            const target = /\$([0-9A-F]{6})$/.exec(l.text);
            const branch = OPCODES[op].mode === 'rel8' || OPCODES[op].mode === 'rel16';
            if (branch && target) todo.push([parseInt(target[1], 16), pm, px]);
            if (op === 0x4C) todo.push([(pc & 0xFF0000) | (l.bytes[1] | l.bytes[2] << 8), pm, px]);   // JMP abs
            if (op === 0x7C && cdl && tables instanceof Set) {
                l.to = tableCases(rom, cdl, pc, l.bytes[1] | l.bytes[2] << 8).map(c => c[1]).filter(t => tables.has(t & 0xFFFF));
                for (const to of l.to) todo.push([to, pm, px]);
            } else if (op === 0x7C && cdl && tables) {                                                                  // JMP (abs,x)
                const table = (pc & 0xFF0000) | (l.bytes[1] | l.bytes[2] << 8);
                for (let i = 0; i < 64; i++) {
                    const at = fileOffset((table & 0xFF0000) | ((table + 2 * i) & 0xFFFF));
                    const to = (pc & 0xFF0000) | (rom[at] | rom[at + 1] << 8), code = fileOffset(to);
                    if (!(code < cdl.length && cdl[code] & CDL_CODE)) break;
                    todo.push([to, pm, px]);
                }
            }
            // calls: into JSR/JSL targets too, except those in `tails` (code the C hands to the ROM)
            const callee = op === 0x20 ? (pc & 0xFF0000) | (l.bytes[1] | l.bytes[2] << 8)
                : op === 0x22 ? l.bytes[1] | l.bytes[2] << 8 | l.bytes[3] << 16 : -1;
            if (calls && callee >= 0 && !tails.has(callee & 0x3FFFFF)) todo.push([callee, pm, px]);
            // LDA #address; PHA; RTS: a jump to the byte behind it (the end of the LZSS decompressor, $8C:9A05)
            const lda = path[path.length - 3], pha = path[path.length - 2];
            if (op === 0x60 && pha?.bytes[0] === 0x48 && lda?.bytes[0] === 0xA9 && lda.bytes.length === 3) {
                const to = (pc & 0xFF0000) | (((lda.bytes[1] | lda.bytes[2] << 8) + 1) & 0xFFFF);
                l.text = `RTS to $${h(to, 6)}`;                                                  // no return of the routine
                todo.push([to, pm, px]);
            }
            if ([0x60, 0x6B, 0x40, 0x80, 0x82, 0x4C, 0x5C, 0x6C, 0x7C, 0xDC, 0xDB, 0x00, 0x02].includes(op)) break;
            pc = (pc & 0xFF0000) | ((pc + l.bytes.length) & 0xFFFF);
        }
    }
    return [...seen.values()].sort((a, b) => a.pc - b.pc);
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const a = process.argv.slice(2), flag = (n: string) => a.includes('--' + n);
    const ri = a.indexOf('--rom');
    const romPath = ri >= 0 ? a[ri + 1] : require('../rom').baseRomOrExit('evermore');
    const [addr, count = '40'] = a.filter((x, i) => !x.startsWith('--') && i !== ri + 1 || ri < 0 && !x.startsWith('--'));
    const rom = stripHeader(new Uint8Array(readFileSync(romPath)));
    const list = flag('walk') ? walk(rom, parseInt(addr, 16), cdlFor(rom), flag('m8'), flag('x8'))
        : disassemble(rom, parseInt(addr, 16), Number(count), flag('m8'), flag('x8'), cdlFor(rom));
    let last = -1;
    for (const l of list) {
        if (last >= 0 && l.pc !== last) console.log('        ...');
        last = (l.pc & 0xFF0000) | ((l.pc + l.bytes.length) & 0xFFFF);
        console.log(`${h(l.pc >> 16, 2)}:${h(l.pc & 0xFFFF, 4)}  ${l.bytes.map(b => h(b, 2)).join(' ').padEnd(12)} ${l.cdl === null ? ' ' : l.cdl ? '*' : '?'}${l.m8 ? 'm8' : '  '}${l.x8 ? 'x8' : '  '} ${l.text}`);
    }
}
