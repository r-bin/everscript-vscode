// Ownership: generic, structural block segmentation for Secret of Evermore scripts.
// Groups contiguous spans, calls, branches, and loops into semantic blocks (`room_init`,
// `exit_room`, `loot`, `spawns`, `cutscene`, `dialog`, `objects`, `shop`, `save_point`,
// `loop`, `guard`, `state`) rather than annotating line by line. Pure.

import { Instruction, Names, ScriptRom, decodeAt } from '../script-vm';
import { defaultClassifyNames, type ScriptKind } from './classify';
import { classifyInstruction, classifyScriptLines, type LineCategory, type LineUsage } from './line-usage';
import type { MergedLine, MergedScript } from './merged';
import type { DecomposedExit, EnterInvariantAudit, TransitionGlobalInfo } from './transition-audit';

export type SectionKind =
    | 'room_init' | 'exit_room' | 'loot' | 'spawns' | 'cutscene' | 'dialog'
    | 'objects' | 'shop' | 'save_point' | 'loop' | 'guard' | 'state';

export interface ScriptSection {
    id: number; kind: SectionKind; title: string; summary: string; condition?: string;
    startLine: number; endLine: number; startAddr: number; endAddr: number; instructionCount: number;
    exit?: {
        targetMap: number; targetName: string; tileX: number; tileY: number;
        enterDirection: number | null; selectorWrites: string[];
        splitClean: boolean; unknownPreOps: string[]; unknownAddrs: number[];
    };
    init?: { checksInAnimation: boolean; checksChangeMusic: boolean; selectorsRead: string[]; missingInvariants: string[] };
}

export interface SegmentOptions {
    kind: ScriptKind; globals?: Map<number, TransitionGlobalInfo>;
    exitPaths?: readonly DecomposedExit[]; enterAudit?: EnterInvariantAudit; names?: Names;
}

interface Signals {
    cats: Set<LineCategory>; addrs: number[]; instructionCount: number;
    hasLoadMap: boolean; hasLootDriver: boolean; hasLootWrite: boolean; hasSpawn: boolean;
    hasCutscene: boolean; hasDialog: boolean; hasObject: boolean; hasShop: boolean; hasSave: boolean;
    hasExitPrep: boolean; hasUnknownPreOp: boolean; hasBranch: boolean;
    isReturnOnly: boolean; isExitPreamble: boolean; isInitCompat: boolean; isGlue: boolean;
    exitTargetAddr?: number;
}

interface Unit {
    kind: 'simple' | 'branch' | 'loop' | 'thread';
    startLine: number; endLine: number; condition?: string; signals: Signals; children: Unit[];
}

const GLUE_CATS = new Set<LineCategory>(['flow', 'temp', 'audio']);
const INIT_CATS = new Set<LineCategory>(['invariant', 'camera', 'handshake', 'departure', 'audio', 'flow', 'temp']);
const INIT_COND_RE = /\b(IN_ANIMATION|CHANGE_MUSIC|DEBUG|DOORWAY_ARRIVAL|CASTLE_DOORWAY_ARRIVAL|LOAD_EAST_CASTLE|DUCT_EXIT_ARRIVAL|HUT_HOUSE_TO_ENTER|CAVE_ENTRANCE|CAVE_EXIT|PYRAMID_|PIPE_DEST|DUCT_SECTOR|WARP_RETURN)\b/;
const COND_HEAD_RE = /^(?:\} else )?(?:if|while) \((.*)\) \{$/;

function computeSignals(usages: LineUsage[], addrs: number[], directCount: number, opcodes: number[]): Signals {
    const cats = new Set<LineCategory>(usages.map((u) => u.category));
    const hasLoadMap = usages.some((u, i) => opcodes[i] === 0x22 || opcodes[i] === 0x21 || opcodes[i] === 0x99 || (u.category === 'destination_prep' && u.label === 'load map'));
    const hasLootDriver = usages.some((u) => u.category === 'loot' && (u.label === 'sniff' || u.label === 'loot') && u.detail.startsWith('Calls '));
    const hasLootWrite = cats.has('loot'), hasSpawn = cats.has('spawn'), hasCutscene = cats.has('scene'), hasDialog = cats.has('dialog');
    const hasObject = cats.has('object'), hasShop = cats.has('shop'), hasSave = cats.has('save');
    const hasExitPrep = cats.has('departure') || cats.has('destination_prep') || cats.has('handshake');
    const hasUnknownPreOp = cats.has('unknown_pre_op'), hasBranch = cats.has('guard');
    const isReturnOnly = opcodes.length > 0 && opcodes.every((op) => op === 0x00);
    const blocked = hasSpawn || hasCutscene || hasDialog || hasLootWrite || hasShop || hasSave || hasLoadMap;
    return {
        cats, addrs, instructionCount: directCount, hasLoadMap, hasLootDriver, hasLootWrite,
        hasSpawn, hasCutscene, hasDialog, hasObject, hasShop, hasSave, hasExitPrep, hasUnknownPreOp, hasBranch, isReturnOnly,
        isExitPreamble: !blocked && (hasExitPrep || hasUnknownPreOp || usages.some((u) => u.doorPhase === 'source_preamble') || hasObject || cats.has('audio') || cats.has('flow') || cats.has('temp')),
        isInitCompat: !hasLoadMap && !hasSpawn && !hasCutscene && !hasDialog && !hasLootWrite && !hasShop && !hasSave && usages.every((u) => INIT_CATS.has(u.category) || u.category === 'other' || u.category === 'progress'),
        isGlue: !blocked && !hasObject && !hasExitPrep && !hasUnknownPreOp && !hasBranch && [...cats].every((c) => GLUE_CATS.has(c) || c === 'other'),
        exitTargetAddr: hasLoadMap ? addrs.find((_, i) => opcodes[i] === 0x22 || opcodes[i] === 0x21 || opcodes[i] === 0x99) ?? addrs[addrs.length - 1] : undefined,
    };
}

function mergeSignals(children: Unit[], directCount: number): Signals {
    const cats = new Set<LineCategory>(), addrs: number[] = [];
    for (const c of children) { for (const k of c.signals.cats) cats.add(k); addrs.push(...c.signals.addrs); }
    const has = (fn: (s: Signals) => boolean) => children.some((c) => fn(c.signals));
    const every = (fn: (s: Signals) => boolean) => children.length > 0 && children.every((c) => fn(c.signals));
    return {
        cats, addrs, instructionCount: directCount,
        hasLoadMap: has((s) => s.hasLoadMap), hasLootDriver: has((s) => s.hasLootDriver), hasLootWrite: has((s) => s.hasLootWrite),
        hasSpawn: has((s) => s.hasSpawn), hasCutscene: has((s) => s.hasCutscene), hasDialog: has((s) => s.hasDialog),
        hasObject: has((s) => s.hasObject), hasShop: has((s) => s.hasShop), hasSave: has((s) => s.hasSave),
        hasExitPrep: has((s) => s.hasExitPrep), hasUnknownPreOp: has((s) => s.hasUnknownPreOp), hasBranch: has((s) => s.hasBranch),
        isReturnOnly: every((s) => s.isReturnOnly), isExitPreamble: every((s) => s.isExitPreamble),
        isInitCompat: every((s) => s.isInitCompat), isGlue: every((s) => s.isGlue),
        exitTargetAddr: children.find((c) => c.signals.exitTargetAddr !== undefined)?.signals.exitTargetAddr,
    };
}

function buildMergedUnits(rom: ScriptRom, lines: MergedLine[], blocks: MergedScript['blocks'], usageMap: Map<number, LineUsage>, opts: SegmentOptions): Unit[] {
    const isDescendant = (blockId: number, ancestor: number): boolean => {
        for (let b = blockId; b >= 0; b = blocks[b].parent) if (b === ancestor) return true;
        return false;
    };
    const isUnderFolded = (blockId: number, stopAt: number): boolean => {
        for (let b = blockId; b >= 0 && b !== stopAt; b = blocks[b].parent) if (blocks[b].folded) return true;
        return false;
    };
    const usageOf = (l: MergedLine): { usage: LineUsage; op: number } => {
        const u = usageMap.get(l.addressSnes);
        if (u) return { usage: u, op: l.opcode };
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
                const b = blocks[l.opens], end = Math.min(hi, i + b.size);
                const usages: LineUsage[] = [], addrs: number[] = [], ops: number[] = [];
                const pushLine = (x: MergedLine) => { const { usage, op } = usageOf(x); usages.push(usage); addrs.push(x.addressSnes); ops.push(op); };
                pushLine(l);
                if (!b.folded) {
                    for (let j = i + 1; j <= end; j++) {
                        const sub = lines[j];
                        if (!sub.note && !sub.brace && !isUnderFolded(sub.in, b.id)) pushLine(sub);
                    }
                }
                out.push({ kind: 'simple', startLine: i, endLine: end, signals: computeSignals(usages, addrs, 1, ops), children: [] });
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
                const sig = mergeSignals(children, 1 + children.reduce((n, c) => n + c.signals.instructionCount, 0));
                if (!sig.addrs.length) sig.addrs.push(l.addressSnes);
                out.push({ kind: isWhile ? 'loop' : 'branch', startLine: i, endLine: end, condition: cond, signals: sig, children });
                i = end + 1; continue;
            }
            const { usage, op } = usageOf(l);
            const sig = computeSignals([usage], [l.addressSnes], 1, [op]);
            if (usage.category === 'guard' && INIT_COND_RE.test(l.summary)) sig.isInitCompat = true;
            out.push({ kind: 'simple', startLine: i, endLine: i, signals: sig, children: [] });
            i++;
        }
        return out;
    };
    return parseRange(0, lines.length - 1, -1);
}

function dominantKind(s: Signals): SectionKind {
    if (s.hasLoadMap) return 'exit_room';
    if (s.hasLootDriver || s.hasLootWrite) return 'loot';
    if (s.hasShop) return 'shop';
    if (s.hasSave) return 'save_point';
    if (s.hasSpawn) return 'spawns';
    if (s.hasCutscene) return 'cutscene';
    if (s.hasDialog) return 'dialog';
    if (s.hasObject) return 'objects';
    if (s.hasBranch && s.cats.size === 1) return 'guard';
    return 'state';
}

const KIND_TITLES: Record<SectionKind, string> = {
    room_init: 'Room initialization', exit_room: 'Exit room', loot: 'Loot pickup', spawns: 'Spawns',
    cutscene: 'Cutscene', dialog: 'Dialog', objects: 'Room objects', shop: 'Shop / trade',
    save_point: 'Save point', loop: 'Loop', guard: 'Entry guard', state: 'State / logic',
};

const isPureInitBranch = (u: Unit): boolean =>
    u.kind === 'branch' && u.signals.isInitCompat && !!u.condition && (INIT_COND_RE.test(u.condition) || u.condition === 'else');

function exitMeta(ex: DecomposedExit): NonNullable<ScriptSection['exit']> {
    return {
        targetMap: ex.targetMap, targetName: ex.targetMapName, tileX: ex.tileX, tileY: ex.tileY,
        enterDirection: ex.enterDirection, selectorWrites: ex.selectorWrites.map((s) => `${s.name}=${s.value ?? '?'}`),
        splitClean: ex.splitClean, unknownPreOps: ex.unknownPreOps,
        unknownAddrs: [...new Set(ex.linePhases.filter((lp) => lp.phase === 'unknown_pre_op').map((lp) => lp.addr))],
    };
}

function segmentUnits(units: Unit[], opts: SegmentOptions, topLevel: boolean): Array<Omit<ScriptSection, 'id'>> {
    const claimed = new Set<number>();
    const emitted: Array<Omit<ScriptSection, 'id'>> = [];
    const exitByAddr = new Map<number, DecomposedExit>();
    for (const ex of opts.exitPaths ?? []) exitByAddr.set(ex.changeMapAt, ex);

    const buildSec = (kind: SectionKind, slice: Unit[], title: string, summary: string, condition?: string): Omit<ScriptSection, 'id'> => {
        const addrs = slice.flatMap((u) => u.signals.addrs);
        return {
            kind, title, summary, ...(condition ? { condition } : {}),
            startLine: slice[0].startLine, endLine: slice[slice.length - 1].endLine,
            startAddr: addrs[0] ?? 0, endAddr: addrs[addrs.length - 1] ?? 0,
            instructionCount: slice.reduce((n, u) => n + u.signals.instructionCount, 0),
        };
    };

    // Pass A: Exit-room anchor absorption (x lines leading into load_map)
    for (let i = 0; i < units.length; i++) {
        if (claimed.has(i) || units[i].kind !== 'simple' || !units[i].signals.hasLoadMap) continue;
        let lo = i;
        while (lo > 0 && !claimed.has(lo - 1)) {
            const p = units[lo - 1];
            if ((p.kind === 'simple' && p.signals.isExitPreamble && !p.signals.hasLoadMap)
                || (p.kind === 'branch' && p.signals.hasExitPrep && !p.signals.hasCutscene && !p.signals.hasDialog && !p.signals.hasSpawn)) { lo--; continue; }
            break;
        }
        let hi = i;
        if (hi + 1 < units.length && !claimed.has(hi + 1) && units[hi + 1].signals.isReturnOnly) hi++;
        for (let k = lo; k <= hi; k++) claimed.add(k);
        const exitAddr = units[i].signals.exitTargetAddr;
        const ex = exitAddr !== undefined ? exitByAddr.get(exitAddr) : undefined;
        const sec = buildSec('exit_room', units.slice(lo, hi + 1),
            ex ? `Exit room → ${ex.targetMapName} (${ex.tileX}, ${ex.tileY})` : 'Exit room',
            ex ? (ex.splitClean ? 'Clean transition split' : `${ex.unknownPreOps.length} unknown pre-op(s)`) : 'Map transition sequence');
        if (ex) sec.exit = exitMeta(ex);
        emitted.push(sec);
    }

    // Pass B: Loot anchor absorption (sniff spot / gourd / chest driver)
    for (let i = 0; i < units.length; i++) {
        if (claimed.has(i) || units[i].kind !== 'simple' || !units[i].signals.hasLootDriver) continue;
        let lo = i;
        while (lo > 0 && !claimed.has(lo - 1)) {
            const p = units[lo - 1];
            if (p.kind === 'simple' && (p.signals.hasLootWrite || p.signals.hasObject || p.signals.isGlue || p.signals.hasBranch) && !p.signals.hasLoadMap && !p.signals.hasLootDriver) {
                lo--; if (p.signals.hasBranch) break; continue;
            }
            break;
        }
        let hi = i;
        while (hi + 1 < units.length && !claimed.has(hi + 1) && (units[hi + 1].signals.isReturnOnly || units[hi + 1].signals.hasBranch || units[hi + 1].signals.cats.has('progress') || units[hi + 1].signals.hasLootWrite)) {
            hi++; if (units[hi].signals.isReturnOnly) break;
        }
        for (let k = lo; k <= hi; k++) claimed.add(k);
        emitted.push(buildSec('loot', units.slice(lo, hi + 1), 'Loot pickup', 'Loot driver sequence'));
    }

    // Pass C: Enter-script room initialization grouping
    if (topLevel && opts.kind === 'enter') {
        const isInit = (u: Unit) => (u.kind === 'simple' && u.signals.isInitCompat) || isPureInitBranch(u);
        for (let i = 0; i < units.length; i++) {
            if (claimed.has(i) || !isInit(units[i])) continue;
            let hi = i;
            while (hi + 1 < units.length && !claimed.has(hi + 1) && isInit(units[hi + 1])) hi++;
            const slice = units.slice(i, hi + 1);
            const hasRealInit = slice.some((u) => u.signals.cats.has('invariant') || u.signals.cats.has('camera')
                || u.signals.cats.has('handshake') || u.signals.cats.has('departure') || isPureInitBranch(u));
            if (slice.every((u) => u.signals.isReturnOnly) || !hasRealInit) continue;
            for (let k = i; k <= hi; k++) claimed.add(k);
            const sec = buildSec('room_init', slice, 'Room initialization', 'Room setup, camera bounds, entry handshakes, and cross-act invariants');
            if (opts.enterAudit) {
                const inv = opts.enterAudit.invariants;
                sec.init = {
                    checksInAnimation: opts.enterAudit.checksInAnimation,
                    checksChangeMusic: opts.enterAudit.checksChangeMusic,
                    selectorsRead: opts.enterAudit.selectorsRead,
                    missingInvariants: [!inv.setsDogBreed ? 'dog' : '', !inv.setsCurrency ? 'currency' : '', !inv.setsPacified ? 'pacified' : '', !inv.setsMapPalette ? 'palette' : '', !inv.setsMusicVolume ? 'vol' : ''].filter(Boolean),
                };
            }
            emitted.push(sec);
        }
    }

    // Pass D: Remaining compound blocks and contiguous simple runs
    const pending: Array<{ idx: number; kind: SectionKind | 'glue' }> = [];
    const flushSimple = () => {
        if (!pending.length) return;
        let prevKind: SectionKind = pending.find((p) => p.kind !== 'glue')?.kind as SectionKind ?? 'state';
        const resolved = pending.map((p) => (p.kind === 'glue' ? prevKind : (prevKind = p.kind)));
        if (resolved.includes('cutscene')) {
            for (let i = 0; i < resolved.length; i++) if (resolved[i] === 'dialog') resolved[i] = 'cutscene';
        }
        for (let i = 0; i < pending.length;) {
            const k = resolved[i];
            let j = i + 1;
            while (j < pending.length && resolved[j] === k) j++;
            const slice = pending.slice(i, j).map((p) => units[p.idx]);
            emitted.push(buildSec(k, slice, KIND_TITLES[k], `${slice.reduce((n, u) => n + u.signals.instructionCount, 0)} instruction(s)`));
            i = j;
        }
        pending.length = 0;
    };

    for (let i = 0; i < units.length; i++) {
        if (claimed.has(i)) { flushSimple(); continue; }
        const u = units[i];
        if (u.kind === 'simple') {
            let sk: SectionKind | 'glue' = u.signals.isGlue ? 'glue' : dominantKind(u.signals);
            if (sk === 'state' && i > 0 && !claimed.has(i - 1) && units[i - 1].signals.hasSpawn) sk = 'spawns';
            pending.push({ idx: i, kind: sk }); continue;
        }
        flushSimple();
        if (u.signals.hasLoadMap && (u.signals.hasCutscene || u.signals.hasDialog || u.signals.hasSpawn || u.signals.hasLootWrite)) {
            emitted.push(...segmentUnits(u.children, opts, false)); continue;
        }
        const dom = dominantKind(u.signals);
        const loopWrap = u.kind === 'branch' && u.children.some((c) => c.kind === 'loop')
            && u.children.every((c) => c.kind === 'loop' || c.signals.isGlue || c.signals.isReturnOnly);
        const k: SectionKind = (u.kind === 'loop' || loopWrap) ? 'loop' : dom;
        const title = (u.kind === 'loop' || loopWrap) ? `Loop · ${KIND_TITLES[dom].toLowerCase()}` : u.kind === 'thread' ? `Thread · ${KIND_TITLES[dom].toLowerCase()}` : KIND_TITLES[k];
        const sec = buildSec(k, [u], title, u.condition ? `Branch (${u.condition})` : `${KIND_TITLES[k]} block`, u.condition);
        if (k === 'exit_room' && u.signals.exitTargetAddr !== undefined) {
            const ex = exitByAddr.get(u.signals.exitTargetAddr);
            if (ex) { sec.title = `Exit room → ${ex.targetMapName} (${ex.tileX}, ${ex.tileY})`; sec.exit = exitMeta(ex); }
        }
        emitted.push(sec);
    }
    flushSimple();

    emitted.sort((a, b) => a.startLine - b.startLine || a.endLine - b.endLine);
    return emitted;
}

/** Segment a merged script listing into coherent semantic blocks. */
export function segmentMergedScript(rom: ScriptRom, merged: MergedScript, opts: SegmentOptions): ScriptSection[] {
    const names = opts.names ?? defaultClassifyNames();
    const addrs = merged.lines.filter((l) => !l.note && !l.brace && l.addressSnes >= 0).map((l) => l.addressSnes);
    const usageMap = classifyScriptLines(rom, addrs, { ...opts, names });
    const units = buildMergedUnits(rom, merged.lines, merged.blocks, usageMap, { ...opts, names });
    return segmentUnits(units, { ...opts, names }, true).map((s, id) => ({ id, ...s }));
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
            const cat: LineCategory = lp.phase === 'unknown_pre_op' ? 'unknown_pre_op' : lp.phase === 'destination_prep' ? 'destination_prep' : lp.phase === 'departure' ? 'departure' : 'guard';
            u = { ...u, category: cat, doorPhase: lp.phase, detail: lp.detail };
        } else if (lp) u = { ...u, doorPhase: 'source_preamble' };
        return { kind: 'simple', startLine: i, endLine: i, signals: computeSignals([u], [ins.address], 1, [ins.opcode]), children: [] };
    });
    return segmentUnits(units, { ...opts, names }, true).map((s, id) => ({ id, ...s }));
}
