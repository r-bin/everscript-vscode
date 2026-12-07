// Ownership: the reused maps the World tab shows as pseudo rooms (pure data; split by world-graph-split.ts).
// One map id that stands for several places: a selector cell picks the place (castle, fire pit), or each
// half of the map is its own place with its own palette set (waterfall). The Dark Forest (0x22) is split
// by world-graph-forest.ts (a maze, not a selector). Evidence: docs/scripts/reused-maps.md.

import type { ArrivalOp } from './door-contract-types';

/** One place a reused map stands for. Its pseudo map id is `realMapId << 8 | part`. */
export interface PseudoRoomPart {
    part: number;
    /** Appended to the room's name: `outside, lower half (Ebon Keep)`. */
    label: string;
    /** The selector cell's value that picks this place (selector splits). */
    value?: number;
    /** Rooms of these areas lead here when nothing else says which place (a castle door from Ebon Keep). */
    homeAreas?: readonly string[];
    /** The area this place belongs to in the graph (default: the real room's). */
    area?: string;
    /** MAP_PALETTE (`$7E2437`) per real room while here, where the enter script sets one (unset: 0, as the room loads). */
    palettes?: Readonly<Record<number, number>>;
    /** Window splits: the part of the real room that is this place, in 8px units (x2/y2 exclusive). */
    window?: { x1: number; y1: number; x2: number; y2: number };
}

export interface PseudoRoomSpec {
    /** The real rooms split the same way (one castle flag splits four maps). */
    rooms: readonly number[];
    /** Selector splits: the cell the enter script branches on (`bit` is a bit index; else a word). */
    cell?: { addr: number; bit?: number; name: string };
    /**
     * A connection that says nothing about the selector: `all` = it exists in every place (the cell keeps
     * its value from room to room, so each place has its own copy), `default` = it belongs to the first part.
     */
    unmatched: 'all' | 'default';
    /** The first part is the default. */
    parts: readonly PseudoRoomPart[];
}

export const pseudoRoomId = (realMapId: number, part: number): number => (realMapId << 8) | part;

/** The ROM map of a node id: a pseudo room's (castle side, Dark Forest part) real map, a real room itself. */
export const realMapOf = (mapId: number): number => (mapId > 0xff ? mapId >> 8 : mapId);

/**
 * LOAD_EAST_CASTLE: set → the Ebon Keep side, clear → the Ivor Tower side. Each map shows one side in the colours
 * it loads with and the other in palette set 7: 0x7B the Ivor Tower side, 0x74 / 0x7C / 0x7D the Ebon Keep side.
 */
const CASTLE: PseudoRoomSpec = {
    rooms: [0x74, 0x7b, 0x7c, 0x7d],
    cell: { addr: 0x22dd, bit: 6, name: 'LOAD_EAST_CASTLE' },
    unmatched: 'all',
    parts: [
        { part: 1, label: 'Ebon Keep', value: 1, area: 'Ebon Keep', homeAreas: ['Ebon Keep'], palettes: { 0x74: 7, 0x7c: 7, 0x7d: 7 } },
        { part: 2, label: 'Ivor Tower', value: 0, area: 'Ivor Tower', homeAreas: ['Ivor Tower'], palettes: { 0x7b: 7 } },
    ],
};

/** WINDWALKER_LOCATION_HELPER ($237D): 0 → the pit off the jungle, 1 → the pit off the swamp. */
const FIRE_PIT: PseudoRoomSpec = {
    rooms: [0x36],
    cell: { addr: 0x237d, name: 'WINDWALKER_LOCATION_HELPER' },
    unmatched: 'default',
    parts: [
        { part: 1, label: 'jungle pit', value: 0, homeAreas: ['Jungle'] },
        { part: 2, label: 'swamp pit', value: 1, homeAreas: ['Swamp'] },
    ],
};

/**
 * The room loads with MAP_PALETTE = 7 (left half); the drop behind the falls sets 0 and keeps the camera at
 * x 512..768 px (right half). x 480..512 px is the right half's rock: it shows in neither window.
 */
const WATERFALL: PseudoRoomSpec = {
    rooms: [0x6b],
    unmatched: 'default',
    parts: [
        { part: 1, label: 'right half', window: { x1: 64, y1: 0, x2: 96, y2: 68 } },
        { part: 2, label: 'left half', palettes: { 0x6b: 7 }, window: { x1: 0, y1: 0, x2: 60, y2: 68 } },
    ],
};

export const PSEUDO_ROOMS: readonly PseudoRoomSpec[] = [CASTLE, FIRE_PIT, WATERFALL];

/** The spec and part a pseudo map id stands for, or null for a real room. */
export function pseudoRoomPart(mapId: number): { spec: PseudoRoomSpec; part: PseudoRoomPart; realMapId: number } | null {
    if (mapId < 0x100) return null;
    const realMapId = mapId >> 8;
    const spec = PSEUDO_ROOMS.find((s) => s.rooms.includes(realMapId));
    const part = spec?.parts.find((p) => p.part === (mapId & 0xff));
    return spec && part ? { spec, part, realMapId } : null;
}

/**
 * What an arrival into a selector place writes so the room shows that place whatever the last room left
 * (the door randomizer: a shuffled door into the Ivor Tower side clears LOAD_EAST_CASTLE). Window places
 * and real rooms need nothing.
 */
export function pseudoRoomPlaceOps(mapId: number): ArrivalOp[] {
    const p = pseudoRoomPart(mapId);
    const cell = p?.spec.cell;
    if (!p || !cell || p.part.value === undefined) return [];
    const v = p.part.value;
    const text = `${cell.name} = ${v}; // ${p.part.label}`;
    return cell.bit !== undefined
        ? [{ kind: 'flag', addr: cell.addr, bit: cell.bit, value: v ? 1 : 0, text, item: 'selector' }]
        : [{ kind: 'word', addr: cell.addr, value: v, text, item: 'selector' }];
}
