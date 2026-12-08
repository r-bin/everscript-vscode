// Ownership: which randomisable doors the door randomizer leaves in place by choice (not because they
// cannot move): doors only the Dog can take, and doors of boss rooms. Both are on by default, in the
// randomizer (tools/door-randomizer) and in the World tab's Door Rando view. Pure.
// docs/door-randomizer/door-fixes.md §4.7.

import type { DoorVerdict } from './door-contract-types';
import type { WorldEdge, WorldGraph } from './world-graph-types';

export type DoorExclusionKind = 'dog_only' | 'boss_room';

export interface DoorExclusion {
    kind: DoorExclusionKind;
    /** Why, in one line, for the spoiler, the report and the World tab. */
    reason: string;
}

export interface DoorExclusionOptions {
    /** Keep doors only the Dog can take (vents, Dog mazes) and their way back. Default true. */
    dogOnly: boolean;
    /** Keep the doors into and out of boss rooms. Default true. */
    bossRooms: boolean;
}

export const DEFAULT_DOOR_EXCLUSIONS: Readonly<DoorExclusionOptions> = { dogOnly: true, bossRooms: true };

/**
 * Rooms built for a boss fight, by real room id. Evidence (2026-12-07, US ROM): the room's scripts attach
 * a death handler (`0x3F attach_script`, mask 0x0200) to an entity they spawn, and that handler sets the
 * fight's "defeated" flag or leaves the room. Rooms where such a handler only guards a hub (the Caves
 * hub 0x35, the Metroplex tunnels 0x48, the alarm room 0x00, the jail 0x7E) are not listed. The graph's
 * `boss_arena` role (a death handler that leaves the room) and the walk's "arrival starts a boss fight"
 * count as well (isBossRoom). Written by hand: what the scripts say and what a derivation still needs,
 * docs/door-randomizer/world-from-scripts.md §2.1.
 */
const BOSS_ROOMS: ReadonlySet<number> = new Set([
    0x09, // Nobilia square fight
    0x18, // Bugmuck chamber
    0x19, // Chessboard
    0x1D, // Colosseum arena
    0x20, // Dark Forest clearing
    0x2A, // Halls of Collosia boss room
    0x2C, // Halls of Collosia south-east
    0x37, // Gomi's tower
    0x3F, // Volcano boss chamber
    0x45, // Omnitopia secret boss room
    0x46, // Omnitopia lab and ship
    0x4A, // Omnitopia final boss room
    0x55, // Pyramid bottom level
    0x58, // Pyramid boss room
    0x5C, // Jungle fight
    0x5E, // Ebon Keep front room
    0x6D, // Aquagoth chamber
    0x77, // Ivor Tower puppet show
]);

const BOSS_FIGHT_ARRIVAL = 'arrival starts a boss fight';
const DOG_ONLY_ENTRANCE = 'Dog-only entrance';

/** Real room id of a node (Dark Forest parts map back to their room). */
function realRoom(g: WorldGraph, mapId: number): number {
    const r = g.rooms[mapId]?.mapId === mapId ? g.rooms[mapId] : g.rooms.find((x) => x.mapId === mapId);
    return r?.realMapId ?? mapId;
}

function isBossRoom(g: WorldGraph, mapId: number): boolean {
    const r = g.rooms[mapId]?.mapId === mapId ? g.rooms[mapId] : g.rooms.find((x) => x.mapId === mapId);
    return r?.role === 'boss_arena' || BOSS_ROOMS.has(realRoom(g, mapId));
}

const roomLabel = (g: WorldGraph, mapId: number): string => {
    const r = g.rooms[mapId]?.mapId === mapId ? g.rooms[mapId] : g.rooms.find((x) => x.mapId === mapId);
    return r ? `${r.hex} ${r.shortName}` : `0x${mapId.toString(16)}`;
};

/** Why one direction of a door is Dog-only, or null. */
function dogOnlyWhy(e: WorldEdge, v: DoorVerdict | null): string | null {
    if (e.character === 'dog') return 'only the Dog can take this exit';
    if (v?.entrance?.reason === DOG_ONLY_ENTRANCE) return 'the walk reached this entrance with the Dog only';
    return null;
}

/**
 * Every exclusion that applies to one transition, whatever the options (the World tab toggles them).
 * A coupled door is Dog-only when either direction is: the Dog leaves a vent the Boy cannot enter, and
 * the vent's way back must stay with it.
 */
export function doorExclusions(g: WorldGraph, e: WorldEdge, verdicts: ReadonlyMap<number, DoorVerdict>): DoorExclusion[] {
    const out: DoorExclusion[] = [];
    const p = e.pairedEdgeId !== null && g.edges[e.pairedEdgeId]?.pairedEdgeId === e.id ? g.edges[e.pairedEdgeId] : null;
    const own = dogOnlyWhy(e, verdicts.get(e.id) ?? null);
    const back = p ? dogOnlyWhy(p, verdicts.get(p.id) ?? null) : null;
    if (own) out.push({ kind: 'dog_only', reason: `Dog-only door: ${own}` });
    else if (back) out.push({ kind: 'dog_only', reason: `Dog-only door: the way back (#${p!.id}): ${back}` });
    const boss = [e.sourceMap, e.targetMap].find((m) => isBossRoom(g, m));
    if (boss !== undefined) out.push({ kind: 'boss_room', reason: `boss room ${roomLabel(g, boss)}` });
    else if (verdicts.get(e.id)?.entrance?.reason === BOSS_FIGHT_ARRIVAL) out.push({ kind: 'boss_room', reason: 'the arrival starts a boss fight' });
    return out;
}

/** The first exclusion the options turn on, or null: the randomizer keeps this transition vanilla. */
export function doorExclusion(
    g: WorldGraph,
    e: WorldEdge,
    verdicts: ReadonlyMap<number, DoorVerdict>,
    opts: Readonly<DoorExclusionOptions> = DEFAULT_DOOR_EXCLUSIONS,
): DoorExclusion | null {
    return pickExclusion(doorExclusions(g, e, verdicts), opts);
}

/** The first of `list` the options turn on. */
function pickExclusion(list: readonly DoorExclusion[] | undefined, opts: Readonly<DoorExclusionOptions>): DoorExclusion | null {
    return list?.find((x) => (x.kind === 'dog_only' ? opts.dogOnly : opts.bossRooms)) ?? null;
}
