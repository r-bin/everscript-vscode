// Ownership: chaos mode's wiring (2-way involution + one-way derangement) and the encoding of the
// arrival ops the door contract decides (hygiene, chaos fixes). Pure.

import {
    arrivalHygieneOps, connectionMusic, type ArrivalOp, type ArrivalWrites, type MusicPlan, type WorldEdge, type WorldGraph, type WorldNode,
} from '../script-model';
import type { ScriptRom } from '../script-vm';
import {
    encodeMusicFadeOut,
    encodeMusicVolume,
    encodePlayerControl,
    encodeSaveByte,
    encodeSaveFlag,
    encodeSaveWord,
} from './bytecode';
import type { ChaosWiring, CoupledPairWiring, ExtractedExit, OneWayWiring } from './types';

/** What an arrival's own prep already writes (the door contract's `ArrivalWrites`). */
export type ExistingPrepWrites = ArrivalWrites;

/** Deterministic 32-bit FNV-1a hash of a numeric or string seed. */
export function hashSeed(seed: number | string): number {
    if (typeof seed === 'number' && Number.isFinite(seed)) return seed >>> 0;
    const s = String(seed);
    if (/^(?:0x)?[0-9a-fA-F]+$/.test(s) && /^\d+$/.test(s)) {
        return Number(s) >>> 0;
    }
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
}

/** Deterministic Mulberry32 PRNG returning floats in [0, 1). */
export function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function shuffleInPlace<T>(arr: T[], rng: () => number): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
    }
    return arr;
}

/**
 * Emit cross-act invariant hygiene bytecode prepended to a relocated arrival script in Chaos Mode:
 * the door contract's `arrivalHygieneOps` (walk-in direction, volume, palette, music restart, dog
 * form, currency, pacified), encoded in its order. The World tab shows the same ops as text.
 */
export function buildCrossActHygiene(targetRoom: WorldNode | undefined, existing: ExistingPrepWrites, enterDirection: number | null = null, music: MusicPlan = 'restart'): number[] {
    return encodeArrivalOps(arrivalHygieneOps(targetRoom, existing, enterDirection, music));
}

/** Encode the door contract's arrival ops (hygiene and chaos fixes, door-fixes.ts) in order. */
export function encodeArrivalOps(ops: readonly ArrivalOp[]): number[] {
    const bytes: number[] = [];
    for (const op of ops) {
        if (op.kind === 'word') bytes.push(...encodeSaveWord(op.addr, op.value));
        else if (op.kind === 'byte') bytes.push(...encodeSaveByte(op.addr, op.value));
        else if (op.kind === 'flag') bytes.push(...encodeSaveFlag(op.addr, op.bit, op.value));
        else if (op.kind === 'control') bytes.push(...encodePlayerControl(op.who));
        else if (op.kind === 'musicFade') bytes.push(...encodeMusicFadeOut());
        else bytes.push(...encodeMusicVolume(op.value));
    }
    return bytes;
}

/**
 * Build a Chaos Mode wiring across all extracted randomisable edges:
 * - Coupled 2-way doors (both sides extracted and mutually paired) are shuffled via a
 *   fixed-point-free involution: for each randomized pair (X, Y), exiting X runs the arrival
 *   script of vanilla_partner(Y) (landing in Y.sourceMap in front of Y), and exiting Y runs
 *   the arrival script of vanilla_partner(X) (landing in X.sourceMap in front of X).
 * - Unpaired / one-way extracted doors are deranged separately among themselves.
 */
export function buildChaosWiring(
    extractedEdgeIds: readonly number[],
    graph: WorldGraph,
    seed: number,
    /** Edges kept vanilla (door-fixes.ts `vanilla`): they keep their own arrival and leave the pools. */
    locked: ReadonlySet<number> = new Set(),
): ChaosWiring {
    const rng = mulberry32(seed);
    const exitToArrivalEdge = new Map<number, number>();
    // A coupled doorway whose partner is kept vanilla stays vanilla too: its return would be taken.
    const keep = new Set<number>();
    for (const id of extractedEdgeIds) {
        if (!locked.has(id)) continue;
        keep.add(id);
        const p = graph.edges[id]?.pairedEdgeId;
        if (p !== null && p !== undefined && graph.edges[p]?.pairedEdgeId === id) keep.add(p);
    }
    for (const id of keep) exitToArrivalEdge.set(id, id);
    extractedEdgeIds = extractedEdgeIds.filter((id) => !keep.has(id));
    const extractedSet = new Set(extractedEdgeIds);
    const coupledPairs: CoupledPairWiring[] = [];
    const oneWayLinks: OneWayWiring[] = [];

    // Identify bidirectional doorways where both edges were extracted and mutually paired.
    const vanillaPartner = new Map<number, number>();
    const pairedDoorways: number[] = [];
    const oneWayDoorways: number[] = [];

    for (const id of extractedEdgeIds) {
        const e: WorldEdge | undefined = graph.edges[id];
        if (!e) continue;
        const pId = e.pairedEdgeId;
        if (
            e.bidirectional
            && pId !== null
            && pId !== id
            && extractedSet.has(pId)
            && graph.edges[pId]?.pairedEdgeId === id
        ) {
            vanillaPartner.set(id, pId);
            pairedDoorways.push(id);
        } else {
            oneWayDoorways.push(id);
        }
    }

    // Shuffle paired doorways and group consecutive items into symmetric pairs (V[2k], V[2k+1]).
    const shuffled = shuffleInPlace([...pairedDoorways], rng);
    const numPairs = Math.floor(shuffled.length / 2);
    if (numPairs >= 2) {
        for (let k = 0; k < numPairs; k++) {
            const a = shuffled[2 * k];
            const b = shuffled[2 * k + 1];
            if (vanillaPartner.get(a) === b) {
                const nextIdx = 2 * ((k + 1) % numPairs) + 1;
                shuffled[2 * k + 1] = shuffled[nextIdx];
                shuffled[nextIdx] = b;
            }
        }
    }

    for (let k = 0; k < numPairs; k++) {
        const doorX = shuffled[2 * k];
        const doorY = shuffled[2 * k + 1];
        const arrivalForX = vanillaPartner.get(doorY)!;
        const arrivalForY = vanillaPartner.get(doorX)!;
        exitToArrivalEdge.set(doorX, arrivalForX);
        exitToArrivalEdge.set(doorY, arrivalForY);
        coupledPairs.push({ doorA: doorX, doorB: doorY });
    }

    // One-way doors shuffle among themselves with a derangement when >= 2.
    if (oneWayDoorways.length === 1) {
        const only = oneWayDoorways[0];
        exitToArrivalEdge.set(only, only);
        oneWayLinks.push({ exitEdgeId: only, arrivalEdgeId: only });
    } else if (oneWayDoorways.length >= 2) {
        const targets = shuffleInPlace([...oneWayDoorways], rng);
        for (let i = 0; i < targets.length; i++) {
            if (targets[i] === oneWayDoorways[i]) {
                const j = (i + 1) % targets.length;
                const tmp = targets[i];
                targets[i] = targets[j];
                targets[j] = tmp;
            }
        }
        for (let i = 0; i < oneWayDoorways.length; i++) {
            const exitId = oneWayDoorways[i];
            const arrId = targets[i];
            exitToArrivalEdge.set(exitId, arrId);
            oneWayLinks.push({ exitEdgeId: exitId, arrivalEdgeId: arrId });
        }
    }

    return { seed, exitToArrivalEdge, coupledPairs, oneWayLinks };
}

const sameTrigger = (a: WorldEdge, b: WorldEdge): boolean =>
    a.sourceMap === b.sourceMap && a.sourceKind === b.sourceKind && a.triggerIndices.join() === b.triggerIndices.join();

/**
 * Exits kept in place that sit inside a shuffled door. One trigger leads into room R under one
 * condition and straight to landing L otherwise, and R's exit lands at L: R is a detour on that door
 * (0x38's north trigger: the raptors fight 0x5c before ACT1_RAPTORS_FOUGHT, the village 0x25 after;
 * 0x5c's exit lands where the village branch does). R's exit then follows the branch to L wherever it
 * now leads. Only unpaired exits: a coupled exit's way back would no longer match. Exit → the branch.
 */
export function detourFollowers(graph: WorldGraph, extractedIds: readonly number[], exitToArrival: ReadonlyMap<number, number>): Map<number, number> {
    const out = new Map<number, number>();
    const shuffled = extractedIds.filter((id) => (exitToArrival.get(id) ?? id) !== id);
    for (const id of extractedIds) {
        if ((exitToArrival.get(id) ?? id) !== id) continue;
        const e = graph.edges[id];
        const p = e.pairedEdgeId;
        if (p !== null && graph.edges[p]?.pairedEdgeId === id) continue;
        const leaders = shuffled.filter((s) => {
            const b = graph.edges[s];
            return b.sourceMap !== e.sourceMap && b.targetMap === e.targetMap && b.tileX === e.tileX && b.tileY === e.tileY
                && graph.edges.some((f) => f.id !== s && f.targetMap === e.sourceMap && sameTrigger(f, b));
        });
        if (leaders.length === 1) out.set(id, leaders[0]);
    }
    return out;
}

/**
 * The music plan of every arrival in use (script-model/door-music.ts): `continue` only when every exit
 * that runs it (followers and detours included) leaves a room with the arrival room's song and does not
 * fade it, and the arrival's own prep does not fade it either.
 */
export function planArrivalMusic(rom: ScriptRom, graph: WorldGraph, extracted: readonly ExtractedExit[], exitToArrival: ReadonlyMap<number, number>): Map<number, MusicPlan> {
    const byId = new Map(extracted.map((e) => [e.edgeId, e]));
    const realMap = (m: number): number => graph.rooms[m]?.realMapId ?? m;
    const plans = new Map<number, MusicPlan>();
    for (const ex of extracted) {
        const arrId = exitToArrival.get(ex.edgeId) ?? ex.edgeId;
        const arr = byId.get(arrId);
        if (!arr || plans.get(arrId) === 'restart') continue;
        const keeps = !arr.prepFadesMusic && [ex.edgeId, ...ex.followers].every((id) => connectionMusic(rom, graph.edges[id], arr.targetMap, realMap) === 'continue');
        plans.set(arrId, keeps ? 'continue' : 'restart');
    }
    return plans;
}
