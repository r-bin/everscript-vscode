// Ownership: what the Patcher panel shows, from the clean ROM and the patch list — pure (no `vscode`), so the
// tests run it. The ROM is drawn as rows of one bank each (64 KiB HiROM/ExHiROM, 32 KiB LoROM), 128 cells a
// row; a cell takes the worst state of its bytes. The comparison itself is platform/patches (the
// patch-collisions skill tells how to read it). Game-neutral.

import { readHeader, layoutName } from '../../platform/roms/header';
import type { MapKind } from '../../platform/roms/header';
import { autocorrect, bankSizeOf, busOf, findCollisions, fixMergedChecksum, mergePatches, ownership } from '../../platform/patches';
import type { AppliedPatch, Collision, Move, PatchFormat } from '../../platform/patches';
import { CELL, CELLS_PER_ROW } from './cells';

/** One file in the list: its own bytes stay, so a ROM switch re-applies it. */
export interface PatchEntry {
    id: string;
    name: string;
    /** Where it came from (null: dropped from outside VS Code, bytes only). */
    path: string | null;
    format: PatchFormat;
    /** CRC-32 of the file: the same bytes twice are refused. */
    crc: number;
    fileSize: number;
    enabled: boolean;
    /** The clean ROM with this patch alone applied; null when it could not be applied (`error`). */
    applied: AppliedPatch | null;
    error?: string;
}

export interface PatcherOptions { autocorrect: boolean; fixChecksum: boolean }

const MB = 0x100000;
/** At most this many collision rows are sent; the counts stay complete. */
const MAX_LISTED = 400;

export interface PatchRow {
    id: string; name: string; path: string | null; format: PatchFormat; fileSize: number; enabled: boolean;
    error?: string;
    /** Bytes it writes (after a move) and how many of them clash with another patch. */
    bytes: number; clashes: number;
    /** Its cells, as [first, last] runs, for the map's hover highlight. */
    runs: Array<[number, number]>;
    moves: Array<{ from: number; to: number; span: number; rewrites: number; warnings: string[] }>;
}

export interface CollisionRow {
    kind: Collision['kind']; at: number; length: number; bus: number | null;
    first: number; last: number;
    clean: string; patches: Array<{ name: string; bytes: string }>;
}

export interface PatcherView {
    rom: { name: string; size: number; layout: string; map: MapKind | null } | null;
    layout: { bankBytes: number; cellBytes: number; rows: number; cleanRows: number; shownBytes: number; mbRows: number };
    cells: number[];
    patches: PatchRow[];
    collisions: CollisionRow[];
    counts: { conflict: number; revert: number; same: number; listed: number; total: number };
    stuck: string[];
    checksum: 'untouched' | 'stale' | 'fixed' | 'none';
    options: PatcherOptions;
    /** Why export is off, or null when the merged ROM can be built. */
    blocked: string | null;
}

const hexBytes = (b: number[]) => (b.length > 16 ? b.slice(0, 16) : b).map((v) => v.toString(16).toUpperCase().padStart(2, '0')).join(' ') + (b.length > 16 ? ' …' : '');

/** The enabled patches as they go into the ROM: moved apart when Autocorrect is on. */
export function effectivePatches(clean: Uint8Array, entries: PatchEntry[], opts: PatcherOptions) {
    const on = entries.filter((e) => e.enabled && e.applied).map((e) => e.applied!);
    if (!opts.autocorrect || on.length < 2) return { patches: on, moves: [] as Move[], stuck: [] as string[] };
    const c = autocorrect(clean, on, readHeader(clean)?.kind ?? null, []);
    return { patches: c.patches, moves: c.moves, stuck: c.stuck };
}

/** Everything the page draws. */
export function patcherView(clean: Uint8Array | null, romName: string, entries: PatchEntry[], opts: PatcherOptions): PatcherView {
    const map = clean ? readHeader(clean)?.kind ?? null : null;
    const bankBytes = bankSizeOf(map), cellBytes = bankBytes / CELLS_PER_ROW;
    const rowsOf = (n: number) => Math.ceil(n / bankBytes);
    const noRom: PatcherView['layout'] = { bankBytes, cellBytes, rows: 0, cleanRows: 0, shownBytes: 0, mbRows: MB / bankBytes };
    const rows = (e: PatchEntry): PatchRow => ({
        id: e.id, name: e.name, path: e.path, format: e.format, fileSize: e.fileSize, enabled: e.enabled, error: e.error,
        bytes: 0, clashes: 0, runs: [], moves: [],
    });
    if (!clean) {
        return { rom: null, layout: noRom, cells: [], patches: entries.map((e) => rows(e)), collisions: [], stuck: [],
            counts: { conflict: 0, revert: 0, same: 0, listed: 0, total: 0 }, checksum: 'none', options: opts, blocked: 'No ROM selected' };
    }
    const { patches, moves, stuck } = effectivePatches(clean, entries, opts);
    const report = findCollisions(clean, patches);
    const size = Math.max(clean.length, ...patches.map((p) => p.image.length));
    const owns = patches.map((p) => ownership(clean, p, size));
    // Past the clean end, the map grows by whole MB once a patch writes there.
    let lastOwned = clean.length - 1;
    for (const own of owns) for (let i = size - 1; i >= clean.length; i--) if (own[i]) { lastOwned = Math.max(lastOwned, i); break; }
    const shownBytes = lastOwned >= clean.length ? Math.ceil((lastOwned + 1) / MB) * MB : rowsOf(clean.length) * bankBytes;
    const nCells = shownBytes / cellBytes;
    const cells = new Array<number>(nCells).fill(CELL.clean);
    for (let c = Math.floor(clean.length / cellBytes); c < nCells; c++) cells[c] = CELL.ext;
    const mark = (c: number, state: number) => { if ((cells[c] & 7) < state) cells[c] = (cells[c] & CELL.ext) | state; };

    // Names are unique in the list (the panel makes them so): collisions and moves name their patch.
    const byName = new Map(entries.map((e) => [e.name, e]));
    const out: PatchRow[] = entries.map((e) => rows(e));
    const rowOf = (name: string) => out[entries.indexOf(byName.get(name)!)];
    patches.forEach((p, k) => {
        const row = rowOf(p.name), own = owns[k];
        let open = -1, last = -2;
        for (let i = 0; i < Math.min(own.length, shownBytes); i++) {
            if (!own[i]) continue;
            row.bytes++;
            const c = (i / cellBytes) | 0;
            mark(c, CELL.written);
            if (c !== last) {
                if (c !== last + 1) { if (open >= 0) row.runs.push([open, last]); open = c; }
                last = c;
            }
        }
        if (open >= 0) row.runs.push([open, last]);
    });
    for (const m of moves) rowOf(m.patch).moves.push({ from: m.from, to: m.to, span: m.span, rewrites: m.rewrites.length, warnings: m.warnings });

    const header = readHeader(clean);
    const bad = (c: Collision) => c.kind === 'conflict' || c.kind === 'revert';
    const listed: CollisionRow[] = [];
    for (const c of report.collisions) {
        const first = (c.at / cellBytes) | 0, last = ((c.at + c.length - 1) / cellBytes) | 0;
        if (bad(c)) {
            for (let k = first; k <= last && k < nCells; k++) mark(k, CELL.conflict);
            for (const p of c.patches) rowOf(p.name).clashes += c.length;
        }
        if (c.kind === 'checksum' || (listed.length >= MAX_LISTED)) continue;
        listed.push({ kind: c.kind, at: c.at, length: c.length, bus: busOf(c.at, map), first, last, clean: hexBytes(c.clean),
            patches: c.patches.map((p) => ({ name: p.name, bytes: hexBytes(p.bytes) })) });
    }
    // The header checksum: every merge needs it recomputed; Fix checksum does.
    let checksum: PatcherView['checksum'] = header ? 'untouched' : 'none';
    if (header && patches.length) {
        checksum = opts.fixChecksum ? 'fixed' : 'stale';
        const c = ((header.offset + 0x1c) / cellBytes) | 0;
        if ((cells[c] & 7) !== CELL.conflict) cells[c] = (cells[c] & CELL.ext) | (opts.fixChecksum ? CELL.checksum : CELL.stale);
    }
    const count = (k: string) => report.collisions.filter((c) => c.kind === k).length;
    const left = count('conflict') + count('revert');
    const blocked = !patches.length ? 'Turn on at least one patch'
        : left ? `${left} collision${left === 1 ? '' : 's'} left: turn a patch off${opts.autocorrect ? '' : ', or try Autocorrect'}`
        : stuck.length ? 'Autocorrect could not move every piece' : null;
    return {
        rom: { name: romName, size: clean.length, layout: map ? layoutName(map) : 'unknown map', map },
        layout: { bankBytes, cellBytes, rows: shownBytes / bankBytes, cleanRows: rowsOf(clean.length), shownBytes, mbRows: MB / bankBytes },
        cells, patches: out, collisions: listed, stuck, checksum, options: opts, blocked,
        counts: { conflict: count('conflict'), revert: count('revert'), same: count('same'), listed: listed.length,
            total: report.collisions.filter((c) => c.kind !== 'checksum').length },
    };
}

/** The ROM the Export button builds: the enabled patches merged in list order, the checksum fixed when asked. */
export function buildMerged(clean: Uint8Array, entries: PatchEntry[], opts: PatcherOptions): Uint8Array {
    const merged = mergePatches(clean, effectivePatches(clean, entries, opts).patches);
    return (opts.fixChecksum ? fixMergedChecksum(merged, clean.length) : null) ?? merged;
}
