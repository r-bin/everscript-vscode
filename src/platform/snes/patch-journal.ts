// Ownership: the pieces a build tells while it runs, for its Asar export (asar-patch.ts). A host opens the
// journal around one build (`journaled`); the builders call `notePiece` where they write, inside
// `inFeature` for what the player asked for (a checkbox, a choice), and outside a journal both do nothing but
// run. Builds are synchronous, so one open journal at a time is enough. No game.

import type { PatchFeature, PatchPiece } from './asar-patch';
import { encode, measure } from './asm65816';
import type { AsmError } from './asm65816';

interface Journal { pieces: PatchPiece[]; features: PatchFeature[]; feature: string | null; order: string[] }
let open: Journal | null = null;

/** Runs `build` and returns its result with the pieces it noted and the features it declared, in order. */
export function journaled<T>(build: () => T): { value: T; pieces: PatchPiece[]; features: PatchFeature[] } {
    const outer = open, journal: Journal = { pieces: [], features: [], feature: null, order: [] };
    open = journal;
    try { return { value: build(), pieces: journal.pieces, features: journal.features }; } finally { open = outer; }
}

/**
 * Runs `build` as one feature: every piece it notes belongs to `feature` (the export puts them under one switch).
 * Declared again, a feature keeps its first description. Inside another feature the inner one wins.
 */
export function inFeature<T>(feature: PatchFeature, build: () => T): T {
    if (!open) return build();
    if (!open.features.some((f) => f.id === feature.id)) {
        // In the order a builder gave (`featureOrder`), else as built.
        const rank = (id: string) => { const k = open!.order.indexOf(id); return k < 0 ? Infinity : k; };
        const after = open.features.findIndex((f) => rank(f.id) > rank(feature.id));
        open.features.splice(after < 0 ? open.features.length : after, 0, feature);
    }
    const outer = open.feature;
    open.feature = feature.id;
    try { return build(); } finally { if (open) open.feature = outer; }
}

/**
 * The order the export tells features in, when it should differ from the order they are built in (a
 * reader's order: the main feature first, things that belong together side by side). Ids not listed go last.
 */
export function featureOrder(ids: readonly string[]): void {
    if (open) open.order = [...ids];
}

/** Notes one piece of the build, under the feature being built; nothing outside a journal. */
export function notePiece(piece: PatchPiece): void {
    if (open) open.pieces.push({ ...piece, feature: piece.feature ?? open.feature ?? undefined, bytes: [...piece.bytes] });
}

/** `NAME = $value` lines of an Asar include (a game's shared constants), for a builder to assemble against. */
export function asarConstants(text: string): Map<string, number> {
    const out = new Map<string, number>();
    for (const m of text.matchAll(/^([A-Za-z_]\w*)\s*=\s*\$([0-9A-Fa-f]+)\b/gm)) out.set(m[1], parseInt(m[2], 16));
    return out;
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
