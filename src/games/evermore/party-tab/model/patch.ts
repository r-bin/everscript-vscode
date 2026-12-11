// Ownership: writing into the party ROM: bytes over bytes that must be the US ROM's, and the tab's
// .asm files assembled for the place they go to. Pure.

import { encode, measure } from '../../../../platform/snes/asm65816';
import { hiromFileOffset as fileOf } from '../../../../platform';
import type { AsmError } from '../../../../platform/snes/asm65816';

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

/** Writes into the empty ROM; returns the first address after it. */
export function fill(rom: Uint8Array, bus: number, bytes: readonly number[], what: string, end: number = EMPTY_ROM.end): number {
    if (bus + bytes.length > end) throw new Error(what + ' does not fit into the empty ROM.');
    patch(rom, bus, bytes.map(() => EMPTY_ROM.filler), bytes);
    return bus + bytes.length;
}

/** `asm` assembled for `at`; adds its labels to `symbols`. */
export function assemble(file: string, asm: string, at: number, symbols: Map<string, number>): number[] {
    const errors: AsmError[] = [], measured = measure(file, asm, errors);
    for (const [label, offset] of measured.labels) symbols.set(label, at + offset);
    const code = encode(measured, at, (name) => symbols.get(name), errors);
    if (errors.length) throw new Error(errors.map((e) => `${e.file}:${e.line}: ${e.message}`).join('\n'));
    return [...code];
}
