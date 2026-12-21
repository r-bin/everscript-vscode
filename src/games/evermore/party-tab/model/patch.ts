// Ownership: writing into the party ROM: bytes over bytes that must be the US ROM's, and the tab's
// .asm files assembled for the place they go to. Pure.

import { hiromFileOffset as fileOf } from '../../../../platform';
import { assembleTold } from '../../../../platform/snes/patch-journal';
import type { PieceSource } from '../../../../platform/snes/asar-patch';

export const word = (v: number): number[] => [v & 0xff, (v >> 8) & 0xff];
export const long = (bus: number): number[] => [...word(bus), bus >> 16];
export const jsl = (bus: number): number[] => [0x22, ...long(bus)];
export const jml = (bus: number): number[] => [0x5c, ...long(bus)];
export const nops = (n: number): number[] => new Array(n).fill(0xea);

/** Writes `now` at `bus`, where the US ROM has `was`. */
export function patch(rom: Uint8Array, bus: number, was: readonly number[], now: readonly number[]): void {
    if (was.some((b, i) => rom[fileOf(bus) + i] !== b)) throw new Error('This needs the unchanged US ROM: $' + bus.toString(16).toUpperCase() + ' holds something else.');
    rom.set(now, fileOf(bus));
}

/** Empty ROM for the tab's code and tables ($81:9BDC, knowledge BANK81_PAD_9BDC): from `start` up to `end`, filled with `filler`. */
export const EMPTY_ROM = { start: 0x819bdc, end: 0x81a758, filler: 0x57 } as const;

/** Room behind the 3 MB for what does not fit into the empty ROM: the first bank of a 4th. */
export const FOURTH_MB = { start: 0xf00000, end: 0xf10000, size: 0x400000 } as const;

/** `rom` with a 4th MB of empty ROM behind it (FOURTH_MB), or `rom` itself when it has one. */
export function withFourthMb(rom: Uint8Array): Uint8Array {
    if (rom.length >= FOURTH_MB.size) return rom;
    const grown = new Uint8Array(FOURTH_MB.size).fill(EMPTY_ROM.filler);
    grown.set(rom);
    return grown;
}

/** Writes into the empty ROM; returns the first address after it. */
export function fill(rom: Uint8Array, bus: number, bytes: readonly number[], what: string, end: number = EMPTY_ROM.end): number {
    if (bus + bytes.length > end) throw new Error(what + ' does not fit into the empty ROM.');
    patch(rom, bus, bytes.map(() => EMPTY_ROM.filler), bytes);
    return bus + bytes.length;
}

/** `asm` assembled for `at`; adds its labels to `symbols`. */
export function assemble(file: string, asm: string, at: number, symbols: Map<string, number>): number[] {
    return assembleSource(file, asm, at, symbols).code;
}

/** `assemble`, with the source as an Asar export tells it: the names it took from `symbols` and the labels it defines. */
export function assembleSource(file: string, asm: string, at: number, symbols: Map<string, number>, game?: (name: string) => number | undefined, library?: string): { code: number[]; source: PieceSource } {
    const told = assembleTold(file, asm, at, (name) => symbols.get(name) ?? game?.(name), library);
    for (const [label, bus] of told.labels) symbols.set(label, bus);
    return { code: told.bytes, source: { file, text: asm, symbols: told.symbols, labels: Object.fromEntries(told.labels) } };
}

/**
 * `asm` with only the switches a build has: a block `if !A` (or `if !A || !B`, either) ... `else` ... `endif`
 * keeps the lines of the branch whose names are `on`. Blocks nest. Lines that start with `;;` are notes on the
 * source file and go. For the assembler (`switches` false) the directives go too. For an Asar export
 * (`switches` true) a block whose names are on stays a switch, written with only those names, so a reader can
 * turn it off; a block with none of them on goes with its directives, its `else` lines stay as plain lines, and
 * the export says nothing about a switch the build does not have. A name in `fixed` is on but no switch: a block
 * that names it keeps its lines without the directives (the code the build cannot play without), and an
 * `assert !NAME, ...` of it goes.
 */
export function selectBlocks(asm: string, on: ReadonlySet<string>, switches = false, fixed: ReadonlySet<string> = new Set()): string {
    const out: string[] = [], keep: { live: boolean; shown: boolean; merged?: boolean; plain?: boolean; opener?: string }[] = [];
    // The last block the export closed, as long as only blank lines came after it: a block of the same condition right behind it joins it.
    let closed: { at: number; opener: string } | undefined;
    const lines = asm.split('\n');
    lines.forEach((line, n) => {
        const code = line.replace(/;.*/, '').trim(), open = /^if\s+(!\w+(?:\s*\|\|\s*!\w+)*)$/.exec(code);
        const live = keep.every((k) => k.live), outer = keep.slice(0, -1).every((k) => k.live);
        if (/^\s*;;/.test(line)) return;
        // An assert that only asks for a fixed name always holds, and the export has no define for it.
        const asks = /^assert\s+!(\w+)\s*,/.exec(code);
        if (asks && fixed.has(asks[1])) return;
        if (open) {
            const names = open[1].split('||').map((s) => s.trim().slice(1)).filter((name) => on.has(name) || fixed.has(name));
            const always = names.some((name) => fixed.has(name));
            const shown = switches && names.length > 0 && !always, text = line.replace(open[1], names.map((name) => `!${name}`).join(' || '));
            const merged = live && shown && closed !== undefined && closed.opener === text && out.slice(closed.at + 1).every((l) => l.trim() === '' || l.trim().startsWith(';'));
            keep.push({ live: names.length > 0, shown, merged, plain: true, opener: text });
            if (merged) { const between = out.splice(closed!.at).slice(1).filter((l) => l.trim() !== ''); out.push('', ...between); }
            else if (live && shown) out.push(text);
        } else if (code === 'else') {
            const k = keep.pop();
            if (!k) throw new Error(`line ${n + 1}: else without if`);
            keep.push({ live: k.shown || !k.live, shown: k.shown, merged: k.merged, opener: k.opener });
            if (outer && k.shown) out.push(line);
        } else if (code === 'endif') {
            const k = keep.pop();
            if (!k) throw new Error(`line ${n + 1}: endif without if`);
            if (outer && k.shown) out.push(line);
            if (outer && k.shown) closed = k.plain ? { at: out.length - 1, opener: k.opener! } : undefined;
        } else if (live) out.push(line);
    });
    if (keep.length) throw new Error('an if without endif');
    // A dropped block leaves the blank lines around it: one is enough.
    // A block left with nothing in it (its only line an assert that went) goes too; then one blank line is enough.
    return out.join('\n').replace(/^if [^\n]*\n(?:[ \t]*\n)*endif$/gm, '').replace(/\n(?:[ \t]*\n){2,}/g, '\n\n');
}
