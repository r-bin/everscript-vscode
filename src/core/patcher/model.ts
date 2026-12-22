// Ownership: what the Patcher panel shows, from the clean ROM and the patch list — pure (no `vscode`), so the
// tests run it. The ROM is drawn as rows of one bank each (64 KiB HiROM/ExHiROM, 32 KiB LoROM), 128 cells a
// row; a cell takes the worst state of its bytes and the colors of the (first two) patches writing it. The
// comparison itself is platform/patches (the patch-collisions skill tells how to read it); what a byte is
// (a string, a map) comes from the game's annotator (annotate.ts). Game-neutral.

import { readHeader, layoutName } from '../../platform/roms/header';
import type { MapKind } from '../../platform/roms/header';
import { autocorrect, bankSizeOf, busOf, findCollisions, fixMergedChecksum, mergePatches, ownership, padGrown } from '../../platform/patches';
import type { AppliedPatch, Collision, Move, PatchFormat } from '../../platform/patches';
import { EXTENSION, UNMAPPED } from './annotate';
import type { CompressionKind, ContentKind, RegionIndex } from './annotate';
import { CELL, CELLS_PER_ROW } from './cells';
import { analyzeGameHunk, classifyExtensionBlock, segmentExtensionBlocks, summarizePatchIntent } from './classify';
import { findExtensionPointers, findHooks } from './hooks';
import type { Hook, PointerOp } from './hooks';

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
    /** Its color on the map (an index into the page's palette), kept while it is listed. */
    color: number;
    /** The clean ROM with this patch alone applied; null when it could not be applied (`error`). */
    applied: AppliedPatch | null;
    error?: string;
}

export interface PatcherOptions { autocorrect: boolean; fixChecksum: boolean }

const MB = 0x100000;
/** At most this many collision rows are sent; the counts stay complete. */
const MAX_LISTED = 400;
/** Items named per kind in a patch's summary. */
const MAX_ITEMS = 6;
/** Rewrite entries kept per move for the Patch Detail Inspector. */
const MAX_REWRITES = 64;

export interface Touch { kind: string; bytes: number; items: string[]; more: number }

export interface MoveRewriteRow { at: number; bus: number | null; kind: 'long' | 'bank'; was: number; now: number }

export interface ExtensionBlockRow {
    start: number; end: number; size: number; bus: number | null;
    fromCell: number; toCell: number;
    kind: ContentKind; label: string;
    compression: CompressionKind; compressionLabel: string | null;
    confidence: 'high' | 'medium' | 'low'; detail: string;
    pointersToStart: number; pointersInside: number;
    suspicious: boolean; suspiciousReason: string | null;
}

export interface PointerRow {
    at: number; target: number; op: PointerOp; label: string;
    broken: boolean; trimmed: boolean; toBlockStart: boolean;
    from: number; to: number;
}

export interface PatchRow {
    id: string; name: string; path: string | null; format: PatchFormat; fileSize: number; enabled: boolean; color: number;
    error?: string;
    /** Growth fill ($00 past the game's end) taken out of the patch when it was read. */
    removedFill: number;
    /** Bytes it writes (after a move) and how many of them clash with another patch (and how many of those are in extension memory). */
    bytes: number; clashes: number; extClashes: number;
    /** Its cells, as [first, last] runs, for the map's hover highlight. */
    runs: Array<[number, number]>;
    moves: Array<{ from: number; to: number; span: number; rewrites: number; rewriteList: MoveRewriteRow[]; warnings: string[] }>;
    /** What it changes, by kind (Strings, Maps, …, Extension), largest first. */
    touches: Touch[];
    /** Plain-English summary of what this patch is about (Normal mode). */
    summary: string;
    /** Segmented extension blocks with classification, compression, and pointer suspiciousness. */
    blocks: ExtensionBlockRow[];
    suspiciousBlocks: number;
    /** Rich pointers/hooks into extension memory (including trimmed 4-byte hooks and game pointers). */
    pointers: PointerRow[];
    /** Its jumps into extension memory, with the cells they start and land in. */
    hooks: Array<Hook & { from: number; to: number }>;
}

export interface CollisionPatchRef {
    id: string; name: string; color: number; order: number; bytes: string;
}

export interface CollisionRow {
    kind: Collision['kind']; at: number; length: number; bus: number | null;
    first: number; last: number;
    /** True when the run begins past the clean ROM's end (fixable by Autocorrect). */
    isExt: boolean;
    /** What the bytes are (a string, a room, …), when the game says. */
    where: string;
    clean: string; patches: CollisionPatchRef[];
}

export interface PatcherView {
    rom: { name: string; size: number; layout: string; map: MapKind | null } | null;
    layout: { bankBytes: number; cellBytes: number; rows: number; cleanRows: number; shownBytes: number; mbRows: number };
    /** Per cell: state (low 3 bits) | CELL.ext; the color + 1 of its first and second patch (0: none). */
    cells: number[]; own1: number[]; own2: number[];
    patches: PatchRow[];
    collisions: CollisionRow[];
    counts: { conflict: number; revert: number; same: number; extConflicts: number; gameConflicts: number; listed: number; total: number };
    stuck: string[];
    checksum: 'untouched' | 'stale' | 'fixed' | 'none';
    checksumCell: number | null;
    totalWritten: number;
    soloId: string | null;
    options: PatcherOptions;
    /** The game names what patches change (an annotator is registered for it). */
    annotated: boolean;
    /** Deduplicated region kinds/names and RLE cell intervals `[firstCell, lastCell, kindIdx, nameIdx]`. */
    regionKinds: string[];
    regionNames: string[];
    cellRegion: Array<[number, number, number, number]>;
    /** Why export is off, or null when the merged ROM can be built. */
    blocked: string | null;
}

const hexBytes = (b: number[]) => (b.length > 16 ? b.slice(0, 16) : b).map((v) => v.toString(16).toUpperCase().padStart(2, '0')).join(' ') + (b.length > 16 ? ' …' : '');

/** The enabled patches as they go into the ROM: moved apart when Autocorrect is on. */
export function effectivePatches(clean: Uint8Array, entries: PatchEntry[], opts: PatcherOptions) {
    const on = entries.filter((e) => e.enabled && e.applied);
    const images = on.map((e) => e.applied!);
    if (!opts.autocorrect || images.length < 2) return { on, patches: images, moves: [] as Move[], stuck: [] as string[] };
    const c = autocorrect(clean, images, readHeader(clean)?.kind ?? null, []);
    return { on, patches: c.patches, moves: c.moves, stuck: c.stuck };
}

/** Bytes per kind, with the items named (strings, rooms) for one patch. */
function touches(own: Uint8Array, cleanLength: number, index: RegionIndex | null): Touch[] {
    const by = new Map<string, { bytes: number; items: Set<string> }>();
    const add = (kind: string, name: string) => {
        let t = by.get(kind);
        if (!t) by.set(kind, t = { bytes: 0, items: new Set() });
        t.bytes++;
        if (name) t.items.add(name);
    };
    for (let i = 0; i < own.length; i++) {
        if (!own[i]) continue;
        if (i >= cleanLength) add(EXTENSION, '');
        else if (index) { const n = index.name(i); add(n.kind, n.name); }
        else add(UNMAPPED, '');
    }
    return [...by].map(([kind, t]) => ({ kind, bytes: t.bytes, items: [...t.items].slice(0, MAX_ITEMS), more: Math.max(0, t.items.size - MAX_ITEMS) }))
        .sort((a, b) => b.bytes - a.bytes);
}

/** Builds compact RLE intervals `[firstCell, lastCell, kindIdx, nameIdx]` over clean cells for map hover & backdrop. */
function buildCellRegions(index: RegionIndex | null, cleanLength: number, cellBytes: number): {
    regionKinds: string[]; regionNames: string[]; cellRegion: Array<[number, number, number, number]>;
} {
    if (!index) return { regionKinds: [], regionNames: [], cellRegion: [] };
    const regionKinds: string[] = [];
    const regionNames: string[] = [];
    const kindIds = new Map<string, number>();
    const nameIds = new Map<string, number>();
    const getId = (arr: string[], map: Map<string, number>, val: string) => {
        let id = map.get(val);
        if (id === undefined) { id = arr.length; arr.push(val); map.set(val, id); }
        return id;
    };
    const cellRegion: Array<[number, number, number, number]> = [];
    const cleanCells = Math.ceil(cleanLength / cellBytes);
    for (let c = 0; c < cleanCells; c++) {
        const reg = index.region(c * cellBytes);
        if (!reg) continue;
        const ki = getId(regionKinds, kindIds, reg.kind);
        const ni = getId(regionNames, nameIds, reg.name || reg.kind);
        const prev = cellRegion[cellRegion.length - 1];
        if (prev && prev[1] === c - 1 && prev[2] === ki && prev[3] === ni) prev[1] = c;
        else cellRegion.push([c, c, ki, ni]);
    }
    return { regionKinds, regionNames, cellRegion };
}

/** Everything the page draws. `index`: the game's names for the clean ROM's regions, if any. */
export function patcherView(clean: Uint8Array | null, romName: string, entries: PatchEntry[], opts: PatcherOptions, index: RegionIndex | null = null, soloId: string | null = null): PatcherView {
    const map = clean ? readHeader(clean)?.kind ?? null : null;
    const bankBytes = bankSizeOf(map), cellBytes = bankBytes / CELLS_PER_ROW;
    const rowsOf = (n: number) => Math.ceil(n / bankBytes);
    const row = (e: PatchEntry): PatchRow => ({
        id: e.id, name: e.name, path: e.path, format: e.format, fileSize: e.fileSize, enabled: e.enabled, color: e.color, error: e.error,
        removedFill: e.applied?.removedFill ?? 0,
        bytes: 0, clashes: 0, extClashes: 0, runs: [], moves: [], touches: [], summary: '', blocks: [], suspiciousBlocks: 0, pointers: [], hooks: [],
    });
    const out = entries.map(row);
    if (!clean) {
        return { rom: null, layout: { bankBytes, cellBytes, rows: 0, cleanRows: 0, shownBytes: 0, mbRows: MB / bankBytes },
            cells: [], own1: [], own2: [], patches: out, collisions: [], stuck: [], annotated: false,
            counts: { conflict: 0, revert: 0, same: 0, extConflicts: 0, gameConflicts: 0, listed: 0, total: 0 },
            checksum: 'none', checksumCell: null, totalWritten: 0, soloId: null,
            regionKinds: [], regionNames: [], cellRegion: [], options: opts, blocked: 'No ROM selected' };
    }
    const { on, patches, moves, stuck } = effectivePatches(clean, entries, opts);
    const report = findCollisions(clean, patches);
    const size = Math.max(clean.length, ...patches.map((p) => p.image.length));
    const owns = patches.map((p) => ownership(clean, p, size));
    let totalWritten = 0;
    for (let i = 0; i < size; i++) {
        for (let k = 0; k < owns.length; k++) { if (owns[k][i]) { totalWritten++; break; } }
    }
    // Past the clean end, the map grows by whole MB once a patch writes there.
    let lastOwned = clean.length - 1;
    for (const own of owns) for (let i = size - 1; i >= clean.length; i--) if (own[i]) { lastOwned = Math.max(lastOwned, i); break; }
    const shownBytes = lastOwned >= clean.length ? Math.ceil((lastOwned + 1) / MB) * MB : rowsOf(clean.length) * bankBytes;
    const nCells = shownBytes / cellBytes;
    const cells = new Array<number>(nCells).fill(CELL.clean), own1 = new Array<number>(nCells).fill(0), own2 = new Array<number>(nCells).fill(0);
    for (let c = Math.floor(clean.length / cellBytes); c < nCells; c++) cells[c] = CELL.ext;
    const mark = (c: number, state: number) => { if ((cells[c] & 7) < state) cells[c] = (cells[c] & CELL.ext) | state; };
    const cellOf = (i: number) => (i / cellBytes) | 0;
    const filled = (i: number) => owns.some((o) => o[i] > 0);

    // Names are unique in the list (the session makes them so): collisions and moves name their patch.
    const indexByName = new Map<string, number>();
    entries.forEach((e, idx) => indexByName.set(e.name, idx));
    const rowOf = (name: string) => out[indexByName.get(name) ?? -1];
    patches.forEach((p, k) => {
        const r = rowOf(p.name), own = owns[k], color = on[k].color + 1;
        let open = -1, last = -2;
        for (let i = 0; i < Math.min(own.length, shownBytes); i++) {
            if (!own[i]) continue;
            r.bytes++;
            const c = cellOf(i);
            mark(c, CELL.written);
            if (!own1[c]) own1[c] = color; else if (own1[c] !== color && !own2[c]) own2[c] = color;
            if (c !== last) {
                if (c !== last + 1) { if (open >= 0) r.runs.push([open, last]); open = c; }
                last = c;
            }
        }
        if (open >= 0) r.runs.push([open, last]);
        r.touches = touches(own, clean.length, index);
        r.hooks = findHooks(p.image, own, clean.length, map, filled).map((h) => ({ ...h, from: cellOf(h.at), to: cellOf(h.target) }));
        fillAnalysis(r, clean, p.image, own, map, bankBytes, cellBytes, filled, index);
    });
    // Keep standalone summaries for disabled patches so toggling never collapses card height.
    entries.forEach((e, idx) => {
        if (e.enabled || !e.applied || e.error) return;
        const r = out[idx];
        const offSize = Math.max(clean.length, e.applied.image.length);
        const offOwn = ownership(clean, e.applied, offSize);
        let bytes = 0;
        for (let i = 0; i < offOwn.length; i++) if (offOwn[i]) bytes++;
        r.bytes = bytes;
        r.touches = touches(offOwn, clean.length, index);
        const offFilled = (i: number) => i < offOwn.length && offOwn[i] > 0;
        r.hooks = findHooks(e.applied.image, offOwn, clean.length, map, offFilled).map((h) => ({ ...h, from: cellOf(h.at), to: cellOf(h.target) }));
        fillAnalysis(r, clean, e.applied.image, offOwn, map, bankBytes, cellBytes, offFilled, index);
    });
    for (const m of moves) {
        rowOf(m.patch).moves.push({
            from: m.from, to: m.to, span: m.span, rewrites: m.rewrites.length,
            rewriteList: m.rewrites.slice(0, MAX_REWRITES).map((rw) => ({ at: rw.at, bus: busOf(rw.at, map), kind: rw.kind, was: rw.was, now: rw.now })),
            warnings: m.warnings,
        });
    }

    const header = readHeader(clean);
    const bad = (c: Collision) => c.kind === 'conflict' || c.kind === 'revert';
    const where = (at: number) => {
        if (at >= clean.length) return EXTENSION;
        const n = index?.name(at);
        return n ? (n.name ? `${n.name} · ${n.kind}` : n.kind) : '';
    };
    const listed: CollisionRow[] = [];
    for (const c of report.collisions) {
        const first = cellOf(c.at), last = cellOf(c.at + c.length - 1);
        const isExt = c.at >= clean.length;
        for (let k = first; k <= last && k < nCells; k++) mark(k, bad(c) ? CELL.conflict : c.kind === 'same' ? CELL.shared : CELL.written);
        if (bad(c)) {
            for (const p of c.patches) {
                const pr = rowOf(p.name);
                pr.clashes += c.length;
                if (isExt) pr.extClashes += c.length;
            }
        }
        if (c.kind === 'checksum' || listed.length >= MAX_LISTED) continue;
        listed.push({
            kind: c.kind, at: c.at, length: c.length, bus: busOf(c.at, map), first, last, isExt, where: where(c.at), clean: hexBytes(c.clean),
            patches: c.patches.map((p) => {
                const idx = indexByName.get(p.name) ?? 0;
                const entry = entries[idx];
                return { id: entry?.id ?? '', name: p.name, color: entry?.color ?? 0, order: idx + 1, bytes: hexBytes(p.bytes) };
            }),
        });
    }
    // The header checksum: every merge needs it recomputed; Fix checksum does.
    let checksum: PatcherView['checksum'] = header ? 'untouched' : 'none';
    const checksumCell = header ? cellOf(header.offset + 0x1c) : null;
    if (header && checksumCell !== null && patches.length) {
        checksum = opts.fixChecksum ? 'fixed' : 'stale';
        if ((cells[checksumCell] & 7) !== CELL.conflict) cells[checksumCell] = (cells[checksumCell] & CELL.ext) | (opts.fixChecksum ? CELL.checksum : CELL.stale);
    }
    const count = (k: string) => report.collisions.filter((c) => c.kind === k).length;
    const extConflicts = report.collisions.filter((c) => bad(c) && c.at >= clean.length).length;
    const left = count('conflict') + count('revert');
    const gameConflicts = left - extConflicts;
    const blocked = !patches.length ? 'Turn on at least one patch'
        : left ? `${left} collision${left === 1 ? '' : 's'} left: turn a patch off${opts.autocorrect ? '' : ', or try Autocorrect'}`
        : stuck.length ? 'Autocorrect could not move every piece' : null;
    const { regionKinds, regionNames, cellRegion } = buildCellRegions(index, clean.length, cellBytes);
    return {
        rom: { name: romName, size: clean.length, layout: map ? layoutName(map) : 'unknown map', map },
        layout: { bankBytes, cellBytes, rows: shownBytes / bankBytes, cleanRows: rowsOf(clean.length), shownBytes, mbRows: MB / bankBytes },
        cells, own1, own2, patches: out, collisions: listed, stuck, checksum, checksumCell, totalWritten, soloId,
        regionKinds, regionNames, cellRegion, options: opts, blocked, annotated: !!index,
        counts: { conflict: count('conflict'), revert: count('revert'), same: count('same'), extConflicts, gameConflicts, listed: listed.length,
            total: report.collisions.filter((c) => c.kind !== 'checksum').length },
    };
}

/** Compute extension blocks, rich pointers (including trimmed hooks), hunk kinds, and plain-English summary for one patch. */
function fillAnalysis(
    r: PatchRow, clean: Uint8Array, image: Uint8Array, own: Uint8Array,
    map: MapKind | null, bankBytes: number, cellBytes: number,
    filled: (i: number) => boolean, index: RegionIndex | null,
): void {
    const cellOf = (i: number) => (i / cellBytes) | 0;
    const rawBlocks = segmentExtensionBlocks(own, clean.length, bankBytes);
    const ptrs = findExtensionPointers(clean, image, own, map, rawBlocks, filled, index);
    r.pointers = ptrs.map((p) => ({ at: p.at, target: p.target, op: p.op, label: p.label, broken: p.broken, trimmed: p.trimmed, toBlockStart: p.toBlockStart, from: cellOf(p.at), to: cellOf(p.target) }));
    r.blocks = rawBlocks.map((b) => {
        const incoming = ptrs.filter((p) => p.target >= b.start && p.target < b.end);
        const toStart = incoming.filter((p) => p.target === b.start).length;
        const inside = incoming.length - toStart;
        const cls = classifyExtensionBlock(clean, image, b.start, b.end, map, incoming, index);
        const suspicious = toStart === 0;
        const suspiciousReason = suspicious
            ? (inside > 0 ? `Only ${inside} pointer${inside === 1 ? '' : 's'} into interior, none to start` : 'No pointer found to block start')
            : null;
        return {
            start: b.start, end: b.end, size: b.end - b.start, bus: busOf(b.start, map),
            fromCell: cellOf(b.start), toCell: cellOf(b.end - 1),
            kind: cls.kind, label: cls.label, compression: cls.compression, compressionLabel: cls.compressionLabel,
            confidence: cls.confidence, detail: cls.detail,
            pointersToStart: toStart, pointersInside: inside, suspicious, suspiciousReason,
        };
    });
    r.suspiciousBlocks = r.blocks.filter((b) => b.suspicious).length;

    const hunkKinds = new Map<ContentKind, number>();
    let runs = 0;
    const lim = Math.min(clean.length, own.length);
    for (let i = 0; i < lim && runs < 64; i++) {
        if (!own[i]) continue;
        const s = i;
        while (i < lim && own[i]) i++;
        const ins = analyzeGameHunk(clean, image, s, i - s, map, index);
        hunkKinds.set(ins.kind, (hunkKinds.get(ins.kind) ?? 0) + 1);
        runs++;
    }
    r.summary = summarizePatchIntent(r.touches, r.blocks, r.pointers.length, hunkKinds);
}

/** The ROM the Export button builds: the enabled patches merged in list order, the checksum fixed when asked. */
export function buildMerged(clean: Uint8Array, entries: PatchEntry[], opts: PatcherOptions): Uint8Array {
    const merged = mergePatches(clean, effectivePatches(clean, entries, opts).patches);
    // A grown ROM always gets a real size (patches' growth fill was taken out when they were read).
    return (opts.fixChecksum ? fixMergedChecksum(merged, clean.length) : null) ?? padGrown(merged, clean.length).rom;
}
