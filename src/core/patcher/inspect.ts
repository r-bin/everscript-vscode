// Ownership: byte-level inspection of a single ROM map cell for the Patcher's Cell/Collision Inspector.
// Pure (no `vscode`, no game imports): builds runs of written/conflicting/reverted/shared/checksum bytes,
// names each run with the game's RegionIndex, and lists hooks entering or leaving the cell.

import { readHeader } from '../../platform/roms/header';
import { bankSizeOf, busOf, ownership } from '../../platform/patches';
import { EXTENSION } from './annotate';
import type { RegionIndex } from './annotate';
import { CELLS_PER_ROW } from './cells';
import { findHooks } from './hooks';
import { effectivePatches } from './model';
import type { PatchEntry, PatcherOptions } from './model';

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
    patches: InspectedPatchByte[];
}

export interface InspectedHook {
    direction: 'out' | 'in';
    patchId: string;
    patchName: string;
    color: number;
    op: 'JSL' | 'JML';
    at: number;
    atBus: number | null;
    target: number;
    targetBus: number | null;
    fromCell: number;
    toCell: number;
    broken: boolean;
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
    patches.forEach((p, k) => {
        const found = findHooks(p.image, owns[k], clean.length, map, filled);
        for (const h of found) {
            const fromCell = cellOf(h.at);
            const toCell = cellOf(h.target);
            if (fromCell !== cell && toCell !== cell) continue;
            hooks.push({
                direction: fromCell === cell ? 'out' : 'in',
                patchId: on[k].id,
                patchName: on[k].name,
                color: on[k].color,
                op: h.op,
                at: h.at,
                atBus: busOf(h.at, map),
                target: h.target,
                targetBus: busOf(h.target, map),
                fromCell,
                toCell,
                broken: h.broken,
            });
        }
    });

    return { cell, from, to, bus: busOf(from, map), isExt, regionKind, regionName, runs, hooks, checksum };
}
