// Ownership: splitting reused maps into pseudo rooms for WorldGraph (pure; zero VS Code/DOM).
// Each real room of a PseudoRoomSpec becomes one node per part; every connection touching it is assigned to
// a part (or copied into each part when the selector carries over from room to room). Edges keep real-room
// coordinates and scripts, so contracts and the randomizer read them unchanged.

import { shufflePoolOf } from './world-graph-pairing';
import { PSEUDO_ROOMS, pseudoRoomId, type PseudoRoomPart, type PseudoRoomSpec } from './pseudo-rooms';
import type {
    ConnectionKind, CutsceneChain, ShufflePool, WorldAct, WorldDoorPair, WorldEdge, WorldEntrance, WorldGraph, WorldNode,
} from './world-graph-types';

/** Entrances, each room's edge and entrance ids, and the stats, rebuilt for `rooms` and `edges` (ids = indices). */
export function finishSplitGraph(rooms: WorldNode[], edges: WorldEdge[], doorPairs: WorldDoorPair[], cutsceneChains: CutsceneChain[]): WorldGraph {
    const entByKey = new Map<string, WorldEntrance>();
    for (const e of edges) {
        const key = `${e.targetMap}:${e.tileX}:${e.tileY}:${e.enterDirection ?? ''}:${e.selectors.slice().sort().join(',')}`;
        let ent = entByKey.get(key);
        if (!ent) {
            ent = {
                id: entByKey.size, mapId: e.targetMap, tileX: e.tileX, tileY: e.tileY,
                enterDirection: e.enterDirection, selectors: e.selectors, coordCollision: false, incomingEdgeIds: [],
            };
            entByKey.set(key, ent);
        }
        ent.incomingEdgeIds.push(e.id);
    }
    const entrances = [...entByKey.values()];
    const coordFreq = new Map<string, number>();
    const coordKey = (ent: WorldEntrance) => `${ent.mapId}:${ent.tileX}:${ent.tileY}`;
    for (const ent of entrances) coordFreq.set(coordKey(ent), (coordFreq.get(coordKey(ent)) ?? 0) + 1);
    for (const ent of entrances) if ((coordFreq.get(coordKey(ent)) ?? 0) > 1) ent.coordCollision = true;

    for (const r of rooms) { r.outEdgeIds = []; r.inEdgeIds = []; r.entranceIds = []; }
    const roomMap = new Map(rooms.map((r) => [r.mapId, r]));
    for (const e of edges) {
        roomMap.get(e.sourceMap)?.outEdgeIds.push(e.id);
        roomMap.get(e.targetMap)?.inEdgeIds.push(e.id);
    }
    for (const ent of entrances) roomMap.get(ent.mapId)?.entranceIds.push(ent.id);
    for (const r of rooms) r.coupledCount = r.outEdgeIds.filter((id) => edges[id].bidirectional).length;

    const byKind = {} as Record<ConnectionKind, number>;
    const byAct = {} as Record<WorldAct, number>;
    const byShufflePool = {} as Record<ShufflePool, number>;
    for (const r of rooms) byAct[r.act] = (byAct[r.act] ?? 0) + 1;
    let cleanEdges = 0;
    let dirtyEdges = 0;
    for (const e of edges) {
        byKind[e.kind] = (byKind[e.kind] ?? 0) + 1;
        byShufflePool[e.shufflePool] = (byShufflePool[e.shufflePool] ?? 0) + 1;
        if (e.splitClean) cleanEdges++; else dirtyEdges++;
    }
    return {
        rooms, edges, entrances, doorPairs, cutsceneChains,
        stats: {
            totalRooms: rooms.length, totalEdges: edges.length, totalEntrances: entrances.length,
            coupledPairs: doorPairs.length, cutsceneChains: cutsceneChains.length,
            cleanEdges, dirtyEdges, byKind, byAct, byShufflePool,
        },
    };
}

/** The node of `mapId`: rooms sit at their index in a raw graph, anywhere in a split one. */
export function worldRoom(g: WorldGraph, mapId: number): WorldNode | undefined {
    const r = g.rooms[mapId];
    return r?.mapId === mapId ? r : g.rooms.find((x) => x.mapId === mapId);
}

const sameCell = (spec: PseudoRoomSpec, w: { addr: number; bit?: number }): boolean =>
    Boolean(spec.cell) && w.addr === spec.cell!.addr && (w.bit ?? -1) === (spec.cell!.bit ?? -1);

/** The selector value every way to the load requires (a precondition on the cell). */
function requiredValue(spec: PseudoRoomSpec, e: WorldEdge): number | null {
    for (const p of e.preconditions ?? []) if (p.set && sameCell(spec, p.set)) return p.set.value;
    return null;
}

/** The selector value the way to the load writes, when every variant writes the same one. */
function writtenValue(spec: PseudoRoomSpec, e: WorldEdge): number | null {
    const values = new Set<number | null>();
    for (const set of e.roomSelectorWrites ?? []) for (const w of set) if (sameCell(spec, w)) values.add(w.value);
    return values.size === 1 ? [...values][0] : null;
}

const byValue = (spec: PseudoRoomSpec, v: number | null): PseudoRoomPart | null =>
    v === null ? null : spec.parts.find((p) => p.value === v) ?? null;

const byArea = (spec: PseudoRoomSpec, room: WorldNode | undefined): PseudoRoomPart | null =>
    room ? spec.parts.find((p) => p.homeAreas?.includes(room.area)) ?? null : null;

const inWindow = (p: PseudoRoomPart, x: number, y: number): boolean =>
    Boolean(p.window) && x >= p.window!.x1 && x < p.window!.x2 && y >= p.window!.y1 && y < p.window!.y2;

const byPoint = (spec: PseudoRoomSpec, x: number, y: number): PseudoRoomPart =>
    spec.parts.find((p) => inWindow(p, x, y)) ?? spec.parts[0];

/**
 * Return a copy of `graph` where every room of `specs` (default: PSEUDO_ROOMS) is one node per part.
 * Edge ids are renumbered; a door pair whose both doors were copied is paired part by part.
 */
export function splitPseudoRooms(graph: WorldGraph, specs: readonly PseudoRoomSpec[] = PSEUDO_ROOMS): WorldGraph {
    const sceneRooms = new Set(graph.rooms.filter((r) => r.role === 'cutscene_only').map((r) => r.mapId));
    const specOf = new Map<number, PseudoRoomSpec>();
    for (const s of specs) for (const r of s.rooms) if (graph.rooms.some((n) => n.mapId === r)) specOf.set(r, s);
    if (specOf.size === 0) return graph;
    const roomById = new Map(graph.rooms.map((r) => [r.mapId, r]));

    // A window split's pseudo warps (pseudo_transition self-loops): an exit in the same script leaves from where the warp lands.
    const warpLanding = new Map<string, PseudoRoomPart>();
    for (const e of graph.edges) {
        const spec = specOf.get(e.sourceMap);
        if (spec && !spec.cell && e.sourceMap === e.targetMap && e.reason.startsWith('pseudo_transition')) {
            warpLanding.set(`${e.sourceMap}:${e.scriptEntry}`, byPoint(spec, e.tileX, e.tileY));
        }
    }

    /** The (source part, target part) copies of one edge; null = the end is a real room. */
    const copiesOf = (e: WorldEdge): Array<[PseudoRoomPart | null, PseudoRoomPart | null]> => {
        const ss = specOf.get(e.sourceMap);
        const ts = specOf.get(e.targetMap);
        if (!ss && !ts) return [[null, null]];
        // Window splits: by trigger rectangle and landing tile.
        const src = (spec: PseudoRoomSpec): PseudoRoomPart[] => {
            if (!spec.cell) {
                const warped = e.sourceMap === e.targetMap ? undefined : warpLanding.get(`${e.sourceMap}:${e.scriptEntry}`);
                if (warped) return [warped];
                const r = e.rectSvg;
                return [r ? byPoint(spec, (r.x1 + r.x2) / 2, (r.y1 + r.y2) / 2) : spec.parts[0]];
            }
            const p = byValue(spec, requiredValue(spec, e)) ?? (ts === spec ? null : byArea(spec, roomById.get(e.targetMap)));
            return p ? [p] : spec.unmatched === 'all' ? [...spec.parts] : [spec.parts[0]];
        };
        const tgt = (spec: PseudoRoomSpec, from: PseudoRoomPart | null): PseudoRoomPart[] => {
            if (!spec.cell) return [byPoint(spec, e.tileX, e.tileY)];
            const p = byValue(spec, writtenValue(spec, e)) ?? byValue(spec, requiredValue(spec, e))
                ?? (from && ss === spec ? from : null) ?? (ss === spec ? null : byArea(spec, roomById.get(e.sourceMap)));
            return p ? [p] : spec.unmatched === 'all' ? [...spec.parts] : [spec.parts[0]];
        };
        if (ss && ts) {
            const out: Array<[PseudoRoomPart, PseudoRoomPart]> = [];
            for (const s of src(ss)) for (const t of tgt(ts, ss === ts ? s : null)) {
                // The cell carries over: a copy from one place lands in the same place unless the way writes it.
                if (ss === ts && ss.cell && writtenValue(ss, e) === null && s !== t) continue;
                out.push([s, t]);
            }
            return out;
        }
        if (ss) return src(ss).map((s) => [s, null]);
        return tgt(ts!, null).map((t) => [null, t]);
    };

    const edges: WorldEdge[] = [];
    const copies = new Map<number, WorldEdge[]>();
    for (const e of graph.edges) {
        const list: WorldEdge[] = [];
        for (const [s, t] of copiesOf(e)) {
            const c: WorldEdge = { ...e, id: edges.length };
            if (s) c.sourceMap = pseudoRoomId(e.sourceMap, s.part);
            if (t) c.targetMap = pseudoRoomId(e.targetMap, t.part);
            edges.push(c);
            list.push(c);
        }
        copies.set(e.id, list);
    }

    // Pairs: a copy pairs with the copy of its partner that runs the other way between the same nodes.
    const partnerOf = (c: WorldEdge, partnerOld: number): WorldEdge | undefined =>
        copies.get(partnerOld)?.find((d) => d.sourceMap === c.targetMap && d.targetMap === c.sourceMap);
    for (const e of graph.edges) {
        for (const c of copies.get(e.id)!) {
            if (e.pairedEdgeId === null) continue;
            const d = partnerOf(c, e.pairedEdgeId);
            c.pairedEdgeId = d ? d.id : null;
            if (!d) {
                c.bidirectional = false;
                c.pairMethod = null;
                c.shufflePool = shufflePoolOf(c, sceneRooms);
            }
        }
    }
    const doorPairs: WorldDoorPair[] = [];
    for (const p of graph.doorPairs) {
        for (const a of copies.get(p.edgeA) ?? []) {
            const b = partnerOf(a, p.edgeB);
            if (b) doorPairs.push({ ...p, id: doorPairs.length, edgeA: a.id, edgeB: b.id, mapA: a.sourceMap, mapB: b.sourceMap });
        }
    }

    const rooms: WorldNode[] = [];
    for (const r of graph.rooms) {
        const spec = specOf.get(r.mapId);
        if (!spec) { rooms.push({ ...r }); continue; }
        for (const p of spec.parts) {
            const w = p.window;
            rooms.push({
                ...r,
                mapId: pseudoRoomId(r.mapId, p.part),
                realMapId: r.mapId,
                hex: `${r.hex}·${p.part}`,
                name: `${r.name} (${p.label})`,
                shortName: `${r.shortName} (${p.label})`,
                area: p.area ?? r.area,
                ...(p.palettes?.[r.mapId] !== undefined ? { palette: p.palettes[r.mapId] } : {}),
                ...(w ? { view: { ...w }, widthTiles: (w.x2 - w.x1) / 2, heightTiles: (w.y2 - w.y1) / 2 } : {}),
            });
        }
    }

    const cutsceneChains = graph.cutsceneChains.map((c) => ({
        ...c, edgeIds: c.edgeIds.flatMap((id) => (copies.get(id) ?? []).map((x) => x.id)),
    }));
    return finishSplitGraph(rooms, edges, doorPairs, cutsceneChains);
}
