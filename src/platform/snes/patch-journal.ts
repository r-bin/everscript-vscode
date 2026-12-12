// Ownership: the pieces a build tells while it runs, for its Asar export (asar-patch.ts). A host opens the
// journal around one build (`journaled`); the builders call `notePiece` where they write, and outside a
// journal that does nothing. Builds are synchronous, so one open journal at a time is enough. No game.

import type { PatchPiece } from './asar-patch';
import { encode, measure } from './asm65816';
import type { AsmError } from './asm65816';

let open: PatchPiece[] | null = null;

/** Runs `build` and returns its result with the pieces it noted, in order. */
export function journaled<T>(build: () => T): { value: T; pieces: PatchPiece[] } {
    const outer = open, pieces: PatchPiece[] = [];
    open = pieces;
    try { return { value: build(), pieces }; } finally { open = outer; }
}

/** Notes one piece of the build; nothing outside a journal. */
export function notePiece(piece: PatchPiece): void {
    open?.push({ ...piece, bytes: [...piece.bytes] });
}

/**
 * `text` assembled at `at`, as every builder assembles: its bytes and labels, and the names it took from
 * `resolve` (for the export: what the source needs from outside). Throws on the first errors.
 */
export function assembleTold(file: string, text: string, at: number, resolve: (name: string) => number | undefined):
    { bytes: number[]; labels: Map<string, number>; symbols: Record<string, number> } {
    const errors: AsmError[] = [], measured = measure(file, text, errors), labels = new Map<string, number>(), symbols: Record<string, number> = {};
    for (const [label, offset] of measured.labels) labels.set(label, at + offset);
    const bytes = encode(measured, at, (name) => {
        if (labels.has(name)) return labels.get(name);
        const v = resolve(name);
        if (v !== undefined) symbols[name] = v;
        return v;
    }, errors);
    if (errors.length) throw new Error(errors.slice(0, 5).map((e) => `${e.file}:${e.line}: ${e.message}`).join('\n'));
    return { bytes: [...bytes], labels, symbols };
}
