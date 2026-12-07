// Ownership: exit-block quality auditing and swappable next-room-prep exit-script extraction.
// Evaluates how cleanly `exit_room` isolates transition logic per WorldEdge and unfolds
// transition-global next-room writes (IN_ANIMATION, TRANSITION_ENTER_DIRECTION, CHANGE_MUSIC)
// while excluding exit animations for World tab Debug Mode. Pure; zero VS Code/DOM deps.

import { ScriptRom, decodeAt, facts } from '../script-vm';
import { hiromFileOffset } from '../../../platform/snes/hirom';
import { segmentMergedScript, type ScriptSection } from './blocks';
import type { ScriptKind } from './classify';
import { mergedRoomScript, mergedScript, type MergedLine, type MergedScript } from './merged';
import { printNames } from './names';
import { paths, type Step } from './paths';
import { decomposeExitPaths, inspectTransitionGlobals, type TransitionGlobalInfo } from './transition-audit';
import { realMapOf } from './pseudo-rooms';
import type {
    EdgeExitScript, ExitBlockAudit, ExitScriptLine, ExitScriptLineRole, WorldEdge,
} from './world-graph-types';

/** True when `lineIndex` sits inside a folded shared-helper call block. */
export function isFoldedBodyLine(ms: MergedScript, lineIndex: number): boolean {
    const l = ms.lines[lineIndex];
    if (!l || l.in < 0) return false;
    for (let b = l.in; b >= 0; b = ms.blocks[b]?.parent ?? -1) {
        if (ms.blocks[b]?.folded) return true;
    }
    return false;
}

const isVisibleIns = (ms: MergedScript, i: number): boolean => {
    const l = ms.lines[i];
    return Boolean(l && !l.brace && !l.note && !isFoldedBodyLine(ms, i));
};

function countVisibleIns(ms: MergedScript): number {
    let n = 0;
    for (let i = 0; i < ms.lines.length; i++) if (isVisibleIns(ms, i)) n++;
    return n;
}

function isNextRoomPrepWrite(rom: ScriptRom, addr: number): boolean {
    if (addr <= 0) return false;
    try {
        const f = facts(decodeAt(rom, addr));
        if (f.k === 'write' && f.area === 'save' && (f.addr === 0x238D || f.addr === 0x238F)) return true;
        return f.k === 'flag' && f.area === 'save' && f.addr === 0x22EB && (f.mask & 0x20) !== 0;
    } catch { return false; }
}

function isLoadMapAddr(rom: ScriptRom, addr: number): boolean {
    if (addr <= 0) return false;
    try { return facts(decodeAt(rom, addr)).k === 'changeMap'; } catch { return false; }
}

/** Score how cleanly an exit edge's `exit_room` block isolates its swappable transition logic. */
export function evaluateExitBlockQuality(
    edge: Pick<WorldEdge, 'reason' | 'unknownPreOps' | 'destinationPrep'>,
    exSec: ScriptSection | undefined,
    ms: MergedScript,
    scriptTotalIns: number,
): ExitBlockAudit {
    const unk = edge.unknownPreOps.length;
    if (edge.reason === 'pseudo_transition' || edge.reason === 'pseudo_transition_router') {
        return {
            quality: 'na', reason: 'Intra-room warp (no load_map)',
            hasBlock: false, blockIns: 0, destPrepIns: 0, departureIns: 0, excludedIns: 0,
            unknownPreOpCount: unk, scriptTotalIns,
        };
    }
    const fallback = edge.unknownPreOps.includes('paths_fallback');
    if (!exSec) {
        return {
            quality: 'poor',
            reason: fallback ? 'Path analysis truncated (no exit block)' : 'No exit_room block detected (folded call or cap)',
            hasBlock: false, blockIns: 0, destPrepIns: 0, departureIns: 0, excludedIns: 0,
            unknownPreOpCount: unk, scriptTotalIns,
        };
    }
    const blockIns = exSec.lines.filter((i) => isVisibleIns(ms, i)).length;
    const logic = exSec.exit?.logic;
    const destPrepIns = logic ? logic.destinationPrepLines.filter((i) => isVisibleIns(ms, i)).length : 0;
    const departureIns = logic ? logic.departureLines.filter((i) => isVisibleIns(ms, i)).length : 0;
    const excludedIns = logic ? logic.excludedLines.filter((i) => isVisibleIns(ms, i)).length : 0;
    const destPrepOps = (edge.destinationPrep ?? []).length;

    let quality: ExitBlockAudit['quality'] = 'good';
    let reason = 'Clean minimal exit block';
    if (fallback) {
        quality = 'poor';
        reason = 'Path analysis truncated (fallback)';
    } else if (blockIns >= 10 || excludedIns >= 4) {
        quality = 'poor';
        reason = `Way too much script in exit block (${blockIns} ins, ${excludedIns} excluded)`;
    } else if (unk >= 5) {
        quality = 'poor';
        reason = `Too many unclassified pre-ops (${unk})`;
    } else if (destPrepOps === 0) {
        quality = 'poor';
        reason = 'No destination prep found';
    } else if (unk > 0) {
        quality = 'review';
        reason = `${unk} unclassified pre-op(s) to review`;
    } else if (excludedIns > 0 || blockIns >= 6) {
        quality = 'review';
        reason = `Extra lines in exit block (${blockIns} ins, ${excludedIns} excluded)`;
    } else if (destPrepIns < destPrepOps) {
        quality = 'review';
        reason = `Prep ops outside exit block (${destPrepIns}/${destPrepOps} inside)`;
    }

    return {
        quality, reason, hasBlock: true, blockIns, destPrepIns, departureIns, excludedIns,
        unknownPreOpCount: unk, scriptTotalIns,
    };
}

/** Populate `edge.exitBlock` across all edges in a WorldGraph, caching merged/segmented scripts per entry. */
export function annotateExitBlockAudits(
    rom: ScriptRom,
    edges: WorldEdge[],
    globals: Map<number, TransitionGlobalInfo>,
    pathsOf: (entry: number) => Step[][],
): void {
    const names = printNames(hiromFileOffset);
    const cache = new Map<number, { ms: MergedScript; secs: ScriptSection[]; totalIns: number }>();

    for (const e of edges) {
        if (e.reason === 'pseudo_transition' || e.reason === 'pseudo_transition_router') {
            e.exitBlock = evaluateExitBlockQuality(e, undefined, { entry: 0, lines: [], blocks: [], slices: [], entities: {} }, 0);
            continue;
        }
        if (!e.scriptEntry || !rom.contains(e.scriptEntry)) {
            e.exitBlock = {
                quality: 'poor', reason: 'Missing script entry', hasBlock: false,
                blockIns: 0, destPrepIns: 0, departureIns: 0, excludedIns: 0,
                unknownPreOpCount: e.unknownPreOps.length, scriptTotalIns: 0,
            };
            continue;
        }
        let cached = cache.get(e.scriptEntry);
        if (!cached) {
            const ms = mergedScript(rom, e.scriptEntry, names);
            const metaKind: ScriptKind = e.sourceKind === 'attach_script' ? 'b-trigger' : e.sourceKind;
            const exitPaths = decomposeExitPaths({
                mapId: e.sourceMap, mapName: '', kind: metaKind, index: e.triggerIndices[0] ?? -1, entry: e.scriptEntry,
            }, pathsOf(e.scriptEntry), globals);
            const secs = segmentMergedScript(rom, ms, { kind: metaKind, globals, exitPaths });
            cached = { ms, secs, totalIns: countVisibleIns(ms) };
            cache.set(e.scriptEntry, cached);
        }
        const exSec = cached.secs.find((s) => s.kind === 'exit_room' && s.addrs.includes(e.changeMapAt));
        e.exitBlock = evaluateExitBlockQuality(e, exSec, cached.ms, cached.totalIns);
    }
}

function callLabelOf(summary: string): string {
    const m = /call_id\(([^)]+)\)/.exec(summary);
    return m ? m[1] : summary.replace(/;$/, '').trim();
}

function toLine(idx: number, l: MergedLine, indent: number, role: ExitScriptLineRole, note?: string): ExitScriptLine {
    return { line: idx, addr: l.addressSnes, indent, text: l.summary, role, ...(note ? { note } : {}) };
}

/** Extract the swappable next-room-prep exit script, detected exit_room block, and context for one WorldEdge. */
export function extractEdgeExitScript(
    romBytes: Uint8Array,
    edge: WorldEdge,
    globals?: Map<number, TransitionGlobalInfo>,
): EdgeExitScript {
    const rom = new ScriptRom(romBytes);
    const isPseudo = edge.reason === 'pseudo_transition' || edge.reason === 'pseudo_transition_router';
    if (isPseudo || !edge.scriptEntry || !rom.contains(edge.scriptEntry)) {
        const audit = evaluateExitBlockQuality(edge, undefined, { entry: 0, lines: [], blocks: [], slices: [], entities: {} }, 0);
        return { edgeId: edge.id, scriptEntry: edge.scriptEntry, changeMapAt: edge.changeMapAt, audit, exitScript: [], blockLines: [], contextLines: [] };
    }

    const g = globals ?? inspectTransitionGlobals(rom);
    const ms = mergedRoomScript(romBytes, edge.scriptEntry);
    const metaKind: ScriptKind = edge.sourceKind === 'attach_script' ? 'b-trigger' : edge.sourceKind;
    const exitPaths = decomposeExitPaths({
        mapId: edge.sourceMap, mapName: '', kind: metaKind, index: edge.triggerIndices[0] ?? -1, entry: edge.scriptEntry,
    }, paths(rom, edge.scriptEntry).paths, g);
    const secs = segmentMergedScript(rom, ms, { kind: metaKind, globals: g, exitPaths });
    const exSec = secs.find((s) => s.kind === 'exit_room' && s.addrs.includes(edge.changeMapAt));
    const totalIns = countVisibleIns(ms);
    const audit = evaluateExitBlockQuality(edge, exSec, ms, totalIns);

    const matchedExit = exitPaths.find((p) =>
        p.changeMapAt === edge.changeMapAt && p.targetMap === realMapOf(edge.targetMap) && p.tileX === edge.tileX && p.tileY === edge.tileY,
    ) ?? exitPaths.find((p) => p.changeMapAt === edge.changeMapAt);

    const matchedPrepAddrs = new Set(
        (matchedExit?.linePhases ?? []).filter((lp) => lp.phase === 'destination_prep').map((lp) => lp.addr),
    );
    const matchedDepAddrs = new Set(
        (matchedExit?.linePhases ?? []).filter((lp) => lp.phase === 'departure').map((lp) => lp.addr),
    );
    const unkAddrSet = new Set(
        (matchedExit?.linePhases ?? []).filter((lp) => lp.phase === 'unknown_pre_op').map((lp) => lp.addr),
    );
    const logic = exSec?.exit?.logic;
    const destSet = new Set(logic?.destinationPrepLines ?? []);
    const depSet = new Set(logic?.departureLines ?? []);
    const exclSet = new Set(logic?.excludedLines ?? []);
    const secUnkSet = new Set(exSec?.exit?.unknownAddrs ?? []);

    // When one exit_room block wraps multiple load_map branches (e.g. Windwalker), isolate this edge's path.
    const loadMapCount = (logic?.destinationPrepLines ?? []).filter((i) => isLoadMapAddr(rom, ms.lines[i]?.addressSnes ?? -1)).length;
    const filterByPath = loadMapCount > 1 && matchedPrepAddrs.size > 0;

    const exitScript: ExitScriptLine[] = [];
    const seenExitAddrs = new Set<number>();
    const pushPrep = (idx: number, l: MergedLine, note?: string) => {
        if (l.addressSnes > 0) {
            if (seenExitAddrs.has(l.addressSnes)) return;
            seenExitAddrs.add(l.addressSnes);
        }
        exitScript.push(toLine(idx, l, 0, 'prep', note));
    };

    const scanLines = exSec
        ? exSec.lines.filter((i) => !isFoldedBodyLine(ms, i))
        : ms.lines.map((_, i) => i).filter((i) => !isFoldedBodyLine(ms, i));

    for (const idx of scanLines) {
        const l = ms.lines[idx];
        if (!l || l.brace || l.note) continue;
        if (exSec ? destSet.has(idx) : matchedPrepAddrs.has(l.addressSnes)) {
            if (!filterByPath || matchedPrepAddrs.has(l.addressSnes)) pushPrep(idx, l);
            continue;
        }
        if ((exSec ? depSet.has(idx) : matchedDepAddrs.has(l.addressSnes)) && l.opens !== undefined && ms.blocks[l.opens]?.folded) {
            const label = callLabelOf(l.summary);
            for (let ci = idx + 1; ci < ms.lines.length; ci++) {
                const cl = ms.lines[ci];
                if (!cl || cl.in < 0 || !isFoldedBodyLine(ms, ci)) {
                    if (cl && cl.in !== l.opens) break;
                    continue;
                }
                if (cl.in === l.opens && !cl.brace && !cl.note && isNextRoomPrepWrite(rom, cl.addressSnes)) {
                    pushPrep(ci, cl, `from ${label}`);
                }
            }
        }
    }

    // Surface any destination_prep ops from the exit path that sat outside the exit_room block.
    if (exSec && matchedPrepAddrs.size > 0) {
        const outside: ExitScriptLine[] = [];
        for (let idx = 0; idx < ms.lines.length; idx++) {
            const l = ms.lines[idx];
            if (!l || l.brace || l.note || isFoldedBodyLine(ms, idx)) continue;
            if (matchedPrepAddrs.has(l.addressSnes) && !seenExitAddrs.has(l.addressSnes)) {
                seenExitAddrs.add(l.addressSnes);
                outside.push(toLine(idx, l, 0, 'prep', 'outside exit_room block'));
            }
        }
        if (outside.length) {
            const loadPos = exitScript.findIndex((x) => x.addr === edge.changeMapAt);
            if (loadPos >= 0) exitScript.splice(loadPos, 0, ...outside);
            else exitScript.push(...outside);
        }
    }
    if (exitScript.length === 0 && edge.changeMapAt > 0) {
        const idx = ms.lines.findIndex((l) => !l.brace && !l.note && l.addressSnes === edge.changeMapAt);
        if (idx >= 0) pushPrep(idx, ms.lines[idx], exSec ? undefined : 'outside exit_room block');
    }

    const blockLines: ExitScriptLine[] = [];
    if (exSec) {
        const visIdxs = exSec.lines.filter((i) => !isFoldedBodyLine(ms, i) && ms.lines[i] && !ms.lines[i].note);
        const minIndent = visIdxs.reduce((m, i) => Math.min(m, ms.lines[i].indent), Infinity);
        const baseIndent = Number.isFinite(minIndent) ? minIndent : 0;
        for (const i of visIdxs) {
            const l = ms.lines[i];
            let role: ExitScriptLineRole = 'context';
            if (l.addressSnes > 0 && (secUnkSet.has(l.addressSnes) || unkAddrSet.has(l.addressSnes))) role = 'unknown';
            else if (destSet.has(i)) role = 'prep';
            else if (depSet.has(i)) role = 'anim';
            else if (exclSet.has(i) && !l.brace) role = 'excluded';
            blockLines.push(toLine(i, l, Math.max(0, l.indent - baseIndent), role));
        }
    }

    const inSecSet = new Set(exSec?.lines ?? []);
    const loadIdx = ms.lines.findIndex((l) => !l.brace && !l.note && l.addressSnes === edge.changeMapAt);
    const anchorLo = exSec ? exSec.startLine : (loadIdx >= 0 ? loadIdx : 0);
    const anchorHi = exSec ? exSec.endLine : (loadIdx >= 0 ? loadIdx : ms.lines.length - 1);
    const winLo = Math.max(0, anchorLo - 25);
    const winHi = Math.min(ms.lines.length - 1, anchorHi + 5);
    const rawContext: ExitScriptLine[] = [];
    let contextTruncated = false;
    for (let i = 0; i < ms.lines.length; i++) {
        const l = ms.lines[i];
        if (!l || l.note || isFoldedBodyLine(ms, i) || inSecSet.has(i)) continue;
        const isUnk = l.addressSnes > 0 && unkAddrSet.has(l.addressSnes);
        if ((i < winLo || i > winHi) && !isUnk) { contextTruncated = true; continue; }
        const role: ExitScriptLineRole = isUnk ? 'unknown' : (depSet.has(i) ? 'anim' : 'context');
        rawContext.push(toLine(i, l, l.indent, role));
    }
    const MAX_CTX = 50;
    const contextLines = rawContext.length > MAX_CTX ? rawContext.slice(-MAX_CTX) : rawContext;
    if (rawContext.length > MAX_CTX) contextTruncated = true;

    return {
        edgeId: edge.id,
        scriptEntry: edge.scriptEntry,
        changeMapAt: edge.changeMapAt,
        audit,
        exitScript,
        blockLines,
        contextLines,
        ...(contextTruncated ? { contextTruncated: true } : {}),
    };
}
