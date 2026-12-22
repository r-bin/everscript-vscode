// Ownership: byte-level inspection of a single ROM map cell for the Patcher's Cell/Collision Inspector.
// Pure (no `vscode`, no game imports): builds runs of written/conflicting/reverted/shared/checksum bytes,
// names each run with the game's RegionIndex, and lists hooks entering or leaving the cell.

import { readHeader } from '../../platform/roms/header';
import { bankSizeOf, busOf, ownership } from '../../platform/patches';
import { EXTENSION } from './annotate';
import type { HunkInsight, RegionIndex } from './annotate';
import { CELLS_PER_ROW } from './cells';
import { analyzeGameHunk, classifyExtensionBlock, segmentExtensionBlocks } from './classify';
import { findExtensionPointers } from './hooks';
import type { PointerOp } from './hooks';
import { effectivePatches } from './model';
import type { ExtensionBlockRow, PatchEntry, PatcherOptions } from './model';

const MAX_RUNS = 40;
const MAX_RUN_BYTES = 64;

export interface InspectedPatchByte {
    id: string;
    name: string;
    color: number;
    order: number;
    bytes: number[];
    isRevert: boolean;
}

export interface InspectedRun {
    at: number;
    length: number;
    bus: number | null;
    kind: 'written' | 'conflict' | 'revert' | 'same' | 'checksum';
    where: string;
    isExt: boolean;
    clean: number[];
    truncated: boolean;
    insight: HunkInsight | null;
    patches: InspectedPatchByte[];
}

export interface InspectedHook {
    direction: 'out' | 'in';
    patchId: string;
    patchName: string;
    color: number;
    op: PointerOp;
    label: string;
    at: number;
    atBus: number | null;
    target: number;
    targetBus: number | null;
    fromCell: number;
    toCell: number;
    broken: boolean;
    trimmed: boolean;
}

export interface CellInspection {
    cell: number;
    from: number;
    to: number;
    bus: number | null;
    isExt: boolean;
    regionKind: string;
    regionName: string;
    runs: InspectedRun[];
    blocks: ExtensionBlockRow[];
    hooks: InspectedHook[];
    checksum: { at: number; bus: number | null; fixed: boolean } | null;
}

/** Detailed byte runs and hooks inside one map cell, after Autocorrect when enabled. */
export function inspectCell(
    clean: Uint8Array,
    entries: PatchEntry[],
    opts: PatcherOptions,
    cell: number,
    index: RegionIndex | null = null,
): CellInspection | null {
    if (cell < 0 || !Number.isFinite(cell)) return null;
    const header = readHeader(clean);
    const map = header?.kind ?? null;
    const bankBytes = bankSizeOf(map);
    const cellBytes = bankBytes / CELLS_PER_ROW;
    const from = Math.floor(cell) * cellBytes;
    const to = from + cellBytes - 1;
    const cellOf = (i: number) => (i / cellBytes) | 0;

    const { on, patches } = effectivePatches(clean, entries, opts);
    const size = Math.max(clean.length, to + 1, ...patches.map((p) => p.image.length));
    const owns = patches.map((p) => ownership(clean, p, size));
    const orderById = new Map<string, number>();
    entries.forEach((e, idx) => orderById.set(e.id, idx + 1));

    const checksumAt = header ? header.offset + 0x1c : -1;
    const hasChecksum = checksumAt >= from && checksumAt + 3 <= to;
    const checksum = hasChecksum
        ? { at: checksumAt, bus: busOf(checksumAt, map), fixed: opts.fixChecksum }
        : null;

    const isExt = from >= clean.length;
    const reg = isExt ? null : index?.region(from) ?? null;
    const regionKind = isExt ? EXTENSION : reg?.kind ?? '';
    const regionName = isExt ? 'Extension memory' : reg?.name ?? '';

    const whereAt = (at: number): string => {
        if (at >= clean.length) return EXTENSION;
        const n = index?.name(at);
        return n ? (n.name ? `${n.name} · ${n.kind}` : n.kind) : '';
    };

    const runs: InspectedRun[] = [];
    let open: { run: InspectedRun; key: string; who: number[] } | null = null;
    const rank: Record<InspectedRun['kind'], number> = { written: 0, same: 1, revert: 2, conflict: 3, checksum: 4 };

    const end = Math.min(to + 1, size);
    for (let i = from; i < end; i++) {
        const who: number[] = [];
        for (let k = 0; k < owns.length; k++) if (owns[k][i]) who.push(k);
        if (!who.length) { open = null; continue; }

        const changers = who.filter((k) => owns[k][i] === 1);
        const isChecksum = checksumAt >= 0 && i >= checksumAt && i < checksumAt + 4;
        let kind: InspectedRun['kind'];
        if (isChecksum) kind = 'checksum';
        else if (who.length === 1) kind = 'written';
        else if (changers.length === 0) { open = null; continue; }
        else {
            const values = new Set(changers.map((k) => patches[k].image[i] ?? 0));
            kind = values.size > 1 ? 'conflict' : changers.length < who.length ? 'revert' : 'same';
        }

        const key = `${isChecksum ? 'c' : kind}:${who.join(',')}`;
        if (!open || open.key !== key || open.run.at + open.run.length !== i) {
            if (runs.length >= MAX_RUNS) break;
            const run: InspectedRun = {
                at: i,
                length: 0,
                bus: busOf(i, map),
                kind,
                where: whereAt(i),
                isExt: i >= clean.length,
                clean: [],
                truncated: false,
                insight: null,
                patches: who.map((k) => ({
                    id: on[k].id,
                    name: on[k].name,
                    color: on[k].color,
                    order: orderById.get(on[k].id) ?? k + 1,
                    bytes: [],
                    isRevert: false,
                })),
            };
            open = { run, key, who };
            runs.push(run);
        }
        if (rank[kind] > rank[open.run.kind]) open.run.kind = kind;
        open.run.length++;
        if (open.run.clean.length < MAX_RUN_BYTES) {
            if (i < clean.length) open.run.clean.push(clean[i]);
            open.who.forEach((k, idx) => {
                open!.run.patches[idx].bytes.push(patches[k].image[i] ?? 0);
                if (owns[k][i] === 2) open!.run.patches[idx].isRevert = true;
            });
        } else {
            open.run.truncated = true;
        }
    }

    const filled = (i: number) => owns.some((o) => o[i] > 0);
    const hooks: InspectedHook[] = [];
    const blocks: ExtensionBlockRow[] = [];
    const blockByRange: Array<{ start: number; end: number; row: ExtensionBlockRow }> = [];

    patches.forEach((p, k) => {
        const rawBlocks = segmentExtensionBlocks(owns[k], clean.length, bankBytes);
        const ptrs = findExtensionPointers(clean, p.image, owns[k], map, rawBlocks, filled, index);
        for (const h of ptrs) {
            const fromCell = cellOf(h.at);
            const toCell = cellOf(h.target);
            if (fromCell !== cell && toCell !== cell) continue;
            hooks.push({
                direction: fromCell === cell ? 'out' : 'in',
                patchId: on[k].id, patchName: on[k].name, color: on[k].color,
                op: h.op, label: h.label,
                at: h.at, atBus: busOf(h.at, map),
                target: h.target, targetBus: busOf(h.target, map),
                fromCell, toCell, broken: h.broken, trimmed: h.trimmed,
            });
        }
        for (const b of rawBlocks) {
            const incoming = ptrs.filter((pt) => pt.target >= b.start && pt.target < b.end);
            const toStart = incoming.filter((pt) => pt.target === b.start).length;
            const inside = incoming.length - toStart;
            const cls = classifyExtensionBlock(clean, p.image, b.start, b.end, map, incoming, index);
            const suspicious = toStart === 0;
            const row: ExtensionBlockRow = {
                start: b.start, end: b.end, size: b.end - b.start, bus: busOf(b.start, map),
                fromCell: cellOf(b.start), toCell: cellOf(b.end - 1),
                kind: cls.kind, label: cls.label, compression: cls.compression, compressionLabel: cls.compressionLabel,
                confidence: cls.confidence, detail: cls.detail,
                pointersToStart: toStart, pointersInside: inside, suspicious,
                suspiciousReason: suspicious ? (inside > 0 ? `Only ${inside} pointer${inside === 1 ? '' : 's'} into interior, none to start` : 'No pointer found to block start') : null,
            };
            blockByRange.push({ start: b.start, end: b.end, row });
            if (b.start <= to && b.end > from) blocks.push(row);
        }
    });

    for (const r of runs) {
        if (r.kind === 'checksum') { r.insight = null; continue; }
        if (r.isExt) {
            const b = blockByRange.find((x) => r.at >= x.start && r.at < x.end)?.row;
            r.insight = b ? {
                kind: b.kind,
                label: b.label,
                compressionLabel: b.compressionLabel,
                summary: `${b.detail}${b.suspicious ? ' · suspicious (no ptr to start)' : ` · ${b.pointersToStart} ptr${b.pointersToStart === 1 ? '' : 's'} to start`}`,
            } : null;
        } else {
            const winnerName = r.patches[r.patches.length - 1]?.id;
            const wk = on.findIndex((e) => e.id === winnerName);
            const winnerImage = wk >= 0 ? patches[wk].image : clean;
            r.insight = analyzeGameHunk(clean, winnerImage, r.at, r.length, map, index);
        }
    }

    return { cell, from, to, bus: busOf(from, map), isExt, regionKind, regionName, runs, blocks, hooks, checksum };
}
