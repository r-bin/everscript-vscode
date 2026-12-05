// Ownership: connection classification, 1:1 door-pair matching (geometry & selector),
// shuffle-pool assignment, and cutscene-chain tracing for the Evermore World Graph. Pure.

import type {
    ConnectionKind, CutsceneChain, EdgeSourceKind, ShufflePool, SvgRect, WorldDoorPair, WorldEdge,
} from './world-graph-types';

const WINDWALKER_ALL = new Set([0x04, 0x36, 0x39, 0x3A, 0x46]);
const CUTSCENE_ONLY_MAPS = new Set([0x02, 0x31, 0x32, 0x53, 0x61]);
const PYRAMID_MAPS = new Set([0x06, 0x55, 0x56]);
const SHARED_INTERIOR_MAPS = new Set([0x35, 0x48, 0x51, 0x63, 0x74, 0x7D]);
const SELECTOR_ADDR_SET = new Set([0x234B, 0x234C, 0x234D, 0x234E, 0x2357, 0x2358, 0x24C3, 0x24FD]);
const WW_SELECTOR_ADDRS = new Set([0x237B, 0x237D]);
const PAIR_DIST_MAX = 14;
const hex2 = (n: number): string => '0x' + n.toString(16).padStart(2, '0').toUpperCase();

function shortRoomName(fullName: string): string {
    const parts = fullName.split(' › ').map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 3) return parts.slice(2).join(' › ');
    if (parts.length === 2) return parts[1];
    return fullName;
}

function rectDist(x: number, y: number, r: SvgRect): number {
    const dx = x < r.x1 ? r.x1 - x : x > r.x2 ? x - r.x2 : 0;
    const dy = y < r.y1 ? r.y1 - y : y > r.y2 ? y - r.y2 : 0;
    return Math.hypot(dx, dy);
}

/** Classify the physical/script mechanism connecting two rooms. */
export function classifyConnectionKind(input: {
    sourceMap: number;
    targetMap: number;
    sourceKind: EdgeSourceKind;
    reason: string;
    bidirectional: boolean;
    hasReverseRoom: boolean;
    selectorAddrs: readonly number[];
    selectorStrings: readonly string[];
    hookMask?: number;
}): ConnectionKind {
    if (input.sourceKind === 'attach_script') {
        if (((input.hookMask ?? 0) & 0x0300) !== 0) return 'boss_death_exit';
        if (PYRAMID_MAPS.has(input.sourceMap) && PYRAMID_MAPS.has(input.targetMap)) return 'character_switch';
        return 'escape_hook';
    }
    if (input.sourceMap === input.targetMap) return 'self_loop';
    if (input.sourceKind === 'enter') return 'cutscene_chain';
    const isWw = WINDWALKER_ALL.has(input.sourceMap) && WINDWALKER_ALL.has(input.targetMap)
        && (input.selectorAddrs.some((a) => WW_SELECTOR_ADDRS.has(a))
            || input.selectorStrings.some((s) => s.includes('WW ') || s.includes('0x237b') || s.includes('0x237d')));
    if (isWw) return 'windwalker_flight';
    if (input.sourceKind === 'b-trigger') return 'interactive_door';
    if (input.reason === 'cutscene_transition') return 'cutscene_door';
    if (input.selectorAddrs.some((a) => SELECTOR_ADDR_SET.has(a))) return 'selector_portal';
    if (!input.bidirectional && !input.hasReverseRoom) return 'one_way_drop';
    if (input.reason === 'exit_conditional') return 'conditional_door';
    return 'static_door';
}

export function shufflePoolOf(edge: { sourceMap: number; targetMap: number; kind: ConnectionKind; bidirectional: boolean }): ShufflePool {
    if (edge.kind === 'self_loop') return 'self_loop';
    if (edge.kind === 'cutscene_chain' || CUTSCENE_ONLY_MAPS.has(edge.sourceMap) || CUTSCENE_ONLY_MAPS.has(edge.targetMap)) {
        return 'cutscene_excluded';
    }
    if (edge.kind === 'boss_death_exit' || edge.kind === 'escape_hook' || edge.kind === 'character_switch') return 'special_hook';
    if (edge.kind === 'windwalker_flight') return 'windwalker';
    if (edge.kind === 'one_way_drop') return 'one_way';
    if (edge.kind === 'selector_portal') return 'selector_hub';
    if (SHARED_INTERIOR_MAPS.has(edge.sourceMap) || SHARED_INTERIOR_MAPS.has(edge.targetMap)) return 'shared_interior';
    if (edge.bidirectional) return 'coupled_door';
    return 'one_way';
}

/** Pair bidirectional trigger edges by SVG trigger proximity and by Metroplex selector. */
export function pairDoorEdges(
    edges: WorldEdge[],
    roomRects: ReadonlyMap<number, ReadonlyMap<string, SvgRect>>,
): WorldDoorPair[] {
    const trigEdges = edges.filter((e) => (e.sourceKind === 'step-on' || e.sourceKind === 'b-trigger') && e.sourceMap !== e.targetMap);
    const bestGeo = new Map<number, number>();
    for (const e of trigEdges) {
        const revs = trigEdges.filter((r) => r.sourceMap === e.targetMap && r.targetMap === e.sourceMap);
        let bestD = Infinity;
        let bestId = -1;
        const targetRects = roomRects.get(e.targetMap);
        for (const r of revs) {
            for (const idx of r.triggerIndices) {
                const rect = targetRects?.get(`${r.sourceKind}:${idx}`);
                if (!rect) continue;
                const d = rectDist(e.tileX, e.tileY, rect);
                if (d < bestD) { bestD = d; bestId = r.id; }
            }
        }
        if (bestD <= PAIR_DIST_MAX && bestId >= 0) bestGeo.set(e.id, bestId);
    }

    const doorPairs: WorldDoorPair[] = [];
    for (const [idA, idB] of bestGeo) {
        if (idA >= idB || bestGeo.get(idB) !== idA) continue;
        const a = edges[idA], b = edges[idB];
        a.bidirectional = true; a.pairedEdgeId = idB; a.pairMethod = 'geometry';
        b.bidirectional = true; b.pairedEdgeId = idA; b.pairMethod = 'geometry';
        doorPairs.push({ id: doorPairs.length, edgeA: idA, edgeB: idB, mapA: a.sourceMap, mapB: a.targetMap, method: 'geometry', clean: a.splitClean && b.splitClean });
    }

    // Selector-based pairing for Metroplex ducts (0x48) where external entrances share (15, 17).
    for (const e of trigEdges) {
        if (e.pairedEdgeId !== null || e.targetMap !== 0x48) continue;
        const revs = trigEdges.filter((r) => r.pairedEdgeId === null && r.sourceMap === 0x48 && r.targetMap === e.sourceMap);
        if (revs.length === 1) {
            const r = revs[0];
            e.bidirectional = true; e.pairedEdgeId = r.id; e.pairMethod = 'selector';
            r.bidirectional = true; r.pairedEdgeId = e.id; r.pairMethod = 'selector';
            doorPairs.push({ id: doorPairs.length, edgeA: e.id, edgeB: r.id, mapA: e.sourceMap, mapB: r.sourceMap, method: 'selector', clean: e.splitClean && r.splitClean });
        }
    }

    // Intra-room chamber pairing (e.g. 0x3C Volcano, 0x4B Oglin Cave) — kept outside doorPairs so rando counts stay unchanged.
    const intraEdges = edges.filter((e) =>
        (e.sourceKind === 'step-on' || e.sourceKind === 'b-trigger') && e.sourceMap === e.targetMap && e.rectSvg && rectDist(e.tileX, e.tileY, e.rectSvg) > 6,
    );
    const bestIntra = new Map<number, number>();
    for (const e of intraEdges) {
        const targetRects = roomRects.get(e.sourceMap);
        let bestD = Infinity, bestId = -1;
        for (const r of intraEdges) {
            if (r.id === e.id || r.sourceMap !== e.sourceMap) continue;
            for (const idx of r.triggerIndices) {
                const rect = targetRects?.get(`${r.sourceKind}:${idx}`);
                if (!rect) continue;
                const d = rectDist(e.tileX, e.tileY, rect);
                if (d < bestD) { bestD = d; bestId = r.id; }
            }
        }
        if (bestD <= PAIR_DIST_MAX && bestId >= 0) bestIntra.set(e.id, bestId);
    }
    for (const [idA, idB] of bestIntra) {
        if (idA >= idB || bestIntra.get(idB) !== idA) continue;
        const a = edges[idA], b = edges[idB];
        a.bidirectional = true; a.pairedEdgeId = idB; a.pairMethod = 'geometry';
        b.bidirectional = true; b.pairedEdgeId = idA; b.pairMethod = 'geometry';
    }

    return doorPairs;
}

/** Trace connected strings of cutscene / boss-death transitions across rooms. */
export function traceCutsceneChains(
    edges: readonly Pick<WorldEdge, 'id' | 'sourceMap' | 'targetMap' | 'kind'>[],
    nameOf: (mapId: number) => string,
): CutsceneChain[] {
    const chainEdges = edges.filter((e) => e.kind === 'cutscene_chain' || e.kind === 'boss_death_exit');
    const out = new Map<number, typeof chainEdges>();
    const inDeg = new Map<number, number>();
    const nodes = new Set<number>();
    for (const e of chainEdges) {
        if (e.sourceMap === e.targetMap) continue;
        nodes.add(e.sourceMap);
        nodes.add(e.targetMap);
        inDeg.set(e.targetMap, (inDeg.get(e.targetMap) ?? 0) + 1);
        const list = out.get(e.sourceMap) ?? [];
        if (!list.some((x) => x.targetMap === e.targetMap && x.kind === e.kind)) list.push(e);
        out.set(e.sourceMap, list);
    }

    const roots = [...nodes].filter((n) => (inDeg.get(n) ?? 0) === 0 || CUTSCENE_ONLY_MAPS.has(n)).sort((a, b) => a - b);
    const raw: Array<{ rooms: number[]; edgeIds: number[]; kinds: ConnectionKind[] }> = [];
    const dfs = (cur: number, rooms: number[], edgeIds: number[], kinds: ConnectionKind[], seen: Set<number>) => {
        const nexts = (out.get(cur) ?? []).filter((e) => !seen.has(e.targetMap));
        if (nexts.length === 0 || rooms.length >= 10) {
            if (edgeIds.length >= 2 || (edgeIds.length === 1 && (CUTSCENE_ONLY_MAPS.has(rooms[0]) || CUTSCENE_ONLY_MAPS.has(rooms[1])))) {
                raw.push({ rooms, edgeIds, kinds });
            }
            return;
        }
        for (const e of nexts) {
            const ns = new Set(seen);
            ns.add(e.targetMap);
            dfs(e.targetMap, [...rooms, e.targetMap], [...edgeIds, e.id], [...kinds, e.kind], ns);
        }
    };
    for (const r of roots) dfs(r, [r], [], [], new Set([r]));

    const seenSig = new Set<string>();
    const unique = raw.filter((c) => {
        const sig = c.edgeIds.join('->');
        if (seenSig.has(sig)) return false;
        seenSig.add(sig);
        return true;
    }).sort((a, b) => b.edgeIds.length - a.edgeIds.length || a.rooms[0] - b.rooms[0]);

    const kept: CutsceneChain[] = [];
    for (const c of unique) {
        const sig = c.edgeIds.join(',');
        if (kept.some((k) => k.edgeIds.join(',').includes(sig))) continue;
        kept.push({
            id: kept.length,
            label: `${hex2(c.rooms[0])} ${shortRoomName(nameOf(c.rooms[0]))} → ${hex2(c.rooms[c.rooms.length - 1])} ${shortRoomName(nameOf(c.rooms[c.rooms.length - 1]))}`,
            rooms: c.rooms, edgeIds: c.edgeIds, kinds: c.kinds,
        });
    }
    return kept;
}
