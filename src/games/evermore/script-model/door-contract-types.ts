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
    entrance: (WalkDecision & {
        ok: number; runs: number; musicWrong: number;
        /** Trapped landings: the direction with the most room the walk found (UP/DOWN/LEFT/RIGHT), px; null: every way leads out. */
        free?: { dir: string; px: number } | null;
        /** The fix test (walk-doors.mts --cross fixed): the arrival with its fix, after every departure class. */
        fixed?: FixTest | null;
    }) | null;
}

/** What the walk measured for an arrival with its fix. `fails` names the departure classes that still failed; `plan` is the fix it ran (DoorFix.notes joined by '; '). */
export interface FixTest { ok: number; runs: number; musicWrong: number; fails: string; plan: string }

export type ContractKey = 'in_animation' | 'direction' | 'music' | 'volume' | 'palette' | 'dog_form' | 'currency' | 'pacified' | 'selector' | 'character' | 'carry' | 'landing';
/** set: the arrival's own prep does it · added: the hygiene adds it · fixed: the chaos fix adds it (door-fixes.ts) ·
 *  missing: nothing does, and it matters · stale: the room reads it and nothing sets it, so it keeps what the last
 *  room left · na: not needed. */
export type ContractStatus = 'set' | 'added' | 'fixed' | 'missing' | 'stale' | 'na';
export interface ContractItem { key: ContractKey; label: string; status: ContractStatus; line?: string; why: string }
export interface ContractLine { addr: number; text: string; origin: 'hygiene' | 'fix' | 'prep' | 'load' | 'missing'; note?: string }

/** One command the chaos randomizer adds in front of an arrival (hygiene and fixes; encoded by tools/door-randomizer/chaos.mts). */
export type ArrivalOp =
    | { kind: 'word'; addr: number; value: number; text: string; item: ContractKey }
    | { kind: 'byte'; addr: number; value: number; text: string; item: ContractKey }
    | { kind: 'flag'; addr: number; bit: number; value: 0 | 1; text: string; item: ContractKey }
    | { kind: 'control'; who: 'boy' | 'dog'; text: string; item: ContractKey }
    | { kind: 'musicFade'; text: string; item: ContractKey }
    | { kind: 'volume'; value: number; text: string; item: ContractKey };

/** Where a fixed arrival puts the player down instead of the vanilla landing. */
export interface LandingFix { tileX: number; tileY: number; enterDirection: number; why: string }

/**
 * The chaos fix of one connection (door-fixes.ts): the commands its arrival adds so it works after any
 * exit, a landing override, or the decision to keep it vanilla. Vanilla extraction applies none of it.
 */
export interface DoorFix {
    /** Commands added after the hygiene, before the arrival's own prep. */
    ops: ArrivalOp[];
    landing: LandingFix | null;
    /** Kept as in vanilla (not shuffled): why. */
    vanilla: string | null;
    /** One line per fix, for the reader. */
    notes: string[];
}

/** ok: works after any exit (with its fix, when it has one) · fixable: the chaos fix exists, the fix test has not run ·
 *  broken: no fix, or the fix test failed · vanilla: a scene, fight or story branch the randomizer keeps in place ·
 *  not_door: no door at all · unmeasured: nothing wrong statically, not walked. */
export type DoorCompat = 'ok' | 'fixable' | 'broken' | 'vanilla' | 'not_door' | 'unmeasured';
export interface DoorCompatSummary { edgeId: number; compat: DoorCompat; reasons: string[]; missing: number }

export interface DoorContract extends DoorCompatSummary {
    /** Stays with the exit trigger: the walk-out, the fade, door objects and sounds. */
    exitPart: ExitScriptLine[];
    /** Runs for this entrance, whatever exit leads here: hygiene, the prep that moves, load_map. */
    entrancePart: ContractLine[];
    items: ContractItem[];
    verdict: DoorVerdict | null;
    fix: DoorFix;
}
