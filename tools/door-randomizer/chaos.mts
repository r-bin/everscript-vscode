// Chaos Mode shuffling (2-way bidirectional involution + one-way derangement),
// cross-act invariant hygiene, and spoiler formatting for the Evermore Door Randomizer.

import type { WorldEdge, WorldGraph, WorldNode } from '../../src/games/evermore/script-model';
import {
    SAVE_WRAM,
    encodeMusicFadeOut,
    encodeMusicVolume,
    encodeSaveByte,
    encodeSaveWord,
} from './bytecode.mts';

/** Dog form values written to DOG_FORM_REQUEST ($2443) per act. */
export const ACT_DOG_FORM: Readonly<Record<string, number>> = {
    Prehistoria: 2,  // Wolf
    Antiqua: 6,      // Greyhound
    Gothica: 8,      // Poodle
    Podunk: 10,      // Podunk Dog
    Omnitopia: 12,   // Toaster Dog
};

/** Currency index values written to CURRENCY_CURRENT ($2348, u8) per act. */
export const ACT_CURRENCY: Readonly<Record<string, number>> = {
    Prehistoria: 0,  // Talons
    Antiqua: 3,      // Jewels
    Gothica: 6,      // Gold Coins
    Omnitopia: 9,    // Credits
};

export interface ExistingPrepWrites {
    hasEnterDir: boolean;
    hasChangeMusic: boolean;
    hasMusicVolume: boolean;
    hasMapPalette: boolean;
    hasDogForm: boolean;
    hasCurrency: boolean;
    hasPacified: boolean;
}

export interface CoupledPairWiring {
    /** Doorway A (edge id): exiting A enters B from outside; leaving B returns to A. */
    doorA: number;
    /** Doorway B (edge id). */
    doorB: number;
}

export interface OneWayWiring {
    /** Exit edge id whose target arrival was replaced. */
    exitEdgeId: number;
    /** Arrival edge id whose landing + prep script is now executed. */
    arrivalEdgeId: number;
}

export interface ChaosWiring {
    seed: number;
    /** Map from exit edge ID -> arrival edge ID whose extension script it should call. */
    exitToArrivalEdge: Map<number, number>;
    /** Bidirectional randomized pairs (X <-> Y). */
    coupledPairs: CoupledPairWiring[];
    /** One-way / unpaired edges shuffled among themselves. */
    oneWayLinks: OneWayWiring[];
}

export interface SpoilerEntry {
    exitEdgeId: number;
    fromRoomHex: string;
    fromRoomName: string;
    fromTrigger: string;
    vanillaToHex: string;
    vanillaToName: string;
    newToHex: string;
    newToName: string;
    newTileX: number;
    newTileY: number;
    bidirectional: boolean;
    returnEdgeId: number | null;
}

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
 * Emit cross-act invariant hygiene bytecode prepended to a relocated arrival script in Chaos Mode.
 * Ensures act dog breed, currency, music fade/reload, volume, palette, pacified state, and
 * enter direction do not leak across acts when arbitrary doors are connected.
 */
export function buildCrossActHygiene(targetRoom: WorldNode | undefined, existing: ExistingPrepWrites, enterDirection: number | null = null): number[] {
    if (!targetRoom) return [];
    const bytes: number[] = [];

    // The walk-in direction belongs to the arrival. Vanilla door globals write it during the
    // departure, so an arrival without its own write inherits whatever the departure left; 0 (no
    // walk-in) strands the player on the return trigger. Write the edge's own direction.
    if (!existing.hasEnterDir) {
        bytes.push(...encodeSaveWord(SAVE_WRAM.ENTER_DIR_ADDR, enterDirection ?? 0));
    }
    if (!existing.hasMusicVolume) {
        bytes.push(...encodeMusicVolume(0xFF));
    }
    if (!existing.hasMapPalette) {
        bytes.push(...encodeSaveWord(SAVE_WRAM.MAP_PALETTE_ADDR, 0));
    }
    if (targetRoom.checksChangeMusic && !existing.hasChangeMusic) {
        bytes.push(...encodeMusicFadeOut(), ...encodeSaveWord(SAVE_WRAM.CHANGE_MUSIC_ADDR, 1));
    }
    const dogForm = ACT_DOG_FORM[targetRoom.act];
    if (dogForm !== undefined && !targetRoom.invariants?.setsDogBreed && !existing.hasDogForm) {
        bytes.push(...encodeSaveWord(SAVE_WRAM.DOG_FORM_ADDR, dogForm));
    }
    const currency = ACT_CURRENCY[targetRoom.act];
    if (currency !== undefined && !targetRoom.invariants?.setsCurrency && !existing.hasCurrency) {
        bytes.push(...encodeSaveByte(SAVE_WRAM.CURRENCY_ADDR, currency));
    }
    if (!targetRoom.invariants?.setsPacified && !existing.hasPacified) {
        bytes.push(...encodeSaveWord(SAVE_WRAM.PACIFIED_ADDR, 0));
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
): ChaosWiring {
    const rng = mulberry32(seed);
    const extractedSet = new Set(extractedEdgeIds);
    const exitToArrivalEdge = new Map<number, number>();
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

/** Format human-readable Chaos Mode spoiler log in Markdown. */
export function formatSpoilerMarkdown(
    seed: number,
    entries: readonly SpoilerEntry[],
    coupledCount: number,
    oneWayCount: number,
): string {
    const lines: string[] = [
        `# Evermore Door Randomizer — Chaos Spoiler Log`,
        '',
        `- Seed: \`${seed}\``,
        `- Coupled 2-way pairs: **${coupledCount}** (${coupledCount * 2} doors — entering and returning puts you back where you started)`,
        `- One-way doors shuffled: **${oneWayCount}**`,
        '',
        '## Coupled 2-Way Pairs & One-Way Links',
        '| Exit Edge | From Room | Trigger | Vanilla Target | Randomized Target | Landing | Mode |',
        '|---:|---|---|---|---|---|---|',
    ];
    for (const s of entries) {
        const mode = s.bidirectional ? `2-way (return #${s.returnEdgeId})` : 'one-way';
        lines.push(
            `| #${s.exitEdgeId} | \`${s.fromRoomHex}\` ${s.fromRoomName} | \`${s.fromTrigger}\` | \`${s.vanillaToHex}\` ${s.vanillaToName} | \`${s.newToHex}\` ${s.newToName} | (${s.newTileX}, ${s.newTileY}) | ${mode} |`,
        );
    }
    return lines.join('\n') + '\n';
}
