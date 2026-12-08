// Ownership: types for the Evermore World Map & Door Connection Graph (pure; zero VS Code/DOM/Node deps).

export const WORLD_ACTS = ['Podunk', 'Prehistoria', 'Antiqua', 'Gothica', 'Omnitopia', 'Other'] as const;

export type WorldAct = typeof WORLD_ACTS[number];

export type RoomRole = 'normal' | 'multi_subroom_hub' | 'boss_arena' | 'windwalker_hub' | 'cutscene_only' | 'test_unused';

export type ConnectionKind =
    | 'static_door'
    | 'conditional_door'
    | 'interactive_door'
    | 'selector_portal'
    | 'cutscene_door'
    | 'cutscene_chain'
    | 'windwalker_flight'
    | 'one_way_drop'
    | 'boss_death_exit'
    | 'escape_hook'
    | 'character_switch'
    | 'self_loop';

export type ShufflePool =
    | 'coupled_door'
    | 'selector_hub'
    | 'shared_interior'
    | 'one_way'
    | 'windwalker'
    | 'cutscene_excluded'
    | 'special_hook'
    | 'self_loop';

/** The doorway pools the door randomizer may shuffle (the World tab's Randomisable filter uses the same). */
export const RANDOMISABLE_POOLS: ReadonlySet<string> = new Set<ShufflePool>(['coupled_door', 'shared_interior', 'selector_hub', 'one_way']);

export type EdgeSourceKind = 'enter' | 'step-on' | 'b-trigger' | 'attach_script';

export type ExitBlockQuality = 'good' | 'review' | 'poor' | 'na';

export interface ExitBlockAudit {
    quality: ExitBlockQuality;
    reason: string;
    hasBlock: boolean;
    blockIns: number;
    destPrepIns: number;
    departureIns: number;
    excludedIns: number;
    unknownPreOpCount: number;
    scriptTotalIns: number;
}

export type ExitScriptLineRole = 'prep' | 'anim' | 'excluded' | 'unknown' | 'context';

export interface ExitScriptLine {
    line: number;
    addr: number;
    indent: number;
    text: string;
    role: ExitScriptLineRole;
    note?: string;
}

export interface EdgeExitScript {
    edgeId: number;
    scriptEntry: number;
    changeMapAt: number;
    audit: ExitBlockAudit;
    exitScript: ExitScriptLine[];
    blockLines: ExitScriptLine[];
    contextLines: ExitScriptLine[];
    contextTruncated?: boolean;
}

export interface SvgRect {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
}

export interface WorldEdge {
    id: number;
    sourceMap: number;
    targetMap: number;
    kind: ConnectionKind;
    sourceKind: EdgeSourceKind;
    triggerIndices: number[];
    scriptEntry: number;
    changeMapAt: number;
    rectSvg?: SvgRect;
    tileX: number;
    tileY: number;
    enterDirection: number | null;
    selectors: string[];
    guards: string[];
    splitClean: boolean;
    unknownPreOps: string[];
    sourcePreamble?: string[];
    departure?: string[];
    destinationPrep?: string[];
    bidirectional: boolean;
    pairedEdgeId: number | null;
    pairMethod: 'geometry' | 'selector' | null;
    shufflePool: ShufflePool;
    reason: string;
    hookMask?: number;
    /** Every way to the load needs this character active ('boy' / 'dog'); null when either can take it. */
    character?: 'boy' | 'dog' | null;
    /** Conditions true on every way to the load (flags, values, room state, money), in listing notation. */
    preconditions?: EdgeConditionText[];
    /** Conditions true on some ways only (alternatives). */
    alternativeConditions?: EdgeConditionText[];
    /** Writes the destination's enter script reads before writing: which logical room / arrival (one list per variant). */
    roomSelectors?: string[][];
    /** The same writes as cells (`bit` is a bit index), so a pseudo-room split can read the value (world-graph-split.ts). */
    roomSelectorWrites?: { addr: number; bit?: number; value: number | null }[][];
    /** False when no analysed path reaches the load (conditions unknown). */
    conditionsKnown?: boolean;
    /** Exit-block detection quality audit for World tab Debug Mode. */
    exitBlock?: ExitBlockAudit;
    /** Why the randomizer may keep this door vanilla by choice (door-exclusions.ts); set by the World tab host. */
    randoExclusions?: { kind: 'dog_only' | 'boss_room'; reason: string }[];
    /**
     * The door walk's key (door-walk.ts `doorKey`) when a split edge stands for a raw edge it draws
     * elsewhere: the Dark Forest's arrivals land on a maze cell, its exits leave from one.
     */
    walkKey?: string;
}

export interface EdgeConditionText {
    kind: 'flag' | 'value' | 'room' | 'currency';
    text: string;
    /** A write that makes it hold (edge-conditions.ts `PreconditionWrite`): the door walk sets gates with it. */
    set?: { addr: number; bit?: number; width?: 1 | 2; value: number };
}

export interface WorldEntrance {
    id: number;
    mapId: number;
    tileX: number;
    tileY: number;
    enterDirection: number | null;
    selectors: string[];
    coordCollision: boolean;
    incomingEdgeIds: number[];
}

export interface WorldDoorPair {
    id: number;
    edgeA: number;
    edgeB: number;
    mapA: number;
    mapB: number;
    method: 'geometry' | 'selector';
    clean: boolean;
}

export interface CutsceneChain {
    id: number;
    label: string;
    rooms: number[];
    edgeIds: number[];
    kinds: ConnectionKind[];
    handoffs?: string[];
    triggerStart?: boolean;
}

export interface WorldInvariants {
    setsDogBreed: boolean;
    setsCurrency: boolean;
    setsPacified: boolean;
    setsMapPalette: boolean;
    setsMusicVolume: boolean;
    touchesPartySplit: boolean;
}

export interface WorldNode {
    mapId: number;
    /** Underlying ROM room id when this node is a pseudo-room split from a real room (e.g. Dark Forest parts -> 0x22). */
    realMapId?: number;
    /** A pseudo room's palette set (MAP_PALETTE, `$7E2437`) when it differs from what the room loads with. */
    palette?: number;
    /** A pseudo room that is a window of its real room: the window in 8px units (x2/y2 exclusive); edges keep real-room coordinates. */
    view?: SvgRect;
    hex: string;
    name: string;
    shortName: string;
    act: WorldAct;
    /** The act's own dog form and currency, as most enter scripts of the act write them (world-graph.ts `actStates`). */
    actState?: { dogForm?: number; currency?: number };
    area: string;
    role: RoomRole;
    hasEnter: boolean;
    originX: number;
    originY: number;
    widthTiles?: number;
    heightTiles?: number;
    selectorsRead: string[];
    /** The handshake cells the enter script reads: `"addr"` or `"addr:bit"` (door-contract.ts matches writes to them). */
    selectorCellsRead?: string[];
    /** Every save-area cell the enter script reads (`"addr"` / `"addr:bit"`). */
    cellsRead?: string[];
    /** The enter script starts a song itself. */
    startsMusic?: boolean;
    invariants: WorldInvariants | null;
    checksInAnimation: boolean;
    checksChangeMusic: boolean;
    outEdgeIds: number[];
    inEdgeIds: number[];
    entranceIds: number[];
    coupledCount: number;
}

export interface WorldGraphStats {
    totalRooms: number;
    totalEdges: number;
    totalEntrances: number;
    coupledPairs: number;
    cutsceneChains: number;
    cleanEdges: number;
    dirtyEdges: number;
    byKind: Record<ConnectionKind, number>;
    byAct: Record<WorldAct, number>;
    byShufflePool: Record<ShufflePool, number>;
}

export interface WorldGraph {
    rooms: WorldNode[];
    edges: WorldEdge[];
    entrances: WorldEntrance[];
    doorPairs: WorldDoorPair[];
    cutsceneChains: CutsceneChain[];
    stats: WorldGraphStats;
}
