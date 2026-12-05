// Ownership: non-exclusive, hierarchical block segmentation for Secret of Evermore scripts.
// Produces high-level semantic blocks (`room_init`, `enter`, `exit_room`, `boss`, `cutscene`,
// `dialog`, `loot`, `shop`, `save_point`, `debug`, `loop`) while keeping door-randomizer exit-line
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

export type SectionKind = 'room_init' | 'enter' | 'exit_room' | 'boss' | 'cutscene' | 'dialog' | 'loot' | 'shop' | 'save_point' | 'debug' | 'loop';
export interface ScriptSection {
    id: number; parentId?: number; depth: number; kind: SectionKind; title: string; summary: string; condition?: string;
    startLine: number; endLine: number; lines: number[]; ownLines: number[];
    startAddr: number; endAddr: number; addrs: number[]; ownAddrs: number[];
    instructionCount: number; ownInstructionCount: number; exit?: ExitSectionMeta;
    init?: { checksInAnimation: boolean; checksChangeMusic: boolean; selectorsRead: string[]; missingInvariants: string[]; contains: SectionKind[]; };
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
    room_init: 'Room initialization', enter: 'Room arrival', exit_room: 'Exit room', boss: 'Boss script',
    cutscene: 'Cutscene', dialog: 'Dialog', loot: 'Loot',
    shop: 'Shop / trade', save_point: 'Save point', debug: 'Debug', loop: 'Loop',
};

const range = (lo: number, hi: number): number[] => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
const hasCodeBetween = (codeLines: ReadonlySet<number>, lo: number, hi: number): boolean => { for (let l = lo + 1; l < hi; l++) if (codeLines.has(l)) return true; return false; };

function dominantKind(s: Signals): SectionKind | null {
    if (s.isDebugBranch) return 'debug';
    if (s.hasLoadMap) return 'exit_room';
    if (s.isArrivalBranch) return 'enter';
    if (s.hasLootDriver || s.hasLootWrite) return 'loot';
    if (s.hasShop) return 'shop';
    if (s.hasSave) return 'save_point';
    if (s.hasBoss) return 'boss';
    if (s.hasSpawn) return 'cutscene';
    if (s.hasCutscene) return 'cutscene';
    if (s.hasDialog) return 'dialog';
    if (s.hasDebug) return 'debug';
    return null;
}

const isLoopWrap = (u: Unit): boolean => u.kind === 'branch' && u.children.some((c) => c.kind === 'loop') && u.children.every((c) => c.kind === 'loop' || c.signals.isGlue || c.signals.isReturnOnly);
const isMajorNonExitUnit = (u: Unit): boolean => { const s = u.signals; return s.hasDebug || s.hasBoss || s.hasCutscene || s.hasDialog || s.hasLootDriver || s.hasLootWrite || s.hasShop || s.hasSave; };
const isExitLogicUnit = (u: Unit): boolean => {
    const s = u.signals;
    if (s.hasLoadMap || s.isReturnOnly) return true;
    if (s.hasObject || s.hasUnknownPreOp || s.hasDebug || s.hasCutscene || s.hasDialog || s.hasSpawn || s.hasLootWrite || s.hasBoss) return false;
    return s.hasExitPrep || s.cats.has('destination_prep');
};

function mergeableKind(a: SectionKind, b: SectionKind): SectionKind | null {
    if ((a === 'cutscene' || a === 'dialog') && (b === 'cutscene' || b === 'dialog')) return (a === 'cutscene' || b === 'cutscene') ? 'cutscene' : 'dialog';
    return (a === b && (a === 'debug' || a === 'boss' || a === 'room_init')) ? a : null;
}

function coalesceSiblings(drafts: DraftSection[], codeLines: ReadonlySet<number>): DraftSection[] {
    const sorted = [...drafts].sort((a, b) => a.startLine - b.startLine || a.depth - b.depth || b.endLine - a.endLine);
    const out: DraftSection[] = [], lastByScope = new Map<string, DraftSection>();
    for (const d of sorted) {
        const key = `${d.parentRef ?? 'root'}:${d.depth}`, prev = lastByScope.get(key);
        const merged = prev ? mergeableKind(prev.kind, d.kind) : null;
        const condOk = prev !== undefined && (!prev.condition || !d.condition || prev.condition === d.condition);
        if (prev && merged && condOk && !hasCodeBetween(codeLines, prev.endLine, d.startLine) && !out.some((o) => o !== prev && o.startLine > prev.endLine && o.startLine < d.startLine)) {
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
    const codeLines = collectCodeLines(units);
    const exitByAddr = new Map<number, DecomposedExit>();
    for (const ex of opts.exitPaths ?? []) exitByAddr.set(ex.changeMapAt, ex);
    let nextRef = 0;

    type PendingItem = { u: Unit; kind: SectionKind | 'glue' | null };
    const makeDraft = (kind: SectionKind, slice: Unit[], title: string, summary: string, parentRef: number | undefined, depth: number, condition?: string): DraftSection => {
        const entries = slice.flatMap((u) => u.signals.lineEntries), addrs = uniqAddrs(entries);
        const startLine = slice[0].startLine, endLine = slice[slice.length - 1].endLine;
        const d: DraftSection = {
            ref: nextRef++, ...(parentRef !== undefined ? { parentRef } : {}), depth, kind, title, summary, ...(condition ? { condition } : {}),
            startLine, endLine, lines: range(startLine, endLine), startAddr: addrs[0] ?? 0, endAddr: addrs[addrs.length - 1] ?? 0, addrs,
            instructionCount: slice.reduce((n, u) => n + u.signals.instructionCount, 0),
        };
        drafts.push(d);
        return d;
    };

    const emitSimpleRun = (items: PendingItem[], parentRef: number | undefined, depth: number): void => {
        if (!items.length) return;
        let prev: SectionKind | null = (items.find((p) => p.kind !== 'glue')?.kind as SectionKind | null | undefined) ?? null;
        const resolved = items.map((p) => (p.kind === 'glue' ? prev : (prev = p.kind)));
        if (resolved.includes('cutscene')) for (let i = 0; i < resolved.length; i++) if (resolved[i] === 'dialog') resolved[i] = 'cutscene';
        for (let i = 0; i < items.length;) {
            const k = resolved[i];
            let j = i + 1;
            while (j < items.length && resolved[j] === k) j++;
            if (k !== null) {
                const run = items.slice(i, j).map((p) => p.u);
                if (!(run.every((u) => u.signals.isReturnOnly) && drafts.length > 0)) {
                    makeDraft(k, run, KIND_TITLES[k], `${run.reduce((n, u) => n + u.signals.instructionCount, 0)} instruction(s)`, parentRef, depth);
                }
            }
            i = j;
        }
    };

    const emitBranchUnit = (u: Unit, parentRef: number | undefined, depth: number, prefix: Unit[] = [], kindOverride?: SectionKind): void => {
        const dom = kindOverride ?? dominantKind(u.signals), lw = isLoopWrap(u), isLoop = u.kind === 'loop' || lw;
        if (!isLoop && !dom) {
            if ((u.kind === 'branch' || u.kind === 'thread') && u.signals.hasLoop) emitSubUnits(u.children, parentRef, depth);
            return;
        }
        const k: SectionKind = isLoop ? 'loop' : dom!;
        const title = isLoop ? (dom ? `Loop · ${KIND_TITLES[dom].toLowerCase()}` : KIND_TITLES.loop)
            : u.kind === 'thread' ? `Thread · ${KIND_TITLES[dom!].toLowerCase()}` : KIND_TITLES[k];
        const body = (u.isElseBranch && u.children.length > 0) ? u.children : [u];
        makeDraft(k, [...prefix, ...body], title, u.condition ? `Branch (${u.condition})` : `${KIND_TITLES[k]} block`, parentRef, depth, u.condition);
    };

    const emitRuns = (slice: Unit[], parentRef: number | undefined, depth: number, treatFreezeAsGlue: boolean): void => {
        const pending: PendingItem[] = [];
        const flush = () => { emitSimpleRun(pending, parentRef, depth); pending.length = 0; };
        for (const u of slice) {
            if (u.kind === 'simple') {
                const s = u.signals;
                pending.push({ u, kind: s.isGlue || (treatFreezeAsGlue && s.hasFreeze && !s.hasCutscene) ? 'glue' : dominantKind(s) });
            } else { flush(); emitBranchUnit(u, parentRef, depth); }
        }
        flush();
    };

    const emitExitSection = (slice: Unit[], anchor: Unit, parentRef: number | undefined, depth: number, condition?: string): void => {
        const ex = anchor.signals.exitTargetAddr !== undefined ? exitByAddr.get(anchor.signals.exitTargetAddr) : undefined;
        const sec = makeDraft(
            'exit_room', slice, ex ? `Exit room → ${ex.targetMapName} (${ex.tileX}, ${ex.tileY})` : 'Exit room',
            ex ? (ex.splitClean ? 'Clean transition split' : `${ex.unknownPreOps.length} unknown pre-op(s)`) : 'Map transition sequence',
            parentRef, depth, condition,
        );
        sec.exitRaw = ex; sec.exitFallback = anchor.signals.exitFallback; sec.exitEntries = slice.flatMap((u) => u.signals.lineEntries);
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

    const isSubInit = (u: Unit): boolean => opts.kind === 'enter' && u.signals.isInitCompat && !u.signals.isDebugBranch && !u.signals.isArrivalBranch
        && u.kind !== 'loop' && u.kind !== 'thread' && !u.signals.hasLoop
        && (u.signals.cats.has('camera') || u.signals.cats.has('invariant') || u.signals.cats.has('handshake')
            || (u.kind === 'branch' && !!u.condition && INIT_COND_RE.test(u.condition)));

    function emitSubUnits(subUnits: Unit[], parentRef: number | undefined, depth: number): void {
        const claimed = new Set<number>();
        for (let i = 0; i < subUnits.length; i++) {
            if (claimed.has(i) || subUnits[i].kind !== 'simple' || !subUnits[i].signals.hasLoadMap) continue;
            let lo = i;
            while (lo > 0 && !claimed.has(lo - 1)) {
                const p = subUnits[lo - 1];
                if (!p.signals.hasLoadMap && !p.signals.hasLootDriver && !p.signals.hasLootWrite && !p.signals.hasShop
                    && !p.signals.hasSave && !p.signals.hasCutscene && !p.signals.hasDialog && !p.signals.hasSpawn && !p.signals.hasBoss
                    && p.signals.isExitPrepOnly) { lo--; continue; }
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

        const pending: PendingItem[] = [];
        const carryGlue: Unit[] = [];
        const takeCarry = (): Unit[] => carryGlue.splice(0, carryGlue.length);
        const isGlueUnit = (u: Unit): boolean => {
            const s = u.signals;
            if (s.isGlue || (s.hasFreeze && !s.hasCutscene)) return true;
            if (s.hasLoadMap || s.hasBoss || s.hasLoop || s.hasDebug || s.hasObject || s.hasSpawn
                || s.hasCutscene || s.hasDialog || s.hasLootWrite || s.hasShop || s.hasSave || s.hasBranch) return false;
            return s.hasExitPrep || [...s.cats].every((c) => c === 'flow' || c === 'temp' || c === 'audio' || c === 'other');
        };
        const flushPending = () => {
            if (!pending.length) return;
            if (pending.every((p) => p.kind === 'glue')) {
                const glue = pending.map((p) => p.u), prev = [...drafts].reverse().find((x) => x.parentRef === parentRef && x.depth === depth);
                if (opts.kind === 'enter' && prev?.kind === 'room_init' && !carryGlue.length && !glue.some((u) => u.signals.hasExitPrep) && !hasCodeBetween(codeLines, prev.endLine, glue[0].startLine)) {
                    const entries = glue.flatMap((u) => u.signals.lineEntries);
                    prev.endLine = Math.max(prev.endLine, glue[glue.length - 1].endLine); prev.lines = range(prev.startLine, prev.endLine);
                    prev.addrs = [...new Set([...prev.addrs, ...uniqAddrs(entries)])]; prev.endAddr = prev.addrs[prev.addrs.length - 1] ?? prev.endAddr;
                    prev.instructionCount += glue.reduce((n, u) => n + u.signals.instructionCount, 0); prev.summary = `${prev.instructionCount} instruction(s)`;
                } else for (const u of glue) carryGlue.push(u);
                pending.length = 0; return;
            }
            const run = [...takeCarry().map((u) => ({ u, kind: 'glue' as const })), ...pending];
            pending.length = 0; emitSimpleRun(run, parentRef, depth);
        };
        const attachCarryTo = (startLine: number): boolean => {
            const d = drafts.find((x) => x.parentRef === parentRef && x.depth === depth && x.startLine === startLine);
            if (!d || !carryGlue.length) return false;
            if (d.kind === 'exit_room' && !carryGlue.every((u) => u.signals.isExitPrepOnly)) return false;
            const glue = takeCarry(), entries = glue.flatMap((u) => u.signals.lineEntries);
            d.startLine = glue[0].startLine; d.lines = range(d.startLine, d.endLine);
            d.addrs = [...new Set([...uniqAddrs(entries), ...d.addrs])]; d.startAddr = d.addrs[0] ?? d.startAddr;
            d.instructionCount += glue.reduce((n, u) => n + u.signals.instructionCount, 0);
            if (d.exitEntries) d.exitEntries = [...entries, ...d.exitEntries];
            return true;
        };

        for (let i = 0; i < subUnits.length; i++) {
            if (claimed.has(i)) { flushPending(); attachCarryTo(subUnits[i].startLine); carryGlue.length = 0; continue; }
            const u = subUnits[i];
            if (u.kind === 'simple') { pending.push({ u, kind: isGlueUnit(u) ? 'glue' : isSubInit(u) ? 'room_init' : dominantKind(u.signals) }); continue; }
            flushPending();
            if (u.signals.hasLoadMap && !u.signals.isDebugBranch) {
                const s = u.signals;
                if (s.hasCutscene || s.hasDialog || s.hasLootWrite || s.hasLootDriver || s.hasObject || s.hasSpawn || s.hasUnknownPreOp || s.hasBoss || s.hasLoop) {
                    emitSubUnits(u.children, parentRef, depth);
                    if (u.children.length) attachCarryTo(u.children[0].startLine); carryGlue.length = 0;
                } else {
                    const body = (u.isElseBranch && u.children.length > 0) ? u.children : [u];
                    const carry = carryGlue.every((c) => c.signals.isExitPrepOnly) ? takeCarry() : [];
                    emitExitSection([...carry, ...body], u, parentRef, depth, u.condition);
                }
                continue;
            }
            emitBranchUnit(u, parentRef, depth, takeCarry(), isSubInit(u) ? 'room_init' : undefined);
        }
        flushPending();
    }

    let initSec: DraftSection | undefined;
    if (opts.kind === 'enter' && units.length > 0) {
        const isInitUnit = (u: Unit): boolean =>
            (u.signals.isInitCompat && u.kind !== 'loop' && u.kind !== 'thread' && !isLoopWrap(u) && !u.signals.hasLoop && !u.signals.hasBoss)
            || u.signals.isDebugBranch;
        const isSoftBridge = (u: Unit): boolean => u.kind === 'simple' && !u.signals.isReturnOnly
            && (u.signals.isGlue || (u.signals.hasFreeze && !u.signals.hasCutscene))
            && !u.signals.cats.has('invariant') && !u.signals.cats.has('camera')
            && !u.signals.cats.has('handshake') && !u.signals.cats.has('departure')
            && !u.signals.hasObject && !u.signals.hasSpawn;
        const nextNonInitIdx = (start: number): number => {
            let k = start;
            while (k < units.length && isSoftBridge(units[k])) k++;
            return k;
        };
        for (let i = 0; i < units.length;) {
            if (isInitUnit(units[i])) {
                let j = i + 1;
                while (j < units.length && isInitUnit(units[j])) j++;
                const run = units.slice(i, j);
                if (!run.every((u) => u.signals.isReturnOnly)) {
                    const sec = makeDraft('room_init', run, 'Room initialization', 'Room setup, camera bounds, entry handshakes, and cross-act invariants', undefined, 0);
                    if (!initSec) initSec = sec;
                    for (const u of run) if (u.signals.isDebugBranch) emitBranchUnit(u, sec.ref, 1);
                }
                i = j;
            } else {
                let j = i + 1;
                while (j < units.length) {
                    if (!isInitUnit(units[j])) { j++; continue; }
                    const k = nextNonInitIdx(j);
                    if (k > j && k < units.length && !isInitUnit(units[k])) { j = k; continue; }
                    break;
                }
                emitSubUnits(units.slice(i, j), undefined, 0);
                i = j;
            }
        }
    } else if (units.length > 0) {
        emitSubUnits(units, undefined, 0);
    }

    drafts = coalesceSiblings(drafts, codeLines);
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
        for (const c of directChildren) { for (const l of c.lines) childLineSet.add(l); for (const a of c.addrs) childAddrs.add(a); }
        const ownLines = d.lines.filter((l) => !childLineSet.has(l)), ownAddrs = d.addrs.filter((a) => !childAddrs.has(a));
        const ownInstructionCount = Math.max(0, d.instructionCount - directChildren.reduce((n, c) => n + c.instructionCount, 0));
        const exit = d.kind === 'exit_room' ? buildExitMeta(d.exitRaw, computeExitLogic(d.exitEntries ?? [], childLineSet, directChildren.map((c) => idByRef.get(c.ref)!)), d.exitFallback) : undefined;
        return {
            id: idByRef.get(d.ref)!, ...(d.parentRef !== undefined ? { parentId: idByRef.get(d.parentRef)! } : {}),
            depth: d.depth, kind: d.kind, title: d.title, summary: d.summary, ...(d.condition ? { condition: d.condition } : {}),
            startLine: d.startLine, endLine: d.endLine, lines: d.lines, ownLines, startAddr: d.startAddr, endAddr: d.endAddr, addrs: d.addrs, ownAddrs,
            instructionCount: d.instructionCount, ownInstructionCount, ...(exit ? { exit } : {}), ...(d.init ? { init: d.init } : {}),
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
