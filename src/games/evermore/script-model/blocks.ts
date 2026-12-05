// Ownership: non-exclusive, hierarchical block segmentation for Secret of Evermore scripts.
// Produces high-level semantic blocks (`room_init`, `enter`, `exit_room`, `cutscene`, `dialog`,
// `loot`, `shop`, `save_point`, `debug`, `loop`, `puzzle`) while keeping door-randomizer exit-line
// extraction under the hood via `exit-blocks.ts`. Pure.

import { Instruction, Names, ScriptRom } from '../script-vm';
import { buildMergedUnits, collectCodeLines, computeSignals, isLoadMapLine, uniqAddrs, type Signals, type Unit } from './block-units';
import { defaultClassifyNames, type ScriptKind } from './classify';
import {
    buildExitMeta, computeExitLogic, extractExitLogic,
    type ExitLineEntry, type ExitLogicExtraction, type ExitSectionMeta, type ExtractedExitBlock,
} from './exit-blocks';
import { classifyInstruction, classifyScriptLines, type LineCategory } from './line-usage';
import type { MergedScript } from './merged';
import type { DecomposedExit, EnterInvariantAudit, TransitionGlobalInfo } from './transition-audit';

export { extractExitLogic };
export type { ExitLogicExtraction, ExitSectionMeta, ExtractedExitBlock };

export type SectionKind =
    | 'room_init' | 'enter' | 'exit_room' | 'cutscene' | 'dialog'
    | 'loot' | 'shop' | 'save_point' | 'debug' | 'loop' | 'puzzle';

export interface ScriptSection {
    id: number; parentId?: number; depth: number; kind: SectionKind; title: string; summary: string; condition?: string;
    startLine: number; endLine: number; lines: number[]; ownLines: number[];
    startAddr: number; endAddr: number; addrs: number[]; ownAddrs: number[];
    instructionCount: number; ownInstructionCount: number;
    exit?: ExitSectionMeta;
    init?: {
        checksInAnimation: boolean; checksChangeMusic: boolean; selectorsRead: string[];
        missingInvariants: string[]; contains: SectionKind[];
    };
}

export interface SegmentOptions {
    kind: ScriptKind; globals?: Map<number, TransitionGlobalInfo>;
    exitPaths?: readonly DecomposedExit[]; enterAudit?: EnterInvariantAudit; names?: Names;
}

interface DraftSection {
    ref: number; parentRef?: number; depth: number; kind: SectionKind;
    title: string; summary: string; condition?: string;
    startLine: number; endLine: number; lines: number[];
    startAddr: number; endAddr: number; addrs: number[];
    instructionCount: number;
    exitRaw?: DecomposedExit; exitEntries?: ExitLineEntry[];
    exitFallback?: { targetMap?: number; tileX?: number; tileY?: number };
    init?: ScriptSection['init'];
}

const INIT_COND_RE = /\b(IN_ANIMATION|CHANGE_MUSIC|DOORWAY_ARRIVAL|CASTLE_DOORWAY_ARRIVAL|LOAD_EAST_CASTLE|DUCT_EXIT_ARRIVAL|HUT_HOUSE_TO_ENTER|CAVE_ENTRANCE|CAVE_EXIT|PYRAMID_|PIPE_DEST|DUCT_SECTOR|WARP_RETURN)\b/;

const KIND_TITLES: Record<SectionKind, string> = {
    room_init: 'Room initialization', enter: 'Room arrival', exit_room: 'Exit room',
    cutscene: 'Cutscene', dialog: 'Dialog', loot: 'Loot',
    shop: 'Shop / trade', save_point: 'Save point', debug: 'Debug', loop: 'Loop', puzzle: 'Switch / puzzle',
};

const range = (lo: number, hi: number): number[] => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);

function dominantKind(s: Signals): SectionKind {
    if (s.isDebugBranch) return 'debug';
    if (s.hasLoadMap) return 'exit_room';
    if (s.isArrivalBranch) return 'enter';
    if (s.hasLootDriver || s.hasLootWrite) return 'loot';
    if (s.hasShop) return 'shop';
    if (s.hasSave) return 'save_point';
    if (s.hasCutscene) return 'cutscene';
    if (s.hasDialog) return 'dialog';
    if (s.hasDebug) return 'debug';
    return 'puzzle';
}

const isPureInitBranch = (u: Unit): boolean =>
    u.kind === 'branch' && u.signals.isInitCompat && !!u.condition && (INIT_COND_RE.test(u.condition) || u.condition === 'else');

const isLoopWrap = (u: Unit): boolean =>
    u.kind === 'branch' && u.children.some((c) => c.kind === 'loop')
    && u.children.every((c) => c.kind === 'loop' || c.signals.isGlue || c.signals.isReturnOnly);

const isMajorNonExitUnit = (u: Unit): boolean => {
    const s = u.signals;
    return s.hasDebug || s.hasCutscene || s.hasDialog || s.hasLootDriver || s.hasLootWrite || s.hasShop || s.hasSave;
};

const isExitLogicUnit = (u: Unit): boolean => {
    const s = u.signals;
    if (s.hasLoadMap || s.isReturnOnly) return true;
    if (s.hasObject || s.hasUnknownPreOp || s.hasDebug || s.hasCutscene || s.hasDialog || s.hasSpawn || s.hasLootWrite) return false;
    return s.hasExitPrep || s.cats.has('destination_prep');
};

function mergeableKind(a: SectionKind, b: SectionKind): SectionKind | null {
    if ((a === 'cutscene' || a === 'dialog') && (b === 'cutscene' || b === 'dialog')) return (a === 'cutscene' || b === 'cutscene') ? 'cutscene' : 'dialog';
    return (a === b && (a === 'puzzle' || a === 'debug')) ? a : null;
}

function coalesceSiblings(drafts: DraftSection[], codeLines: ReadonlySet<number>): DraftSection[] {
    const sorted = [...drafts].sort((a, b) => a.startLine - b.startLine || a.depth - b.depth || b.endLine - a.endLine);
    const hasCodeBetween = (lo: number, hi: number): boolean => { for (let l = lo + 1; l < hi; l++) if (codeLines.has(l)) return true; return false; };
    const out: DraftSection[] = [], lastByScope = new Map<string, DraftSection>();
    for (const d of sorted) {
        const key = `${d.parentRef ?? 'root'}:${d.depth}`, prev = lastByScope.get(key);
        const merged = prev ? mergeableKind(prev.kind, d.kind) : null;
        if (prev && merged && !hasCodeBetween(prev.endLine, d.startLine) && !out.some((o) => o !== prev && o.startLine > prev.endLine && o.startLine < d.startLine)) {
            prev.kind = merged; prev.title = KIND_TITLES[merged];
            prev.endLine = Math.max(prev.endLine, d.endLine); prev.lines = range(prev.startLine, prev.endLine);
            prev.addrs = [...new Set([...prev.addrs, ...d.addrs])]; prev.endAddr = prev.addrs[prev.addrs.length - 1] ?? prev.endAddr;
            prev.instructionCount += d.instructionCount; prev.summary = `${prev.instructionCount} instruction(s)`;
            if (prev.condition !== d.condition) delete prev.condition;
            continue;
        }
        out.push(d); lastByScope.set(key, d);
    }
    return out;
}

function segmentTree(units: Unit[], opts: SegmentOptions): ScriptSection[] {
    let drafts: DraftSection[] = [];
    const exitByAddr = new Map<number, DecomposedExit>();
    for (const ex of opts.exitPaths ?? []) exitByAddr.set(ex.changeMapAt, ex);
    let nextRef = 0;

    const makeDraft = (
        kind: SectionKind, slice: Unit[], title: string, summary: string,
        parentRef: number | undefined, depth: number, condition?: string,
    ): DraftSection => {
        const entries = slice.flatMap((u) => u.signals.lineEntries);
        const addrs = uniqAddrs(entries);
        const startLine = slice[0].startLine, endLine = slice[slice.length - 1].endLine;
        const d: DraftSection = {
            ref: nextRef++, ...(parentRef !== undefined ? { parentRef } : {}), depth, kind, title, summary, ...(condition ? { condition } : {}),
            startLine, endLine, lines: range(startLine, endLine), startAddr: addrs[0] ?? 0, endAddr: addrs[addrs.length - 1] ?? 0, addrs,
            instructionCount: slice.reduce((n, u) => n + u.signals.instructionCount, 0),
        };
        drafts.push(d);
        return d;
    };

    const emitSimpleRun = (items: Array<{ u: Unit; kind: SectionKind | 'glue' }>, parentRef: number | undefined, depth: number): void => {
        if (!items.length) return;
        let prev: SectionKind = items.find((p) => p.kind !== 'glue')?.kind as SectionKind ?? 'puzzle';
        const resolved = items.map((p) => (p.kind === 'glue' ? prev : (prev = p.kind)));
        if (resolved.includes('cutscene')) {
            for (let i = 0; i < resolved.length; i++) if (resolved[i] === 'dialog') resolved[i] = 'cutscene';
        }
        for (let i = 0; i < items.length;) {
            const k = resolved[i];
            let j = i + 1;
            while (j < items.length && resolved[j] === k) j++;
            const run = items.slice(i, j).map((p) => p.u);
            if (!(run.every((u) => u.signals.isReturnOnly) && drafts.length > 0)) {
                makeDraft(k, run, KIND_TITLES[k], `${run.reduce((n, u) => n + u.signals.instructionCount, 0)} instruction(s)`, parentRef, depth);
            }
            i = j;
        }
    };

    const emitBranchUnit = (u: Unit, parentRef: number | undefined, depth: number, prefix: Unit[] = []): void => {
        const dom = dominantKind(u.signals), lw = isLoopWrap(u);
        const k: SectionKind = (u.kind === 'loop' || lw) ? 'loop' : dom;
        const title = (u.kind === 'loop' || lw) ? `Loop · ${KIND_TITLES[dom].toLowerCase()}` : u.kind === 'thread' ? `Thread · ${KIND_TITLES[dom].toLowerCase()}` : KIND_TITLES[k];
        const body = (depth > 0 && u.isElseBranch && u.children.length > 0) ? u.children : [u];
        makeDraft(k, [...prefix, ...body], title, u.condition ? `Branch (${u.condition})` : `${KIND_TITLES[k]} block`, parentRef, depth, u.condition);
    };

    const emitRuns = (slice: Unit[], parentRef: number | undefined, depth: number, treatFreezeAsGlue: boolean): void => {
        const pending: Array<{ u: Unit; kind: SectionKind | 'glue' }> = [];
        const flush = () => { emitSimpleRun(pending, parentRef, depth); pending.length = 0; };
        for (const u of slice) {
            if (u.kind === 'simple') {
                const s = u.signals;
                pending.push({ u, kind: s.isGlue || (treatFreezeAsGlue && s.hasFreeze && !s.hasCutscene) ? 'glue' : dominantKind(s) });
                continue;
            }
            flush();
            emitBranchUnit(u, parentRef, depth);
        }
        flush();
    };

    const emitExitSection = (slice: Unit[], anchor: Unit, parentRef: number | undefined, depth: number, condition?: string): void => {
        const ex = anchor.signals.exitTargetAddr !== undefined ? exitByAddr.get(anchor.signals.exitTargetAddr) : undefined;
        const sec = makeDraft(
            'exit_room', slice,
            ex ? `Exit room → ${ex.targetMapName} (${ex.tileX}, ${ex.tileY})` : 'Exit room',
            ex ? (ex.splitClean ? 'Clean transition split' : `${ex.unknownPreOps.length} unknown pre-op(s)`) : 'Map transition sequence',
            parentRef, depth, condition,
        );
        sec.exitRaw = ex;
        sec.exitFallback = anchor.signals.exitFallback;
        sec.exitEntries = slice.flatMap((u) => u.signals.lineEntries);
        const body = slice.length === 1 && slice[0].kind === 'branch' ? slice[0].children : slice;
        for (let idx = 0; idx < body.length;) {
            if (isExitLogicUnit(body[idx])) { idx++; continue; }
            let end = idx;
            while (end + 1 < body.length && !isExitLogicUnit(body[end + 1])) end++;
            const run = body.slice(idx, end + 1);
            if (run.some(isMajorNonExitUnit)) emitRuns(run, sec.ref, depth + 1, run.some((u) => u.signals.hasObject));
            idx = end + 1;
        }
    };

    const emitSubUnits = (subUnits: Unit[], parentRef: number | undefined, depth: number, initInterior: boolean): void => {
        const claimed = new Set<number>();
        for (let i = 0; i < subUnits.length; i++) {
            if (claimed.has(i) || subUnits[i].kind !== 'simple' || !subUnits[i].signals.hasLoadMap) continue;
            let lo = i;
            while (lo > 0 && !claimed.has(lo - 1)) {
                const p = subUnits[lo - 1];
                if (!p.signals.hasLoadMap && !p.signals.hasLootDriver && !p.signals.hasLootWrite && !p.signals.hasShop
                    && !p.signals.hasSave && !p.signals.hasCutscene && !p.signals.hasDialog && !p.signals.hasSpawn
                    && ((p.kind === 'simple' && (p.signals.isExitPreamble || p.signals.hasDebug))
                        || (p.kind === 'branch' && (p.signals.hasExitPrep || p.signals.hasDebug)))) { lo--; continue; }
                break;
            }
            let hi = i;
            if (hi + 1 < subUnits.length && !claimed.has(hi + 1) && subUnits[hi + 1].signals.isReturnOnly) hi++;
            for (let k = lo; k <= hi; k++) claimed.add(k);
            emitExitSection(subUnits.slice(lo, hi + 1), subUnits[i], parentRef, depth);
        }

        for (let i = 0; i < subUnits.length; i++) {
            if (claimed.has(i) || subUnits[i].kind !== 'simple' || !subUnits[i].signals.hasLootDriver) continue;
            let lo = i;
            while (lo > 0 && !claimed.has(lo - 1)) {
                const p = subUnits[lo - 1];
                if (p.kind === 'simple' && (p.signals.hasLootWrite || p.signals.hasObject || p.signals.isGlue || p.signals.hasBranch) && !p.signals.hasLoadMap && !p.signals.hasLootDriver) {
                    lo--; if (p.signals.hasBranch) break; continue;
                }
                break;
            }
            let hi = i;
            while (hi + 1 < subUnits.length && !claimed.has(hi + 1) && (subUnits[hi + 1].signals.isReturnOnly || subUnits[hi + 1].signals.hasBranch || subUnits[hi + 1].signals.cats.has('progress') || subUnits[hi + 1].signals.hasLootWrite)) {
                hi++; if (subUnits[hi].signals.isReturnOnly) break;
            }
            for (let k = lo; k <= hi; k++) claimed.add(k);
            makeDraft('loot', subUnits.slice(lo, hi + 1), KIND_TITLES.loot, 'Loot driver sequence', parentRef, depth);
        }

        const pending: Array<{ u: Unit; kind: SectionKind | 'glue' }> = [];
        const carryGlue: Unit[] = [];
        const takeCarry = (): Unit[] => carryGlue.splice(0, carryGlue.length);
        const isGlueUnit = (u: Unit): boolean => u.signals.isGlue || (u.signals.hasExitPrep && !u.signals.hasLoadMap
            && !u.signals.hasObject && !u.signals.hasSpawn && !u.signals.hasCutscene && !u.signals.hasDialog
            && !u.signals.hasLootWrite && !u.signals.hasShop && !u.signals.hasSave && !u.signals.hasDebug);
        const isInitSceneGlue = (u: Unit): boolean => pending.length > 0 && u.kind === 'simple'
            && !u.signals.isReturnOnly && !u.signals.cats.has('invariant') && !u.signals.cats.has('camera')
            && !u.signals.cats.has('handshake') && !u.signals.cats.has('departure')
            && (u.signals.isGlue || (u.signals.hasFreeze && !u.signals.hasCutscene));
        const flushPending = () => {
            if (initInterior) {
                while (pending.length && pending[pending.length - 1].kind === 'glue'
                    && !pending[pending.length - 1].u.signals.cats.has('flow') && !pending[pending.length - 1].u.signals.hasFreeze) pending.pop();
            }
            if (!pending.length) return;
            if (pending.every((p) => p.kind === 'glue')) {
                if (!initInterior) for (const p of pending) carryGlue.push(p.u);
                pending.length = 0; return;
            }
            const run = [...takeCarry().map((u) => ({ u, kind: 'glue' as const })), ...pending];
            pending.length = 0; emitSimpleRun(run, parentRef, depth);
        };
        const attachCarryTo = (startLine: number): boolean => {
            const d = drafts.find((x) => x.parentRef === parentRef && x.depth === depth && x.startLine === startLine);
            if (!d || !carryGlue.length) return false;
            const glue = takeCarry(), entries = glue.flatMap((u) => u.signals.lineEntries);
            d.startLine = glue[0].startLine; d.lines = range(d.startLine, d.endLine);
            d.addrs = [...new Set([...uniqAddrs(entries), ...d.addrs])]; d.startAddr = d.addrs[0] ?? d.startAddr;
            d.instructionCount += glue.reduce((n, u) => n + u.signals.instructionCount, 0);
            if (d.exitEntries) d.exitEntries = [...entries, ...d.exitEntries];
            return true;
        };

        for (let i = 0; i < subUnits.length; i++) {
            if (claimed.has(i)) { flushPending(); attachCarryTo(subUnits[i].startLine); continue; }
            const u = subUnits[i];
            if (initInterior && isInitSceneGlue(u)) { pending.push({ u, kind: 'glue' }); continue; }
            if (initInterior && (isPureInitBranch(u) || u.signals.isInitCompat)) { flushPending(); continue; }
            if (u.kind === 'simple') { pending.push({ u, kind: isGlueUnit(u) ? 'glue' : dominantKind(u.signals) }); continue; }
            flushPending();
            if (u.signals.hasLoadMap && !u.signals.isDebugBranch) {
                if (u.signals.hasCutscene || u.signals.hasDialog || u.signals.hasLootWrite || u.signals.hasLootDriver) {
                    emitSubUnits(u.children, parentRef, depth, initInterior);
                    if (u.children.length) attachCarryTo(u.children[0].startLine);
                } else {
                    const body = (depth > 0 && u.isElseBranch && u.children.length > 0) ? u.children : [u];
                    emitExitSection([...takeCarry(), ...body], u, parentRef, depth, u.condition);
                }
                continue;
            }
            emitBranchUnit(u, parentRef, depth, takeCarry());
        }
        flushPending();
        if (carryGlue.length && !initInterior && !carryGlue.every((u) => u.signals.isReturnOnly || u.signals.isGlue)) {
            emitSimpleRun(carryGlue.map((u) => ({ u, kind: 'glue' as const })), parentRef, depth);
        }
    };

    let bodyStart = 0;
    let initSec: DraftSection | undefined;
    if (opts.kind === 'enter' && units.length > 0) {
        let endBeforeReturn = units.length - 1;
        while (endBeforeReturn >= 0 && units[endBeforeReturn].signals.isReturnOnly) endBeforeReturn--;
        let initEnd = endBeforeReturn;
        while (initEnd >= 0 && (units[initEnd].kind === 'loop' || units[initEnd].kind === 'thread' || isLoopWrap(units[initEnd]))) initEnd--;
        if (initEnd === endBeforeReturn) initEnd = units.length - 1;
        const initSlice = units.slice(0, initEnd + 1);
        const hasRealInit = initSlice.some((u) =>
            u.signals.cats.has('invariant') || u.signals.cats.has('camera') || u.signals.cats.has('handshake')
            || u.signals.cats.has('departure') || isPureInitBranch(u) || u.signals.hasDebug
            || u.signals.hasObject || u.signals.hasSpawn || u.signals.isArrivalBranch);
        if (hasRealInit) {
            initSec = makeDraft('room_init', initSlice, 'Room initialization', 'Room setup, camera bounds, entry handshakes, and cross-act invariants', undefined, 0);
            emitSubUnits(initSlice, initSec.ref, 1, true);
            bodyStart = initEnd + 1;
        }
    }
    if (bodyStart < units.length) emitSubUnits(units.slice(bodyStart), undefined, 0, false);

    drafts = coalesceSiblings(drafts, collectCodeLines(units));
    if (initSec) {
        const contains: SectionKind[] = [];
        for (const d of drafts) if (d.parentRef === initSec.ref && !contains.includes(d.kind)) contains.push(d.kind);
        const inv = opts.enterAudit?.invariants;
        initSec.init = {
            checksInAnimation: opts.enterAudit?.checksInAnimation ?? false,
            checksChangeMusic: opts.enterAudit?.checksChangeMusic ?? false,
            selectorsRead: opts.enterAudit?.selectorsRead ?? [],
            missingInvariants: inv ? [!inv.setsDogBreed ? 'dog' : '', !inv.setsCurrency ? 'currency' : '', !inv.setsPacified ? 'pacified' : '', !inv.setsMapPalette ? 'palette' : '', !inv.setsMusicVolume ? 'vol' : ''].filter(Boolean) : [],
            contains,
        };
    }

    const idByRef = new Map<number, number>(), childrenByRef = new Map<number, DraftSection[]>();
    drafts.forEach((d, idx) => {
        idByRef.set(d.ref, idx);
        if (d.parentRef !== undefined) (childrenByRef.get(d.parentRef) ?? (() => { const l: DraftSection[] = []; childrenByRef.set(d.parentRef!, l); return l; })()).push(d);
    });

    return drafts.map((d) => {
        const directChildren = childrenByRef.get(d.ref) ?? [];
        const childLineSet = new Set<number>(), childAddrs = new Set<number>();
        for (const c of directChildren) {
            for (const l of c.lines) childLineSet.add(l);
            for (const a of c.addrs) childAddrs.add(a);
        }
        const ownLines = d.lines.filter((l) => !childLineSet.has(l));
        const ownAddrs = d.addrs.filter((a) => !childAddrs.has(a));
        const ownInstructionCount = Math.max(0, d.instructionCount - directChildren.reduce((n, c) => n + c.instructionCount, 0));
        const nestedIds = directChildren.map((c) => idByRef.get(c.ref)!);
        const exit = d.kind === 'exit_room' ? buildExitMeta(d.exitRaw, computeExitLogic(d.exitEntries ?? [], childLineSet, nestedIds), d.exitFallback) : undefined;
        return {
            id: idByRef.get(d.ref)!,
            ...(d.parentRef !== undefined ? { parentId: idByRef.get(d.parentRef)! } : {}),
            depth: d.depth, kind: d.kind, title: d.title, summary: d.summary,
            ...(d.condition ? { condition: d.condition } : {}),
            startLine: d.startLine, endLine: d.endLine, lines: d.lines, ownLines,
            startAddr: d.startAddr, endAddr: d.endAddr, addrs: d.addrs, ownAddrs,
            instructionCount: d.instructionCount, ownInstructionCount,
            ...(exit ? { exit } : {}), ...(d.init ? { init: d.init } : {}),
        };
    });
}

/** Return all sections covering `lineIndex`, ordered outermost-first. */
export function sectionsAtLine(sections: readonly ScriptSection[], lineIndex: number): ScriptSection[] {
    return sections.filter((s) => s.lines.includes(lineIndex)).sort((a, b) => a.depth - b.depth || a.id - b.id);
}

/** Segment a merged script listing into non-exclusive semantic blocks. */
export function segmentMergedScript(rom: ScriptRom, merged: MergedScript, opts: SegmentOptions): ScriptSection[] {
    const names = opts.names ?? defaultClassifyNames();
    const addrs = merged.lines.filter((l) => !l.note && !l.brace && l.addressSnes >= 0).map((l) => l.addressSnes);
    const usageMap = classifyScriptLines(rom, addrs, { ...opts, names });
    const units = buildMergedUnits(rom, merged.lines, merged.blocks, usageMap, { ...opts, names }, INIT_COND_RE);
    return segmentTree(units, { ...opts, names });
}

/** Segment a flat instruction array (ROM-free for unit tests and unmerged row views). */
export function segmentInstructions(instructions: Instruction[], opts: SegmentOptions): ScriptSection[] {
    const names = opts.names ?? defaultClassifyNames();
    const phaseByAddr = new Map<number, DecomposedExit['linePhases'][number]>();
    for (const ex of opts.exitPaths ?? []) for (const lp of ex.linePhases) phaseByAddr.set(lp.addr, lp);
    const units: Unit[] = instructions.map((ins, i) => {
        let u = classifyInstruction(ins, { ...opts, names });
        const lp = phaseByAddr.get(ins.address);
        if (lp && lp.phase !== 'source_preamble') {
            const cat: LineCategory = lp.phase === 'unknown_pre_op' ? 'unknown_pre_op' : lp.phase === 'destination_prep' ? 'destination_prep' : lp.phase === 'departure' ? 'departure' : u.category;
            u = { ...u, category: cat, doorPhase: lp.phase, detail: lp.detail };
        } else if (lp) u = { ...u, doorPhase: 'source_preamble' };
        const entry: ExitLineEntry = { line: i, addr: ins.address, category: u.category, doorPhase: u.doorPhase, isLoadMap: isLoadMapLine(u, ins.opcode), isReturn: ins.opcode === 0x00 };
        return { kind: 'simple', startLine: i, endLine: i, signals: computeSignals([u], [entry], 1, [ins.opcode], u.category === 'debug'), children: [] };
    });
    return segmentTree(units, { ...opts, names });
}
