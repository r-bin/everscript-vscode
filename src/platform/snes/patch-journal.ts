// Ownership: the pieces a build tells while it runs, for its Asar export (asar-patch.ts). A host opens the
// journal around one build (`journaled`); the builders call `notePiece` where they write, inside
// `inFeature` for what the player asked for (a checkbox, a choice), and outside a journal both do nothing but
// run. Builds are synchronous, so one open journal at a time is enough. No game.

import type { PatchFeature, PatchPiece } from './asar-patch';
import { encode, evaluate, expandMacros, measure } from './asm65816';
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
        open.features.splice(after < 0 ? open.features.length : after, 0, { ...feature });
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

/** Declares the parts of the feature being built a reader may turn off (`PatchFeature.switches`), in reading order, and
 *  what it always does (`PatchFeature.always`), what it leaves open, and what the switches need of each other (`PatchFeature.needs`). False outside a feature: nothing to switch, so a piece takes no `condition`. */
export function noteSwitches(switches: readonly { id: string; about: string }[], always: readonly string[] = [], limits: readonly string[] = [], needs: readonly string[] = []): boolean {
    const f = open?.features.find((x) => x.id === open!.feature);
    if (!f) return false;
    f.switches = [...(f.switches ?? []), ...switches.filter((sw) => !f.switches?.some((o) => o.id === sw.id))];
    f.always = [...(f.always ?? []), ...always.filter((a) => !f.always?.includes(a))];
    f.limits = [...(f.limits ?? []), ...limits.filter((a) => !f.limits?.includes(a))];
    f.needs = [...(f.needs ?? []), ...needs.filter((a) => !f.needs?.includes(a))];
    return true;
}

/** Notes one piece of the build, under the feature being built; nothing outside a journal. */
export function notePiece(piece: PatchPiece): void {
    if (open) open.pieces.push({ ...piece, feature: piece.feature ?? open.feature ?? undefined, bytes: [...piece.bytes] });
}

/**
 * The values an Asar include defines, for a builder to assemble against: `NAME = expression` (with names defined
 * before it, or in `known`), and the fields of each `struct Name base` as `Name.field` (`skip n` sizes them).
 * A macro's body counts where the include calls it (`%record(Boy, BOY)`), with `<arg>` put in. Defines (`!X`) are not values.
 */
export function asarConstants(text: string, known: ReadonlyMap<string, number> = new Map()): Map<string, number> {
    const out = new Map<string, number>(), value = (n: string) => out.get(n) ?? known.get(n);
    const macros = new Map<string, { args: string[]; body: string[] }>();
    const lines = text.split(/\r?\n/).map((l) => l.replace(/;.*$/, '').trim());
    let struct: { name: string; at: number } | null = null, macro: { name: string; args: string[]; body: string[] } | null = null;
    const run = (list: readonly string[]): void => {
        for (const line of list) {
            let m: RegExpExecArray | null;
            if (macro) { if (/^endmacro\b/i.test(line)) { macros.set(macro.name, macro); macro = null; } else macro.body.push(line); continue; }
            if ((m = /^macro\s+(\w+)\s*\(([^)]*)\)/i.exec(line))) { macro = { name: m[1], args: m[2].split(',').map((a) => a.trim()).filter(Boolean), body: [] }; continue; }
            if ((m = /^%(\w+)\s*\(([^)]*)\)/.exec(line)) && macros.has(m[1])) {
                const def = macros.get(m[1])!, args = m[2].split(',').map((a) => a.trim());
                run(def.body.map((b) => def.args.reduce((t, a, k) => t.split(`<${a}>`).join(args[k] ?? ''), b)));
                continue;
            }
            if ((m = /^struct\s+(\w+)\s+(.+)$/i.exec(line))) {
                const at = evaluate(m[2], value);
                struct = typeof at === 'number' ? { name: m[1], at } : null;
                continue;
            }
            if (/^endstruct\b/i.test(line)) { struct = null; continue; }
            if (struct) {
                if ((m = /^\.(\w+):\s*(?:skip\s+(.+))?$/.exec(line))) out.set(`${struct.name}.${m[1]}`, struct.at);
                const skip = /(?:^|:\s*)skip\s+(.+)$/.exec(line), n = skip ? evaluate(skip[1], value) : 0;
                if (typeof n === 'number') struct.at += n;
                continue;
            }
            if ((m = /^([A-Za-z_]\w*)\s*=\s*(.+)$/.exec(line))) {
                const v = evaluate(m[2], value);
                if (typeof v === 'number') out.set(m[1], v);
            }
        }
    };
    run(lines);
    return out;
}

/**
 * `text` assembled at `at`, as every builder assembles: its bytes and labels, and the names it took from
 * `resolve` (for the export: what the source needs from outside). Throws on the first errors.
 */
export function assembleTold(file: string, text: string, at: number, resolve: (name: string) => number | undefined, library = ''):
    { bytes: number[]; labels: Map<string, number>; symbols: Record<string, number> } {
    const errors: AsmError[] = [], measured = measure(file, expandMacros(text, library, errors, file), errors), labels = new Map<string, number>(), symbols: Record<string, number> = {};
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
