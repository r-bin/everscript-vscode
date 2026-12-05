// Ownership: structural unit builder (simple instructions, calls, branches, loops, threads)
// and signal aggregation over merged listings and instruction arrays. Pure; zero cycle with blocks.ts.

import { Instruction, Names, ScriptRom, decodeAt } from '../script-vm';
import type { ScriptKind } from './classify';
import type { ExitLineEntry } from './exit-blocks';
import { classifyInstruction, type LineCategory, type LineUsage } from './line-usage';
import type { MergedLine, MergedScript } from './merged';
import type { DecomposedExit, TransitionGlobalInfo } from './transition-audit';

export interface Signals {
    cats: Set<LineCategory>; addrs: number[]; lineEntries: ExitLineEntry[]; instructionCount: number;
    hasLoadMap: boolean; hasLootDriver: boolean; hasLootWrite: boolean; hasSpawn: boolean;
    hasCutscene: boolean; hasFreeze: boolean; hasDialog: boolean; hasObject: boolean;
    hasShop: boolean; hasSave: boolean; hasBoss: boolean; hasLoop: boolean;
    hasDebug: boolean; isDebugBranch: boolean; isArrivalBranch: boolean;
    hasExitPrep: boolean; hasUnknownPreOp: boolean; hasBranch: boolean;
    isReturnOnly: boolean; isExitPreamble: boolean; isExitPrepOnly: boolean; isInitCompat: boolean; isGlue: boolean;
    exitTargetAddr?: number; exitFallback?: { targetMap?: number; tileX?: number; tileY?: number };
}

export interface Unit {
    kind: 'simple' | 'branch' | 'loop' | 'thread';
    startLine: number; endLine: number; condition?: string; isElseBranch?: boolean; signals: Signals; children: Unit[];
}

export interface UnitOptions {
    kind: ScriptKind; globals?: Map<number, TransitionGlobalInfo>;
    exitPaths?: readonly DecomposedExit[]; names: Names;
}

const ARRIVAL_COND_RE = /\b(WW_LANDING_|WINDWALKER_LOCATION|DOORWAY_ARRIVAL|CASTLE_DOORWAY_ARRIVAL|DUCT_EXIT_ARRIVAL|HUT_HOUSE_TO_ENTER|CAVE_ENTRANCE|CAVE_EXIT|PIPE_DEST|DUCT_SECTOR|DUCT_ENTRANCE_SECTOR|PYRAMID_ENTRANCE_SECTOR|WARP_RETURN)\b/;

const NON_STANDALONE_SCENE_OPCODES = new Set([0x2A, 0x2B, 0x2C, 0x2D, 0x99, 0xBC, 0xBD, 0xBE, 0xBF, 0xC0, 0xC1]);
const GLUE_CATS = new Set<LineCategory>(['flow', 'temp', 'audio']);
const COND_HEAD_RE = /^(?:\} else )?(?:if|while) \((.*)\) \{$/;

export const isLoadMapLine = (u: LineUsage, op: number): boolean =>
    op === 0x22 || op === 0x21 || (u.category === 'destination_prep' && u.label === 'load map');

export function uniqAddrs(entries: readonly ExitLineEntry[], exclude?: ReadonlySet<number>): number[] {
    const out: number[] = [], seen = new Set<number>();
    for (const e of entries) {
        if (e.foldedBody || e.addr <= 0 || (exclude && exclude.has(e.line)) || seen.has(e.addr)) continue;
        seen.add(e.addr);
        out.push(e.addr);
    }
    return out;
}

export function computeSignals(
    usages: LineUsage[], lineEntries: ExitLineEntry[], directCount: number, opcodes: number[], isDebugHead = false,
): Signals {
    const cats = new Set<LineCategory>(usages.map((u) => u.category));
    const hasLoadMap = usages.some((u, i) => isLoadMapLine(u, opcodes[i]));
    const hasLootDriver = usages.some((u) => u.category === 'loot' && (u.label === 'sniff' || u.label === 'loot') && u.detail.startsWith('Calls '));
    const hasLootWrite = cats.has('loot'), hasSpawn = cats.has('spawn'), hasDialog = cats.has('dialog');
    const hasCutscene = usages.some((u, i) => u.category === 'scene' && !NON_STANDALONE_SCENE_OPCODES.has(opcodes[i]));
    const hasFreeze = usages.some((u, i) => u.category === 'scene' && NON_STANDALONE_SCENE_OPCODES.has(opcodes[i]));
    const hasObject = cats.has('object'), hasShop = cats.has('shop'), hasSave = cats.has('save'), hasBoss = cats.has('boss');
    const hasDebug = isDebugHead || cats.has('debug');
    const hasExitPrep = cats.has('departure') || cats.has('destination_prep') || cats.has('handshake');
    const hasUnknownPreOp = cats.has('unknown_pre_op') || usages.some((u) => u.doorPhase === 'unknown_pre_op');
    const hasBranch = cats.has('guard');
    const isReturnOnly = opcodes.length > 0 && opcodes.every((op) => op === 0x00);
    const blocked = hasSpawn || hasCutscene || hasDialog || hasLootWrite || hasShop || hasSave || hasLoadMap || hasBoss;
    const addrs = uniqAddrs(lineEntries);
    const loadEntry = hasLoadMap ? lineEntries.find((_, i) => i < opcodes.length && isLoadMapLine(usages[i], opcodes[i])) : undefined;
    return {
        cats, addrs, lineEntries, instructionCount: directCount, hasLoadMap, hasLootDriver, hasLootWrite,
        hasSpawn, hasCutscene, hasFreeze, hasDialog, hasObject, hasShop, hasSave, hasBoss, hasLoop: false,
        hasDebug, isDebugBranch: isDebugHead, isArrivalBranch: false,
        hasExitPrep, hasUnknownPreOp, hasBranch, isReturnOnly,
        isExitPreamble: !blocked && (hasExitPrep || hasUnknownPreOp || usages.some((u) => u.doorPhase === 'source_preamble')
            || hasObject || hasFreeze || cats.has('audio') || cats.has('flow') || cats.has('temp')),
        isExitPrepOnly: !blocked && !hasObject && !hasDebug && !hasUnknownPreOp && !hasFreeze && !cats.has('progress')
            && (hasExitPrep || cats.has('destination_prep')),
        isInitCompat: !hasLoadMap && !hasCutscene && !hasDialog && !hasLootWrite && !hasLootDriver && !hasShop && !hasSave && !hasDebug && !hasBoss,
        isGlue: !blocked && !hasObject && !hasDebug && !hasExitPrep && !hasUnknownPreOp && !hasBranch && !hasFreeze
            && [...cats].every((c) => GLUE_CATS.has(c) || c === 'other'),
        exitTargetAddr: loadEntry?.addr ?? (hasLoadMap ? addrs[addrs.length - 1] : undefined),
    };
}

function mergeSignals(children: Unit[], directCount: number, headEntry?: ExitLineEntry, isDebugHead = false, isArrivalHead = false): Signals {
    const cats = new Set<LineCategory>();
    const lineEntries: ExitLineEntry[] = headEntry ? [headEntry] : [];
    if (headEntry) cats.add(headEntry.category);
    for (const c of children) {
        for (const k of c.signals.cats) cats.add(k);
        lineEntries.push(...c.signals.lineEntries);
    }
    const has = (fn: (s: Signals) => boolean) => children.some((c) => fn(c.signals));
    const every = (fn: (s: Signals) => boolean) => children.length > 0 && children.every((c) => fn(c.signals));
    const hasDebug = isDebugHead || has((s) => s.hasDebug);
    const hasLoadMap = has((s) => s.hasLoadMap), hasLootDriver = has((s) => s.hasLootDriver), hasLootWrite = has((s) => s.hasLootWrite);
    const hasSpawn = has((s) => s.hasSpawn), hasCutscene = has((s) => s.hasCutscene), hasFreeze = has((s) => s.hasFreeze);
    const hasDialog = has((s) => s.hasDialog), hasObject = has((s) => s.hasObject);
    const hasShop = has((s) => s.hasShop), hasSave = has((s) => s.hasSave), hasBoss = has((s) => s.hasBoss);
    const hasLoop = children.some((c) => c.kind === 'loop' || c.kind === 'thread' || c.signals.hasLoop);
    const hasExitPrep = has((s) => s.hasExitPrep), hasUnknownPreOp = has((s) => s.hasUnknownPreOp);
    const hasBranch = headEntry?.category === 'guard' || has((s) => s.hasBranch);
    const hasArrivalBody = hasObject || hasSpawn || hasCutscene || hasDialog;
    const isArrivalBranch = isArrivalHead && !isDebugHead && !hasLoadMap && hasArrivalBody;
    return {
        cats, addrs: uniqAddrs(lineEntries), lineEntries, instructionCount: directCount,
        hasLoadMap, hasLootDriver, hasLootWrite, hasSpawn, hasCutscene, hasFreeze,
        hasDialog, hasObject, hasShop, hasSave, hasBoss, hasLoop, hasDebug, isDebugBranch: isDebugHead,
        isArrivalBranch, hasExitPrep, hasUnknownPreOp, hasBranch,
        isReturnOnly: !headEntry && every((s) => s.isReturnOnly),
        isExitPreamble: (!headEntry?.category || headEntry.category !== 'scene')
            && every((s) => s.isExitPreamble) && !hasLoadMap && !hasSpawn && !hasCutscene && !hasDialog && !hasLootWrite && !hasShop && !hasSave && !hasBoss && !hasLoop,
        isExitPrepOnly: !isDebugHead && !hasLoadMap && !hasObject && !hasDebug && !hasUnknownPreOp && !hasCutscene && !hasDialog && !hasSpawn
            && !hasLootWrite && !hasShop && !hasSave && !hasFreeze && !hasBoss && !hasLoop && hasExitPrep
            && every((s) => s.isExitPrepOnly || s.isGlue || s.isReturnOnly),
        isInitCompat: !isDebugHead && !isArrivalBranch && !hasLoadMap && !hasCutscene && !hasDialog && !hasLootWrite && !hasLootDriver && !hasShop && !hasSave && !hasDebug && !hasBoss && !hasLoop,
        isGlue: !isDebugHead && !hasObject && !hasDebug && !hasBoss && !hasLoop && every((s) => s.isGlue),
        exitTargetAddr: children.find((c) => c.signals.exitTargetAddr !== undefined)?.signals.exitTargetAddr,
    };
}

export function collectCodeLines(units: readonly Unit[]): Set<number> {
    const out = new Set<number>();
    const walk = (list: readonly Unit[]) => {
        for (const u of list) {
            for (const e of u.signals.lineEntries) if (!e.foldedBody && !e.isReturn && e.addr >= 0) out.add(e.line);
            if (u.children.length) walk(u.children);
        }
    };
    walk(units);
    return out;
}

/** Build a hierarchical tree of structural units from a merged script listing. */
export function buildMergedUnits(
    rom: ScriptRom, lines: MergedLine[], blocks: MergedScript['blocks'],
    usageMap: Map<number, LineUsage>, opts: UnitOptions, initCondRe: RegExp,
): Unit[] {
    const isDescendant = (blockId: number, ancestor: number): boolean => {
        for (let b = blockId; b >= 0; b = blocks[b].parent) if (b === ancestor) return true;
        return false;
    };
    const usageOf = (l: MergedLine): { usage: LineUsage; op: number } => {
        const u = usageMap.get(l.addressSnes);
        if (u) return { usage: u, op: l.opcode };
        if (l.addressSnes < 0) return { usage: { category: 'flow', label: 'flow', detail: l.summary }, op: l.opcode };
        try { const ins = decodeAt(rom, l.addressSnes); return { usage: classifyInstruction(ins, opts), op: ins.opcode }; }
        catch { return { usage: { category: 'other', label: 'other', detail: l.summary }, op: l.opcode }; }
    };
    const parseRange = (lo: number, hi: number, baseBlock: number): Unit[] => {
        const out: Unit[] = [];
        for (let i = lo; i <= hi;) {
            const l = lines[i];
            if (l.brace) { i++; continue; }
            if (l.note) {
                if (l.opens != null && blocks[l.opens]?.kind === 'thread') {
                    const b = blocks[l.opens], end = Math.min(hi, i + b.size), children = parseRange(i + 1, end, b.id);
                    out.push({ kind: 'thread', startLine: i, endLine: end, signals: mergeSignals(children, children.reduce((n, c) => n + c.signals.instructionCount, 0)), children });
                    i = end + 1; continue;
                }
                i++; continue;
            }
            if (l.opens != null && blocks[l.opens]?.kind === 'call') {
                const b = blocks[l.opens], end = Math.min(hi, i + b.size), head = usageOf(l);
                const headEntry: ExitLineEntry = { line: i, addr: l.addressSnes, category: head.usage.category, doorPhase: head.usage.doorPhase, isLoadMap: isLoadMapLine(head.usage, head.op), isReturn: false, foldedBody: false };
                if (b.folded) {
                    const entries: ExitLineEntry[] = [headEntry];
                    for (let j = i + 1; j <= end; j++) {
                        if (!lines[j].note && !lines[j].brace) {
                            entries.push({ line: j, addr: lines[j].addressSnes, category: head.usage.category, doorPhase: head.usage.doorPhase, isLoadMap: false, isReturn: false, foldedBody: true });
                        }
                    }
                    out.push({ kind: 'simple', startLine: i, endLine: end, signals: computeSignals([head.usage], entries, 1, [head.op]), children: [] });
                } else {
                    const children = parseRange(i + 1, end, b.id);
                    const sig = mergeSignals(children, 1 + children.reduce((n, c) => n + c.signals.instructionCount, 0), headEntry);
                    const splitCall = (sig.hasLoadMap && (sig.hasCutscene || sig.hasDialog || sig.hasLootWrite || sig.hasLootDriver || sig.hasObject || sig.hasSpawn || sig.hasBoss)) || sig.hasLoop;
                    out.push({ kind: splitCall ? 'branch' : 'simple', startLine: i, endLine: end, signals: sig, children: splitCall ? children : [] });
                }
                i = end + 1; continue;
            }
            const d = l.indent, isWhile = l.in === baseBlock && /^while \(/.test(l.summary);
            const isIf = l.in === baseBlock && /^(?:\} else )?if \(/.test(l.summary), isElse = l.in === baseBlock && l.summary === '} else {';
            if (isWhile || isIf || isElse) {
                let end = i;
                for (let j = i + 1; j <= hi; j++) {
                    const nxt = lines[j];
                    if (nxt.in !== baseBlock && isDescendant(nxt.in, baseBlock)) { end = j; continue; }
                    if (nxt.indent < d) break;
                    if (nxt.indent === d && nxt.in === baseBlock) {
                        if (isWhile && nxt.brace && nxt.summary === '}') { end = j; break; }
                        if ((isIf || isElse) && (/^\} else\b/.test(nxt.summary) || (nxt.brace && nxt.summary === '}'))) { end = nxt.brace ? j : j - 1; break; }
                        break;
                    }
                    end = j;
                }
                const children = parseRange(i + 1, end, baseBlock), cond = isElse ? 'else' : COND_HEAD_RE.exec(l.summary)?.[1];
                const head = isElse ? { usage: { category: 'flow' as const, label: 'flow', detail: l.summary }, op: l.opcode } : usageOf(l);
                const headEntry: ExitLineEntry | undefined = l.addressSnes >= 0
                    ? { line: i, addr: l.addressSnes, category: head.usage.category, doorPhase: head.usage.doorPhase, isLoadMap: false, isReturn: false }
                    : undefined;
                const isArrivalHead = !isWhile && !isElse && !!cond && ARRIVAL_COND_RE.test(cond);
                const isElseBranch = !isWhile && (isElse || /^\} else if \(/.test(l.summary));
                const sig = mergeSignals(children, 1 + children.reduce((n, c) => n + c.signals.instructionCount, 0), headEntry, head.usage.category === 'debug', isArrivalHead);
                out.push({ kind: isWhile ? 'loop' : 'branch', startLine: i, endLine: end, condition: cond, ...(isElseBranch ? { isElseBranch } : {}), signals: sig, children });
                i = end + 1; continue;
            }
            const { usage, op } = usageOf(l);
            const entry: ExitLineEntry = { line: i, addr: l.addressSnes, category: usage.category, doorPhase: usage.doorPhase, isLoadMap: isLoadMapLine(usage, op), isReturn: op === 0x00 };
            const sig = computeSignals([usage], [entry], 1, [op], usage.category === 'debug');
            if (usage.category === 'guard' && initCondRe.test(l.summary)) sig.isInitCompat = true;
            out.push({ kind: 'simple', startLine: i, endLine: i, signals: sig, children: [] });
            i++;
        }
        return out;
    };
    return parseRange(0, lines.length - 1, -1);
}
