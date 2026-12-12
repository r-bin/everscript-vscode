// Ownership: an Asar patch that turns one HiROM image into another, written to be read. A builder hands in
// what it did as pieces (a hook into the game's own code, new code with its source, a table); every byte no
// piece explains still goes in, as `db` under the name of the place it changes, so the patch always rebuilds
// the ROM exactly. How a good export reads: .agents/skills/asar-export/SKILL.md. Hardware facts only, no game.

import { decodeAt, formatInstruction } from '../cdl/disasm';
import { hiromFileOffset } from './hirom';

/** What a builder did, as it wants it told. `at` is a bus address; `bytes` what lands there in the built ROM. */
export interface PatchPiece {
    /** hook: a few bytes of the game's code changed to reach new code; code: new code, from its source; data: a table or other bytes. */
    kind: 'hook' | 'code' | 'data';
    at: number;
    bytes: readonly number[];
    /** One line: what it is. */
    title: string;
    /** Why, in a few lines of plain words. */
    why?: string;
    /** The source a code piece was assembled from, with every name it took from outside (game routines, WRAM, layout constants). */
    source?: PieceSource;
    /** A data piece: the name its first byte gets, and 2 to write it as words (`dw`). */
    label?: string;
    width?: 1 | 2;
}
export interface PieceSource {
    file: string;
    text: string;
    /** Names the source uses but does not define, and their values. */
    symbols: Record<string, number>;
    /** Labels the source defines, at their bus addresses (hooks name their targets by them). */
    labels: Record<string, number>;
    /** The bytes the source alone assembles to, when the builder changed some afterwards (a setting in a table). */
    assembled?: readonly number[];
}
export interface AsarPatchInput {
    /** The first line of the file. */
    title: string;
    /** Lines under it: what the patch makes, for whom. */
    about?: readonly string[];
    /** The ROM the patch applies to, and how to call it in the header ("Secret of Evermore (US)"). */
    base: Uint8Array;
    baseName: string;
    rom: Uint8Array;
    pieces?: readonly PatchPiece[];
    /** A name for a bus address in the game ("per_frame_field_tick+$125"), if one is known. */
    nameAt?: (bus: number) => string | undefined;
}

const hex = (v: number, n: number): string => v.toString(16).toUpperCase().padStart(n, '0');
const bus = (v: number): string => '$' + hex(v, 6);
const busOfFile = (f: number): number => 0xc00000 | f;
const RULE = '; ' + '-'.repeat(100);

/** `bytes` as `db` rows of 16. */
function dbRows(bytes: readonly number[], indent = '    '): string[] {
    const out: string[] = [];
    for (let i = 0; i < bytes.length; i += 16) out.push(indent + 'db ' + bytes.slice(i, i + 16).map((b) => '$' + hex(b, 2)).join(','));
    return out;
}

/** `bytes` as `dw` rows of 8 words. */
function dwRows(bytes: readonly number[], indent = '    '): string[] {
    const words = Array.from({ length: bytes.length >> 1 }, (_, i) => bytes[2 * i] | bytes[2 * i + 1] << 8), out: string[] = [];
    for (let i = 0; i < words.length; i += 8) out.push(indent + 'dw ' + words.slice(i, i + 8).map((w) => '$' + hex(w, 4)).join(','));
    return out;
}

/**
 * The instructions in `bytes` at `at`, as words for a comment: a call or jump to a named place by its name. Immediates
 * whose width depends on the M/X flags are unknown here, so the rest is shown as bytes from the first of them.
 */
function readable(bytes: readonly number[], at: number, nameAt: (bus: number) => string | undefined): string {
    const parts: string[] = [];
    for (let i = 0; i < bytes.length;) {
        const ins = decodeAt(bytes, i, 0x30, 0);
        if (!ins || ins.mode === 'immM' || ins.mode === 'immX') { parts.push('bytes ' + bytes.slice(i).map((b) => hex(b, 2)).join(' ')); break; }
        parts.push(formatInstruction(ins, at + i, (t) => { const n = nameAt(t); return n && !n.includes('+') ? n : bus(t); }) ?? `${ins.mnemonic.toLowerCase()} ...`);
        i += ins.len;
    }
    // Runs of nop read as one.
    return parts.join(' : ').replace(/(?:nop(?: : |$))+/g, (m) => { const n = m.split('nop').length - 1; return n > 1 ? `nop x${n}${m.endsWith(' : ') ? ' : ' : ''}` : m; });
}

/** The comment lines right above `label:` in a source, without their `;`: what the code there is for. */
function commentAbove(text: string, label: string): string[] {
    const lines = text.split('\n'), at = lines.findIndex((l) => l.startsWith(label + ':'));
    const out: string[] = [];
    for (let i = at - 1; i >= 0 && /^\s*;/.test(lines[i]); i--) out.unshift(lines[i].replace(/^\s*;\s?/, ''));
    return out;
}

/** Asar namespace of a source: its file name as a word. */
const spaceOf = (file: string): string => file.replace(/\.[^.]*$/, '').replace(/\W+/g, '_');

/** The patch text. Throws only on input that cannot be one (a piece outside the ROM). */
export function asarPatch(x: AsarPatchInput): string {
    const { base, rom } = x, pieces = (x.pieces ?? []).filter((p) => p.bytes.length && p.bytes.every((b, i) => rom[hiromFileOffset(p.at) + i] === b));
    const nameAt = (a: number) => x.nameAt?.(a) ?? (hiromFileOffset(a) >= 0xffb0 && hiromFileOffset(a) < 0x10000 ? 'the cartridge header' : undefined);
    // Where each label of a source lands, for hooks: `space_label`.
    const target = new Map<number, { name: string; about: string[] }>();
    for (const p of pieces) if (p.source) for (const [l, a] of Object.entries(p.source.labels)) if (!target.has(a)) target.set(a, { name: `${spaceOf(p.source.file)}_${l}`, about: commentAbove(p.source.text, l) });
    // Names of the tables, for the code that reads them.
    const tableAt = new Map<number, string>();
    for (const p of pieces) if (p.kind === 'data' && p.label) tableAt.set(p.at, p.label);
    const said = (b: readonly number[], a: number) => readable(b, a, nameAt);

    const out: string[] = [];
    out.push(`; ${x.title}`, ';');
    for (const l of x.about ?? []) out.push(`; ${l}`);
    if (x.about?.length) out.push(';');
    out.push(`; Applies to an unchanged ${x.baseName} ROM, with Asar 1.9:`, ';     asar --fix-checksum=off this.asm rom.sfc', ';',
        '; The builder already wrote the header checksum (last section); --fix-checksum=off keeps it.',
        `; Hooks change the game's own code; everything they reach is new code or data in space the game leaves empty.`, '');
    out.push('hirom', '');

    // A larger ROM: the new part, filled as the builder filled it.
    let filler: number | null = null;
    if (rom.length > base.length) {
        const tail = rom.subarray(base.length);
        const counts = new Map<number, number>();
        for (const b of tail) counts.set(b, (counts.get(b) ?? 0) + 1);
        filler = [...counts].sort((a, b) => b[1] - a[1])[0][0];
        out.push(RULE, `; The ROM grows from ${base.length >> 20 || base.length / 0x100000} MB to ${rom.length / 0x100000} MB; the new part starts empty ($${hex(filler, 2)}).`, RULE,
            `fillbyte $${hex(filler, 2)}`);
        // Asar fills one bank at a time.
        const first = busOfFile(base.length), last = busOfFile(rom.length - 1);
        if (!(base.length & 0xffff) && !(rom.length & 0xffff)) {
            for (let b = first >> 16; b <= last >> 16; b++) out.push(`org $${hex(b, 2)}0000 : fill $10000`);
            out.push('');
        } else out.push(`org ${bus(first)}`, `    fill $${hex(rom.length - base.length, 6)}`, '');
    }
    const was = (f: number): number => (f < base.length ? base[f] : filler ?? 0);

    const covered = new Uint8Array(rom.length);
    const section = (title: string) => out.push(RULE, `; ${title}`, RULE, '');
    const head = (p: PatchPiece) => { out.push(`; ${p.title}`); for (const l of (p.why ?? '').split('\n').filter(Boolean)) out.push(`; ${l}`); };
    const mark = (p: PatchPiece) => covered.fill(1, hiromFileOffset(p.at), hiromFileOffset(p.at) + p.bytes.length);

    const hooks = pieces.filter((p) => p.kind === 'hook'), code = pieces.filter((p) => p.kind === 'code'), data = pieces.filter((p) => p.kind === 'data');
    if (hooks.length) {
        section(`Hooks: where the game's own code changes (${hooks.length})`);
        for (const p of hooks) {
            const f = hiromFileOffset(p.at), old = Array.from({ length: p.bytes.length }, (_, i) => was(f + i));
            const jump = (p.bytes[0] === 0x22 || p.bytes[0] === 0x5c) && p.bytes.length >= 4 ? p.bytes[1] | p.bytes[2] << 8 | p.bytes[3] << 16 : null;
            const to = jump === null ? undefined : target.get(jump);
            // Without a reason of its own, a hook says what its target's source says about it.
            head(p.why || !to?.about.length ? p : { ...p, why: to.about.join('\n') });
            const where = nameAt(p.at);
            out.push(`;   ${where ? `in ${where}, ` : ''}was: ${said(old, p.at)}`, `org ${bus(p.at)}`);
            // A jump into new code by its label; the rest of what it covers as it is.
            let rest = p.bytes;
            if (jump !== null) {
                out.push(`    ${p.bytes[0] === 0x22 ? 'jsl' : 'jml'} ${to?.name ?? bus(jump)}`);
                rest = p.bytes.slice(4);
            }
            if (rest.length && rest.every((b) => b === 0xea)) out.push('    ' + Array(rest.length).fill('nop').join(' : '));
            else if (rest.length) out.push(...dbRows(rest).map((r, i) => i ? r : `${r}    ; ${said(rest, p.at + p.bytes.length - rest.length)}`));
            out.push('');
            mark(p);
        }
    }
    if (code.length) {
        section(`New code (${code.length})`);
        for (const p of code) {
            head(p);
            const s = p.source;
            if (!s) {
                out.push(`org ${bus(p.at)}`, ...dbRows(p.bytes), '');
                mark(p);
                continue;
            }
            // A table the patch defines by name is found by that name (Asar looks outside the namespace).
            const ns = spaceOf(s.file), names = Object.entries(s.symbols).filter(([n, v]) => tableAt.get(v) !== n).sort((a, b) => a[1] - b[1]);
            out.push(`;   from ${s.file}`, `namespace ${ns}`);
            if (names.length) {
                out.push('; What the code takes from outside: the game\'s routines and RAM, and the builder\'s layout.');
                for (const [n, v] of names) {
                    // New code elsewhere in this patch: named by its label (Asar sets no label to another).
                    const other = target.get(v);
                    const note = other && !other.name.startsWith(ns + '_') ? `${other.name}, in this patch` : v >= 0x800000 ? nameAt(v) : undefined;
                    out.push(`${n} = $${hex(v, v > 0xffff ? 6 : v > 0xff ? 4 : 2)}${note ? `    ; ${note}` : ''}`);
                }
            }
            out.push(`org ${bus(p.at)}`, '', s.text.replace(/\s+$/, ''), '');
            // What the builder set after assembling: by the label it sits under.
            const asm = s.assembled ?? p.bytes, labels = Object.entries(s.labels).sort((a, b) => a[1] - b[1]);
            for (let i = 0; i < p.bytes.length; i++) {
                if (asm[i] === p.bytes[i]) continue;
                let j = i;
                while (j < p.bytes.length && asm[j] !== p.bytes[j]) j++;
                const a = p.at + i, under = labels.filter(([, v]) => v <= a).pop();
                out.push(`org ${under ? under[0] + (a > under[1] ? `+${a - under[1]}` : '') : bus(a)}    ; set by the builder`, ...dbRows(p.bytes.slice(i, j)));
                i = j;
            }
            out.push('namespace off', '');
            mark(p);
        }
    }
    if (data.length) {
        section(`Tables and data (${data.length})`);
        for (const p of data) {
            head(p);
            const rows = p.width === 2 && !(p.bytes.length & 1) ? dwRows(p.bytes) : dbRows(p.bytes);
            out.push(`org ${bus(p.at)}`, ...(p.label ? [`${p.label}:`] : []), ...rows, '');
            mark(p);
        }
    }

    // Whatever no piece told: every changed run, under the name of its place.
    const runs: [number, number][] = [];
    for (let f = 0; f < rom.length; f++) {
        if (covered[f] || rom[f] === was(f)) continue;
        let e = f + 1;
        while (e < rom.length && !covered[e] && (rom[e] !== was(e) || (e + 1 < rom.length && rom[e + 1] !== was(e + 1) && !covered[e + 1]))) e++;
        runs.push([f, e]);
        f = e;
    }
    if (runs.length) {
        section(`Other changed bytes (${runs.length} places the builder did not describe)`);
        for (const [f, e] of runs) {
            const a = busOfFile(f), name = nameAt(a);
            out.push(`; ${name ?? 'unnamed'}: ${e - f} byte${e - f > 1 ? 's' : ''}`, `org ${bus(a)}`, ...dbRows(Array.from(rom.subarray(f, e))), '');
        }
    }
    return out.join('\n');
}
