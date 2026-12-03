// Ownership: Scripts tab adapter over script-model's classifier, door-transition audit,
// and block segmenter. Caches transition globals per ROM and produces serializable
// script summaries and block sections for the webview. Pure apart from ROM cache.

import {
    auditEnterScript, classifyRomScript, decomposeExitPaths,
    inspectTransitionGlobals, paths, REASON_LABELS, reasonToRole,
    segmentInstructions, segmentMergedScript,
} from '../../script-model';
import type {
    DecomposedExit, EnterInvariantAudit, MergedScript, ScriptKind,
    ScriptReason, ScriptSection, ScriptTriggerMeta, TransitionGlobalInfo,
} from '../../script-model';
import { decodeAt, type Instruction, type ScriptRom } from '../../script-vm';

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
): { classification: ScriptClassificationView; role: string | null; exitPaths: DecomposedExit[]; enterAudit?: EnterInvariantAudit } {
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
        memory: { handshakes, invariants, progressWrites, objectsMutated: profile.memory.objectsMutated },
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

    let enterAudit: EnterInvariantAudit | undefined;
    if (meta.kind === 'enter') {
        enterAudit = auditEnterScript(profile);
        const inv = enterAudit.invariants;
        const missingInvariants = [
            !inv.setsDogBreed ? 'dog' : '', !inv.setsCurrency ? 'currency' : '',
            !inv.setsPacified ? 'pacified' : '', !inv.setsMapPalette ? 'palette' : '', !inv.setsMusicVolume ? 'vol' : '',
        ].filter(Boolean);
        classification.enterAudit = {
            checksInAnimation: enterAudit.checksInAnimation,
            checksChangeMusic: enterAudit.checksChangeMusic,
            hasOwnLoadMap: enterAudit.hasOwnLoadMap,
            selectorsRead: enterAudit.selectorsRead,
            missingInvariants,
        };
    }

    return { classification, role: reasonToRole(profile.reason), exitPaths, enterAudit };
}

/** Segment an unmerged or sliced list of script rows into semantic blocks. */
export function segmentRowsForView(
    romBytes: Uint8Array,
    sr: ScriptRom,
    rows: Array<{ a: string }>,
    kind: ScriptKind,
    exitPaths: readonly DecomposedExit[] = [],
    enterAudit?: EnterInvariantAudit,
): ScriptSection[] {
    const globals = transitionGlobalsFor(romBytes, sr);
    const insList: Instruction[] = [];
    for (const r of rows) {
        if (!r.a.startsWith('$')) continue;
        const addr = parseInt(r.a.slice(1), 16);
        if (addr < 0) continue;
        try { insList.push(decodeAt(sr, addr)); } catch { /* skip undecodable row */ }
    }
    if (!insList.length) return [];
    return segmentInstructions(insList, { kind, globals, exitPaths, enterAudit });
}

/** Segment a merged script listing into semantic blocks and attach `merged.sections`. */
export function segmentMergedForView(
    romBytes: Uint8Array,
    sr: ScriptRom,
    merged: MergedScript,
    meta: ScriptTriggerMeta,
    hasTransitions: boolean,
    enterAudit?: EnterInvariantAudit,
): MergedScript {
    const globals = transitionGlobalsFor(romBytes, sr);
    const exitPaths = hasTransitions ? decomposeExitPaths(meta, paths(sr, meta.entry).paths, globals) : [];
    merged.sections = segmentMergedScript(sr, merged, { kind: meta.kind, globals, exitPaths, enterAudit });
    return merged;
}
