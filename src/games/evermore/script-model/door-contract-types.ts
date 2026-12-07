// Ownership: types of the door contract and the door walk's verdicts (door-contract.ts, door-walk.ts).
// Pure types, no imports beyond the graph types, so webview bundles can use them.

import type { ExitScriptLine } from './world-graph-types';

export type WalkGroup = 'remove' | 'cutscene' | 'fix' | 'keep' | 'unverified';
export interface WalkDecision { group: WalkGroup; reason: string; detail: string }
export interface DoorVerdict {
    /** The trigger: may walking through it go somewhere else? */
    exit: WalkDecision | null;
    /** What the walk saw at the edge's own arrival (OK, TRAPPED, NO_CONTROL, BOUNCED, …), or why it did not fire. */
    walk: string;
    /** The landing after every departure class (with hygiene); null when the entrance was not extracted. */
    entrance: (WalkDecision & { ok: number; runs: number; musicWrong: number }) | null;
}

export type ContractKey = 'in_animation' | 'direction' | 'music' | 'volume' | 'palette' | 'dog_form' | 'currency' | 'pacified' | 'selector' | 'character';
/** set: the arrival's own prep does it · added: the hygiene adds it · missing: nothing does, and it matters ·
 *  stale: the room reads it and nothing sets it, so it keeps what the last room left · na: not needed. */
export type ContractStatus = 'set' | 'added' | 'missing' | 'stale' | 'na';
export interface ContractItem { key: ContractKey; label: string; status: ContractStatus; line?: string; why: string }
export interface ContractLine { addr: number; text: string; origin: 'hygiene' | 'prep' | 'load' | 'missing'; note?: string }

/** ok: works after any exit · fixable: commands are missing that the tool can add · broken: a measured failure
 *  no arrival command fixes · not_door: no door at all · unmeasured: nothing wrong statically, not walked. */
export type DoorCompat = 'ok' | 'fixable' | 'broken' | 'not_door' | 'unmeasured';
export interface DoorCompatSummary { edgeId: number; compat: DoorCompat; reasons: string[]; missing: number }

export interface DoorContract extends DoorCompatSummary {
    /** Stays with the exit trigger: the walk-out, the fade, door objects and sounds. */
    exitPart: ExitScriptLine[];
    /** Runs for this entrance, whatever exit leads here: hygiene, the prep that moves, load_map. */
    entrancePart: ContractLine[];
    items: ContractItem[];
    verdict: DoorVerdict | null;
}
