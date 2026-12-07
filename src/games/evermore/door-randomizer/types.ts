// Ownership: the door randomizer's result and option shapes. Types only.

import type { ArrivalWrites, DoorExclusion, DoorExclusionOptions, DoorFix, MusicPlan, PrepState, WorldGraph } from '../script-model';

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

export type PoolFilter = 'all' | 'coupled' | 'clean';

export interface DoorRandoOptions {
    offset?: string;
    chaos?: boolean;
    seed?: number | string;
    pool?: PoolFilter;
    crossActFix?: boolean;
    /** Chaos mode: add each arrival's fix and keep scenes vanilla (door-fixes.ts). Default true. */
    fixes?: boolean;
    rooms?: number[] | null;
    /** Chaos mode: doors kept vanilla by choice (door-exclusions.ts); both on by default. */
    exclude?: Partial<DoorExclusionOptions>;
}

export interface CallSite {
    scriptEntry: number;
    changeMapAt: number;
}

export interface ExtractedExit {
    edgeId: number;
    sourceMap: number;
    targetMap: number;
    tileX: number;
    tileY: number;
    enterDirection: number | null;
    bidirectional: boolean;
    pairedEdgeId: number | null;
    shufflePool: string;
    quality: string;
    callSites: CallSite[];
    prepBytes: number[];
    loadMapBytes: number[];
    directPrepAddrs: Set<number>;
    noppedPreps: Array<{ addr: number; size: number }>;
    existingWrites: ArrivalWrites;
    /** IN_ANIMATION and the cells the prep writes (door-fixes.ts reads them). */
    prepState: PrepState;
    prepTexts: string[];
    /** Other trigger edges whose triggers reach the same load_map (one door counted twice, or several triggers with one landing). */
    followers: number[];
    /** The moved prep runs `music_fade_out` itself: the arrival cannot keep the song playing. */
    prepFadesMusic: boolean;
}

export interface SkippedExit {
    edgeId: number;
    sourceMap: number;
    targetMap: number;
    reason: string;
    detail: string;
}

export interface RelocatedAllocation {
    arrivalEdgeId: number;
    targetMap: number;
    tileX: number;
    tileY: number;
    fileOffset: number;
    busAddr: number;
    bytesLength: number;
    hygieneBytesLength: number;
    fixBytesLength: number;
}

export interface DoorRandoResult {
    image: Uint8Array;
    base: Uint8Array;
    graph: WorldGraph;
    chaos: boolean;
    seed: number;
    pool: PoolFilter;
    crossActFix: boolean;
    extensionStartOffset: number;
    extensionStartBus: number;
    extensionEndOffset: number;
    extensionBytesUsed: number;
    bankSkips: number;
    oobSkips: number;
    checksum: { checksum: number; complement: number; valid: boolean };
    extracted: ExtractedExit[];
    skipped: SkippedExit[];
    allocations: RelocatedAllocation[];
    wiring: ChaosWiring | null;
    spoiler: SpoilerEntry[];
    verifiedSites: number;
    verifiedExtScripts: number;
    /** Chaos fixes per arrival edge (empty without chaos or with fixes off). */
    fixes: Map<number, DoorFix>;
    /** Edges kept vanilla in chaos mode. */
    locked: number[];
    /** Why the chaos fix keeps an edge vanilla (scene, fight, a fix that failed its test); choices are in `excluded`. */
    lockedWhy: Map<number, string>;
    /** Chaos mode: doors kept vanilla by choice (Dog-only, boss rooms), with why. Part of `locked`. */
    excluded: Array<{ edgeId: number } & DoorExclusion>;
    /** load_map sites the trigger owns although a thread the room's enter script starts reaches them too. */
    threadShared: number;
    /** Chaos mode: kept-vanilla exits of a detour room that follow a shuffled branch (exit → the branch it follows). */
    detours: Map<number, number>;
    /** Chaos mode with hygiene: each arrival's music plan (script-model/door-music.ts); absent means restart. */
    music: Map<number, MusicPlan>;
}
