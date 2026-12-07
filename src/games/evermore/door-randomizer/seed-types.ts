// Ownership: what the World tab shows of one seed (seed.ts builds it). Types only, importing nothing but
// the graph's types, so the webview can use them.

import type { WorldEdge, WorldGraph } from '../script-model/world-graph-types';

/**
 * proven: the exit was walked and the arrival worked after every departure class with exactly these
 * workarounds · untested: the workarounds were never walked as they are · failed: the walk saw it fail ·
 * unmeasured: nothing walked it (or not the US ROM) · vanilla: not shuffled.
 */
export type ConnectionProof = 'proven' | 'untested' | 'failed' | 'unmeasured' | 'vanilla';
/** two_way: X leads to Y and Y back to X · one_way: a drop shuffled among drops · follower: another trigger of the
 *  same load_map, it goes where its primary goes, or the way out of a kept detour room (the raptors fight) that
 *  goes where the branch it sits on goes · vanilla: kept by the fix plan · excluded: kept by choice. */
export type SeedMode = 'two_way' | 'one_way' | 'follower' | 'vanilla' | 'excluded';

export interface SeedSpot { map: number; tileX: number; tileY: number }

export interface SeedConnection {
    exitEdgeId: number;
    /** The edge whose arrival (moved prep + load_map) the exit now runs. */
    arrivalEdgeId: number;
    mode: SeedMode;
    /** two_way: the door that leads back. */
    returnEdgeId: number | null;
    fromMap: number;
    vanillaTo: SeedSpot;
    to: SeedSpot;
    /** Commands the run adds to every chaos arrival (the door contract's hygiene), as Everscript. */
    hygiene: string[];
    /** The arrival's chaos fix (door-fixes.ts): one line per workaround, and its commands. */
    fix: string[];
    fixOps: string[];
    proof: ConnectionProof;
    why: string[];
}

/** A graph edge as the seed wires it; `rando` is absent on edges the run does not touch. */
export type SeedEdge = WorldEdge & { rando?: SeedConnection };

export interface SeedView {
    seed: number;
    chaos: boolean;
    graph: WorldGraph & { edges: SeedEdge[] };
    connections: SeedConnection[];
    proofs: Record<ConnectionProof, number>;
    modes: Record<SeedMode, number>;
    /** Extracted doors, edges skipped by extraction (they stay vanilla), arrivals with a chaos fix. */
    extracted: number;
    skipped: number;
    fixed: number;
    measured: boolean;
    checksumValid: boolean;
    extensionBytes: number;
}
