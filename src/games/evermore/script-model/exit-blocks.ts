// Ownership: pure door-randomizer exit logic extraction helpers for script block segmentation.
// Separates transition logic (departure, destination prep, load_map) from unrelated source-room
// blocks (objects, state, debug, etc.) that appear inside an exit_room span. Pure; zero cycle with blocks.ts.

import type { LineCategory } from './line-usage';
import type { DecomposedExit, DoorPhase } from './transition-audit';

export interface ExitLogicExtraction {
    exitLines: number[];
    exitAddrs: number[];
    departureLines: number[];
    departureAddrs: number[];
    destinationPrepLines: number[];
    destinationPrepAddrs: number[];
    excludedLines: number[];
    excludedAddrs: number[];
    excludedKinds: string[];
    nestedSectionIds: number[];
}

export interface ExitSectionMeta {
    targetMap: number;
    targetName: string;
    tileX: number;
    tileY: number;
    enterDirection: number | null;
    selectorWrites: string[];
    splitClean: boolean;
    unknownPreOps: string[];
    unknownAddrs: number[];
    logic: ExitLogicExtraction;
}

export interface ExitSectionLike {
    id: number;
    kind: string;
    title: string;
    condition?: string;
    exit?: ExitSectionMeta;
}

export interface ExtractedExitBlock<T extends ExitSectionLike = ExitSectionLike> {
    sectionId: number;
    title: string;
    condition?: string;
    targetMap: number;
    targetName: string;
    tileX: number;
    tileY: number;
    enterDirection: number | null;
    selectorWrites: string[];
    splitClean: boolean;
    unknownPreOps: string[];
    exitLines: number[];
    exitAddrs: number[];
    departureLines: number[];
    departureAddrs: number[];
    destinationPrepLines: number[];
    destinationPrepAddrs: number[];
    excludedLines: number[];
    excludedAddrs: number[];
    excludedKinds: string[];
    nestedSections: T[];
}

export interface ExitLineEntry {
    line: number;
    addr: number;
    category: LineCategory;
    doorPhase?: DoorPhase;
    isLoadMap: boolean;
    isReturn: boolean;
    foldedBody?: boolean;
}

function pushUnique(target: number[], seen: Set<number>, value: number): void {
    if (seen.has(value)) return;
    seen.add(value);
    target.push(value);
}

function excludedKindOf(cat: LineCategory): string | null {
    if (cat === 'object') return 'objects';
    if (cat === 'progress' || cat === 'unknown_pre_op') return 'state';
    if (cat === 'scene') return 'scene';
    if (cat === 'debug') return 'debug';
    if (cat === 'spawn') return 'spawns';
    if (cat === 'dialog') return 'dialog';
    return null;
}

/** Partition an exit_room block's lines into exit-only transition logic vs excluded source-room work. */
export function computeExitLogic(
    entries: readonly ExitLineEntry[],
    childLineSet: ReadonlySet<number>,
    nestedSectionIds: number[],
): ExitLogicExtraction {
    const exitLines: number[] = [], exitAddrs: number[] = [];
    const departureLines: number[] = [], departureAddrs: number[] = [];
    const destinationPrepLines: number[] = [], destinationPrepAddrs: number[] = [];
    const excludedLines: number[] = [], excludedAddrs: number[] = [];
    const excludedKinds: string[] = [];

    const seenExitLine = new Set<number>(), seenExitAddr = new Set<number>();
    const seenDepLine = new Set<number>(), seenDepAddr = new Set<number>();
    const seenDestLine = new Set<number>(), seenDestAddr = new Set<number>();
    const seenExclLine = new Set<number>(), seenExclAddr = new Set<number>();
    const noteExclKind = (cat: LineCategory) => {
        const k = excludedKindOf(cat);
        if (k && !excludedKinds.includes(k)) excludedKinds.push(k);
    };

    for (const e of entries) {
        const directAddr = !e.foldedBody && e.addr > 0 ? e.addr : -1;
        if (childLineSet.has(e.line)) {
            pushUnique(excludedLines, seenExclLine, e.line);
            if (directAddr >= 0) pushUnique(excludedAddrs, seenExclAddr, directAddr);
            noteExclKind(e.category);
            continue;
        }
        if (e.isReturn) continue;
        if (e.doorPhase === 'departure' || e.category === 'departure') {
            pushUnique(departureLines, seenDepLine, e.line);
            pushUnique(exitLines, seenExitLine, e.line);
            if (directAddr >= 0) {
                pushUnique(departureAddrs, seenDepAddr, directAddr);
                pushUnique(exitAddrs, seenExitAddr, directAddr);
            }
            continue;
        }
        if (e.isLoadMap || e.doorPhase === 'destination_prep' || e.category === 'destination_prep' || e.category === 'handshake') {
            pushUnique(destinationPrepLines, seenDestLine, e.line);
            pushUnique(exitLines, seenExitLine, e.line);
            if (directAddr >= 0) {
                pushUnique(destinationPrepAddrs, seenDestAddr, directAddr);
                pushUnique(exitAddrs, seenExitAddr, directAddr);
            }
            continue;
        }
        pushUnique(excludedLines, seenExclLine, e.line);
        if (directAddr >= 0) pushUnique(excludedAddrs, seenExclAddr, directAddr);
        noteExclKind(e.category);
    }

    return {
        exitLines, exitAddrs,
        departureLines, departureAddrs,
        destinationPrepLines, destinationPrepAddrs,
        excludedLines, excludedAddrs,
        excludedKinds,
        nestedSectionIds,
    };
}

/** Build ExitSectionMeta from an optional DecomposedExit and precomputed ExitLogicExtraction. */
export function buildExitMeta(
    ex: DecomposedExit | undefined,
    logic: ExitLogicExtraction,
    fallback?: { targetMap?: number; targetName?: string; tileX?: number; tileY?: number },
): ExitSectionMeta {
    if (ex) {
        return {
            targetMap: ex.targetMap,
            targetName: ex.targetMapName,
            tileX: ex.tileX,
            tileY: ex.tileY,
            enterDirection: ex.enterDirection,
            selectorWrites: ex.selectorWrites.map((s) => `${s.name}=${s.value ?? '?'}`),
            splitClean: ex.splitClean,
            unknownPreOps: ex.unknownPreOps,
            unknownAddrs: [...new Set(ex.linePhases.filter((lp) => lp.phase === 'unknown_pre_op').map((lp) => lp.addr))],
            logic,
        };
    }
    return {
        targetMap: fallback?.targetMap ?? -1,
        targetName: fallback?.targetName ?? '',
        tileX: fallback?.tileX ?? 0,
        tileY: fallback?.tileY ?? 0,
        enterDirection: null,
        selectorWrites: [],
        splitClean: logic.excludedAddrs.length === 0,
        unknownPreOps: [],
        unknownAddrs: [],
        logic,
    };
}

/** Extract pure door-randomizer exit blocks (transition logic only, excluding unrelated nested blocks). */
export function extractExitLogic<T extends ExitSectionLike>(sections: readonly T[]): Array<ExtractedExitBlock<T>> {
    const byId = new Map<number, T>();
    for (const s of sections) byId.set(s.id, s);
    const out: Array<ExtractedExitBlock<T>> = [];
    for (const s of sections) {
        if (s.kind !== 'exit_room' || !s.exit) continue;
        const m = s.exit;
        const nestedSections = m.logic.nestedSectionIds
            .map((id) => byId.get(id))
            .filter((x): x is T => x !== undefined);
        out.push({
            sectionId: s.id,
            title: s.title,
            ...(s.condition ? { condition: s.condition } : {}),
            targetMap: m.targetMap,
            targetName: m.targetName,
            tileX: m.tileX,
            tileY: m.tileY,
            enterDirection: m.enterDirection,
            selectorWrites: m.selectorWrites,
            splitClean: m.splitClean,
            unknownPreOps: m.unknownPreOps,
            exitLines: m.logic.exitLines,
            exitAddrs: m.logic.exitAddrs,
            departureLines: m.logic.departureLines,
            departureAddrs: m.logic.departureAddrs,
            destinationPrepLines: m.logic.destinationPrepLines,
            destinationPrepAddrs: m.logic.destinationPrepAddrs,
            excludedLines: m.logic.excludedLines,
            excludedAddrs: m.logic.excludedAddrs,
            excludedKinds: m.logic.excludedKinds,
            nestedSections,
        });
    }
    return out;
}
