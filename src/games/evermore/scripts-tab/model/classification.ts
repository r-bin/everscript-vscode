// Ownership: Scripts tab adapter over script-model's classifier, line-usage tagger, and
// door-transition audit. Caches transition globals per ROM and produces serializable
// per-script and per-line classification data for the webview. Pure apart from ROM cache.

import {
    auditEnterScript, classifyRomScript, classifyScriptLines, decomposeExitPaths,
    inspectTransitionGlobals, paths, REASON_LABELS, reasonToRole,
} from '../../script-model';
import type {
    DecomposedExit, LineUsage, MergedScript, ScriptKind, ScriptReason,
    ScriptTriggerMeta, TransitionGlobalInfo,
} from '../../script-model';
import type { ScriptRom } from '../../script-vm';

export interface ScriptClassificationView {
    reason: ScriptReason;
    label: string;
    confidence: 'high' | 'medium' | 'low';
    evidence: string[];
    guards: {
        characterGate: 'boy-only' | 'dog-only' | null;
        selectorGates: string[];
        storyFlagGates: string[];
        alreadyTakenFlag: string | null;
    };
    memory: {
        handshakes: string[];
        invariants: string[];
        progressWrites: string[];
        objectsMutated: number[];
    };
    exitSplit?: {
        clean: boolean;
        paths: number;
        enterDirection: number | null;
        selectorWrites: string[];
        unknownPreOps: string[];
    };
    enterAudit?: {
        checksInAnimation: boolean;
        checksChangeMusic: boolean;
        hasOwnLoadMap: boolean;
        selectorsRead: string[];
        missingInvariants: string[];
    };
}

let _globals: { rom: Uint8Array | null; map: Map<number, TransitionGlobalInfo> | null } = { rom: null, map: null };

export function transitionGlobalsFor(romBytes: Uint8Array, sr: ScriptRom): Map<number, TransitionGlobalInfo> {
    if (_globals.rom !== romBytes || !_globals.map) {
        const map = inspectTransitionGlobals(sr);
        _globals = { rom: romBytes, map };
        return map;
    }
    return _globals.map;
}

export function classifyScriptForView(
    romBytes: Uint8Array,
    sr: ScriptRom,
    meta: ScriptTriggerMeta,
): { classification: ScriptClassificationView; role: string | null; exitPaths: DecomposedExit[] } {
    const profile = classifyRomScript(sr, meta);
    const globals = transitionGlobalsFor(romBytes, sr);
    const exitPaths = profile.transitions.length > 0
        ? decomposeExitPaths(meta, paths(sr, meta.entry).paths, globals)
        : [];

    const handshakes = profile.memory.saveWrites.filter((w) => w.role === 'handshake').map((w) => w.name);
    const invariants = profile.memory.saveWrites.filter((w) => w.role === 'invariant').map((w) => w.name);
    const progressWrites = profile.memory.saveWrites.filter((w) => w.role === 'progress').map((w) => w.name);

    const classification: ScriptClassificationView = {
        reason: profile.reason,
        label: REASON_LABELS[profile.reason],
        confidence: profile.confidence,
        evidence: profile.evidence,
        guards: profile.guards,
        memory: {
            handshakes,
            invariants,
            progressWrites,
            objectsMutated: profile.memory.objectsMutated,
        },
    };

    if (exitPaths.length > 0) {
        const unknownPreOps = [...new Set(exitPaths.flatMap((e) => e.unknownPreOps))];
        const selectorWrites = [...new Set(exitPaths.flatMap((e) => e.selectorWrites.map((s) => `${s.name}=${s.value ?? '?'}`)))];
        const enterDir = exitPaths.find((e) => e.enterDirection !== null)?.enterDirection ?? null;
        classification.exitSplit = {
            clean: unknownPreOps.length === 0,
            paths: exitPaths.length,
            enterDirection: enterDir,
            selectorWrites,
            unknownPreOps,
        };
    }

    if (meta.kind === 'enter') {
        const ea = auditEnterScript(profile);
        const inv = ea.invariants;
        const missingInvariants = [
            !inv.setsDogBreed ? 'dog' : '',
            !inv.setsCurrency ? 'currency' : '',
            !inv.setsPacified ? 'pacified' : '',
            !inv.setsMapPalette ? 'palette' : '',
            !inv.setsMusicVolume ? 'vol' : '',
        ].filter(Boolean);
        classification.enterAudit = {
            checksInAnimation: ea.checksInAnimation,
            checksChangeMusic: ea.checksChangeMusic,
            hasOwnLoadMap: ea.hasOwnLoadMap,
            selectorsRead: ea.selectorsRead,
            missingInvariants,
        };
    }

    return { classification, role: reasonToRole(profile.reason), exitPaths };
}

function exitPathsForMeta(romBytes: Uint8Array, sr: ScriptRom, meta: ScriptTriggerMeta, hasTransitions: boolean): DecomposedExit[] {
    if (!hasTransitions) return [];
    return decomposeExitPaths(meta, paths(sr, meta.entry).paths, transitionGlobalsFor(romBytes, sr));
}

/** Attach `usage` to each instruction row (parsed from its `$XXXXXX` address). */
export function annotateRows<T extends { a: string; usage?: LineUsage }>(
    romBytes: Uint8Array,
    sr: ScriptRom,
    rows: T[],
    kind: ScriptKind,
    exitPaths: readonly DecomposedExit[] = [],
): T[] {
    const globals = transitionGlobalsFor(romBytes, sr);
    const addrs = rows.map((r) => (r.a.startsWith('$') ? parseInt(r.a.slice(1), 16) : -1)).filter((a) => a >= 0);
    const byAddr = classifyScriptLines(sr, addrs, { kind, globals, exitPaths });
    for (const r of rows) {
        if (!r.a.startsWith('$')) continue;
        const addr = parseInt(r.a.slice(1), 16);
        const u = byAddr.get(addr);
        if (u) r.usage = u;
    }
    return rows;
}

/** Attach `usage` to each non-note/non-brace line of a merged script listing. */
export function annotateMerged(
    romBytes: Uint8Array,
    sr: ScriptRom,
    merged: MergedScript,
    meta: ScriptTriggerMeta,
    hasTransitions: boolean,
): MergedScript {
    const globals = transitionGlobalsFor(romBytes, sr);
    const exitPaths = exitPathsForMeta(romBytes, sr, meta, hasTransitions);
    const addrs = merged.lines.filter((l) => !l.note && !l.brace && l.addressSnes >= 0).map((l) => l.addressSnes);
    const byAddr = classifyScriptLines(sr, addrs, { kind: meta.kind, globals, exitPaths });
    for (const line of merged.lines) {
        if (line.note || line.brace) continue;
        const u = byAddr.get(line.addressSnes);
        if (u) line.usage = u;
    }
    return merged;
}
