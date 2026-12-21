// Ownership: the small parts of a readable Asar patch (asar-patch.ts): bytes as rows or text, the game's code a
// hook replaces as words for a comment, a hook's remaining bytes as instructions Asar assembles back to the same
// bytes, and names that are valid Asar labels. Hardware facts only, no game.

import { decodeAt, formatInstruction } from '../cdl/disasm';
import type { Instruction } from '../cdl/disasm';

export const hex = (v: number, n: number): string => v.toString(16).toUpperCase().padStart(n, '0');
export const bus = (v: number): string => '$' + hex(v, 6);
/** `$80:847A`, as addresses read in comments. */
export const busColon = (v: number): string => `$${hex(v >> 16, 2)}:${hex(v & 0xffff, 4)}`;
/** A value as a setting reads best: small numbers in decimal, the rest as hex of the field's width. */
export const valueText = (v: number, bytes: number): string => (v < 10 ? String(v) : '$' + hex(v, bytes * 2));
export const word = (bytes: readonly number[], i: number): number => bytes[i] | bytes[i + 1] << 8;

/** `bytes` as `db` rows of 16. */
export function dbRows(bytes: readonly number[], indent = '    '): string[] {
    const out: string[] = [];
    for (let i = 0; i < bytes.length; i += 16) out.push(indent + 'db ' + bytes.slice(i, i + 16).map((b) => '$' + hex(b, 2)).join(','));
    return out;
}

/** `bytes` as `dw` rows of 8 words. */
export function dwRows(bytes: readonly number[], indent = '    '): string[] {
    const out: string[] = [];
    for (let i = 0; i + 1 < bytes.length; i += 16) out.push(indent + 'dw ' + Array.from({ length: Math.min(8, (bytes.length - i) >> 1) }, (_, k) => '$' + hex(word(bytes, i + 2 * k), 4)).join(','));
    return out;
}

/** `bytes` as one `db "text"` line when they are plain text (a mark, a name), else null. */
export function textRow(bytes: readonly number[], indent = '    '): string | null {
    return bytes.length >= 4 && bytes.every((b) => b >= 0x20 && b < 0x7f && b !== 0x22) ? `${indent}db "${String.fromCharCode(...bytes)}"` : null;
}

/** SNES colors (BGR555 words) as `dw rgb(red, green, blue)` rows of four; `rgb` is include/colors.asm's. */
export function colorRows(bytes: readonly number[], indent = '    '): string[] {
    const out: string[] = [], rgb = (c: number) => `rgb(${c & 31}, ${c >> 5 & 31}, ${c >> 10 & 31})`;
    for (let i = 0; i + 1 < bytes.length; i += 8) out.push(indent + 'dw ' + Array.from({ length: Math.min(4, (bytes.length - i) >> 1) }, (_, k) => rgb(word(bytes, i + 2 * k))).join(', '));
    return out;
}

/** `text` as comment lines of at most `width`: the first starts with `lead`, the rest are indented under it. */
export function commentWrap(text: string, lead = '', width = 110): string[] {
    const room = width - 2 - lead.length, words = text.split(/\s+/).filter(Boolean), lines: string[] = [];
    for (const w of words) {
        const last = lines.length - 1;
        if (last >= 0 && lines[last].length + 1 + w.length <= room) lines[last] += ' ' + w; else lines.push(w);
    }
    return lines.map((l, i) => `; ${i ? ' '.repeat(lead.length) : lead}${l}`);
}

/** A word Asar takes as a label. */
export const isLabel = (name: string): boolean => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);

const ABS = new Set(['abs', 'absx', 'absy']);

/**
 * The instructions at `at`, decoded with the M and X flags `mx` (P bits $20, $10) when known; without them an
 * immediate's width is unknown, so the rest shows as bytes from the first one.
 */
type Decoded = { ins: Instruction; i: number }[];
function decoded(bytes: readonly number[], mx: number | undefined): Decoded | { upTo: number; list: Decoded } {
    const list: Decoded = [];
    for (let i = 0; i < bytes.length;) {
        const ins = mx === undefined ? decodeAt(bytes, i, 0x30, 0) : decodeAt(bytes, i, mx & 0x30, 0x18);
        if (!ins || (mx === undefined && (ins.mode === 'immM' || ins.mode === 'immX'))) return { upTo: i, list };
        list.push({ ins, i });
        i += ins.len;
    }
    return list;
}

/**
 * Runs of `nop` as one `nop #n`, which Asar assembles to n nops. On lines (`sep` a newline), filler after a jump that
 * never falls through says so: it only keeps the rest of the game's replaced instruction from reading as code.
 */
function joinNops(parts: string[], sep: string): string {
    const out: string[] = [];
    for (let i = 0; i < parts.length;) {
        let n = 0;
        while (parts[i + n] === 'nop') n++;
        if (!n) { out.push(parts[i++]); continue; }
        const after = i > 0 && /^(bra|brl|jml|jmp|rtl|rts)\b/.test(parts[i - 1]) && sep === '\n';
        out.push((n > 1 ? `nop #${n}` : 'nop') + (after ? '    ; not reached: fills the rest of the replaced code' : ''));
        i += n;
    }
    return out.join(sep);
}

/**
 * The game's code in `bytes` at `at`, as words for a comment: calls and branch targets by name (`name+$off` inside a
 * routine), RAM words by name where known, and a 16-bit immediate by `valueAt` where it can only be one thing (`#BOY`).
 */
export function readable(bytes: readonly number[], at: number, mx: number | undefined, nameAt: (bus: number) => string | undefined,
    ramNameAt?: (addr: number) => string | undefined, valueAt?: (v: number) => string | undefined): string {
    const d = decoded(bytes, mx), list = Array.isArray(d) ? d : d.list;
    const parts = list.map(({ ins, i }) => {
        const text = formatInstruction(ins, at + i, (t, w) => { const n = nameAt(t); return n && (w === 'rel' || !n.includes('+')) ? n : bus(t); }) ?? `${ins.mnemonic.toLowerCase()} ...`;
        const ram = ABS.has(ins.mode) && ins.mnemonic !== 'JSR' && ins.mnemonic !== 'JMP' ? ramNameAt?.(ins.operand) : undefined;
        const value = (ins.mode === 'immM' || ins.mode === 'immX') && ins.len === 3 ? valueAt?.(ins.operand) : undefined;
        return ram ? text.replace('$' + hex(ins.operand, 4), ram) : value ? text.replace('#$' + hex(ins.operand, 4), '#' + value) : text;
    });
    if (!Array.isArray(d)) parts.push('bytes ' + bytes.slice(d.upTo).map((b) => hex(b, 2)).join(' '));
    return joinNops(parts, ' : ');
}

/**
 * `bytes` at `at` as instruction lines that Asar assembles back to exactly these bytes, or null. A branch needs
 * `rel` to name its target: Asar reads a bare number in a branch as the distance itself.
 */
export function asInstructions(bytes: readonly number[], at: number, mx: number | undefined, rel: (target: number) => string | null): string[] | null {
    const d = decoded(bytes, mx);
    if (!Array.isArray(d)) return null;
    const parts: string[] = [];
    for (const { ins, i } of d) {
        // Only what reads better as words than as bytes: nops, branches and a jmp to a named place.
        const jmp = ins.mnemonic === 'JMP' && ins.mode === 'abs';
        if (ins.mnemonic !== 'NOP' && ins.mode !== 'rel8' && !jmp) return null;
        if (jmp && !rel(((at + i) & 0xff0000) | ins.operand)) return null;
        const text = formatInstruction(ins, at + i, (t, w) => (w === 'rel' || (jmp && w === 16) ? rel(t) : null));
        if (!text) return null;
        parts.push(text);
    }
    return joinNops(parts, '\n').split('\n').map((l) => '    ' + l);
}

/** The comment lines right above `label:` in a source, without their `;`: what the code there is for. */
export function commentAbove(text: string, label: string): string[] {
    const lines = text.split('\n'), at = lines.findIndex((l) => l.startsWith(label + ':'));
    const out: string[] = [];
    for (let i = at - 1; i >= 0 && /^\s*;/.test(lines[i]); i--) out.unshift(lines[i].replace(/^\s*;\s?/, ''));
    return out;
}

/** Asar namespace of a source: its file name as a word. */
export const spaceOf = (file: string): string => file.replace(/\.[^.]*$/, '').replace(/\W+/g, '_');
