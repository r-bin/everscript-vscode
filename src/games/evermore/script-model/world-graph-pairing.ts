// Ownership: connection classification, 1:1 door-pair matching (geometry & selector),
// shuffle-pool assignment, and cutscene-chain tracing for the Evermore World Graph. Pure.

import type {
    ConnectionKind, CutsceneChain, EdgeSourceKind, ShufflePool, SvgRect, WorldDoorPair, WorldEdge,
} from './world-graph-types';

// Hand-curated room and cell sets: the scripts do not derive them yet. What the scripts say instead,
// and why these are not replaced yet: docs/door-randomizer/world-from-scripts.md §2.
/** Rooms whose sub-rooms share one interior map (§2.2). */
const SHARED_INTERIOR_MAPS = new Set([0x35, 0x48, 0x51, 0x63, 0x74, 0x7D]);
/** Rooms whose enter script picks a sub-room by a selector cell (§2.2). */
export const MULTI_SUBROOM_HUBS: ReadonlySet<number> = new Set([0x35, 0x3E, 0x48, 0x51, 0x63, 0x74, 0x7D]);
/** The selector cells of those hubs (§2.2). */
const SELECTOR_ADDR_SET = new Set([0x234B, 0x234C, 0x234D, 0x234E, 0x2357, 0x2358, 0x24C3, 0x24FD]);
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
    pairMethod?: 'geometry' | 'selector' | null;
    isCutsceneDetour?: boolean;
    hookMask?: number;
    /** The way to `load_map` runs the mode-7 flight (opcode 0x99): a Windwalker flight. */
    runsFlight?: boolean;
    /** The way to `load_map` writes a cell both rooms' enter scripts read: the two maps are one split place (the pyramid's Boy and Dog halves). */
    sharesSplitState?: boolean;
}): ConnectionKind {
    if (input.sourceKind === 'attach_script') {
        if (((input.hookMask ?? 0) & 0x0300) !== 0) return 'boss_death_exit';
        if (input.sharesSplitState) return 'character_switch';
        return 'escape_hook';
    }
    if (input.sourceMap === input.targetMap) return 'self_loop';
    if (input.sourceKind === 'enter') return 'cutscene_chain';
    if (input.runsFlight) return 'windwalker_flight';
    if (input.isCutsceneDetour) return 'cutscene_chain';
    if (input.sourceKind === 'b-trigger') return 'interactive_door';
    if (input.reason === 'cutscene_transition') return 'cutscene_door';
    if (
        input.selectorAddrs.some((a) => SELECTOR_ADDR_SET.has(a))
        && (MULTI_SUBROOM_HUBS.has(input.targetMap) || input.pairMethod === 'selector')
    ) return 'selector_portal';
    if (!input.bidirectional && !input.hasReverseRoom) return 'one_way_drop';
    if (input.reason === 'exit_conditional') return 'conditional_door';
    return 'static_door';
}

/** `sceneRooms`: rooms no trigger leads into or out of (world-graph.ts `sceneOnlyRooms`). */
export function shufflePoolOf(
    edge: { sourceMap: number; targetMap: number; kind: ConnectionKind; bidirectional: boolean },
    sceneRooms: ReadonlySet<number> = new Set(),
): ShufflePool {
    if (edge.kind === 'self_loop') return 'self_loop';
    if (edge.kind === 'cutscene_chain' || sceneRooms.has(edge.sourceMap) || sceneRooms.has(edge.targetMap)) {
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

function parseSelectorWrite(raw: string): { name: string; value: number; text: string } | null {
    const eq = raw.indexOf('=');
    if (eq < 0) return null;
    const name = raw.slice(0, eq).replace(/^\((?:Byte|Word|Bit)\)/i, '').trim();
    const rhs = raw.slice(eq + 1).trim();
    const value = rhs.startsWith('0x') || rhs.startsWith('0X') ? parseInt(rhs, 16) : Number(rhs);
    return Number.isFinite(value) ? { name, value, text: `${name}=${value}` } : null;
}

function unwrapGuardExpr(raw: string): { expr: string; wantTrue: boolean } | null {
    const trimmed = raw.trim();
    const negIf = trimmed.match(/^if!\s*\((.+)\)\s*goto\s+\$[0-9a-fA-F:]+;?$/s);
    if (negIf) return { expr: negIf[1].trim(), wantTrue: true };
    const posIf = trimmed.match(/^if\s*\((.+)\)\s*goto\s+\$[0-9a-fA-F:]+;?$/s);
    if (posIf) return { expr: posIf[1].trim(), wantTrue: false };
    return { expr: trimmed, wantTrue: true };
}

function parseGuardEquality(guard: string): { name: string; value: number; op: '==' | '!=' } | null {
    const u = unwrapGuardExpr(guard);
    if (!u) return null;
    const eq = u.expr.match(/^(.+?)\s*==\s*(0x[0-9a-fA-F]+|\d+)$/);
    if (eq) {
        const name = eq[1].replace(/^\((?:Byte|Word|Bit)\)/i, '').trim();
        const rhs = eq[2];
        const value = rhs.startsWith('0x') || rhs.startsWith('0X') ? parseInt(rhs, 16) : Number(rhs);
        if (!Number.isFinite(value)) return null;
        return { name, value, op: u.wantTrue ? '==' : '!=' };
    }
    const single = u.expr.replace(/^!\s*/, '').replace(/^\((?:Byte|Word|Bit)\)/i, '').trim();
    if (single && !/[&|<>!=]/.test(single) && !single.startsWith('arg[')) {
        const isNeg = u.expr.trim().startsWith('!');
        const wantSet = isNeg ? !u.wantTrue : u.wantTrue;
        return { name: single, value: wantSet ? 1 : 0, op: '==' };
    }
    return null;
}

const BOILERPLATE_PREP_PREFIXES = ['set_dir', 'IN_ANIMATION', 'STOP_', 'LOAD_MAP', 'FADE_', 'palette'];
const BOILERPLATE_GUARD_RE = /in animation|CHANGE MUSIC|\bdebug\b|arg\[|\$22ee/i;

function persistentWritesOf(edge: { selectors?: readonly string[]; destinationPrep?: readonly string[] }): Array<{ name: string; value: number; text: string }> {
    const byName = new Map<string, { name: string; value: number; text: string }>();
    for (const s of edge.selectors ?? []) {
        const w = parseSelectorWrite(s);
        if (w) byName.set(w.name, w);
    }
    for (const op of edge.destinationPrep ?? []) {
        if (BOILERPLATE_PREP_PREFIXES.some((p) => op.startsWith(p))) continue;
        const w = parseSelectorWrite(op);
        if (w) byName.set(w.name, w);
    }
    return [...byName.values()];
}

function conciseGuardLabel(guard: string): string | null {
    if (BOILERPLATE_GUARD_RE.test(guard)) return null;
    const g = parseGuardEquality(guard);
    if (g) {
        if (g.op === '==' && (g.value === 0 || g.value === 1) && !g.name.toLowerCase().includes('house to enter')) {
            return g.value === 0 ? `!${g.name}` : g.name;
        }
        return `${g.name} ${g.op} 0x${g.value.toString(16)}`;
    }
    const u = unwrapGuardExpr(guard);
    if (!u || BOILERPLATE_GUARD_RE.test(u.expr)) return null;
    return u.wantTrue ? u.expr : `!(${u.expr})`;
}

function formatHandoff(edge: { guards?: readonly string[]; selectors?: readonly string[]; destinationPrep?: readonly string[] }): string {
    const checks = [...new Set((edge.guards ?? []).map(conciseGuardLabel).filter((x): x is string => Boolean(x)))].slice(0, 4);
    const writes = persistentWritesOf(edge).map((w) => w.text);
    if (checks.length && writes.length) return `if ${checks.join(', ')} → sets ${writes.join(', ')}`;
    if (writes.length) return `sets ${writes.join(', ')}`;
    if (checks.length) return `if ${checks.join(', ')}`;
    return 'auto enter redirect';
}

/**
 * Identify unpaired trigger edges whose non-zero selector write matches an enter redirect guard in targetMap.
 * `flights`: the Windwalker flights (their landing selector is not a detour).
 */
export function findCutsceneDetourEdgeIds(
    edges: readonly Pick<WorldEdge, 'id' | 'sourceMap' | 'targetMap' | 'sourceKind' | 'bidirectional' | 'selectors' | 'guards'>[],
    flights: ReadonlySet<number> = new Set(),
): Set<number> {
    const enterByRoom = new Map<number, Array<typeof edges[number]>>();
    for (const e of edges) {
        if (e.sourceKind !== 'enter' || e.sourceMap === e.targetMap) continue;
        const list = enterByRoom.get(e.sourceMap) ?? [];
        list.push(e);
        enterByRoom.set(e.sourceMap, list);
    }
    const detours = new Set<number>();
    for (const e of edges) {
        if ((e.sourceKind !== 'step-on' && e.sourceKind !== 'b-trigger') || e.bidirectional || e.sourceMap === e.targetMap) continue;
        if (flights.has(e.id)) continue;
        const writes = e.selectors.map(parseSelectorWrite).filter((w): w is NonNullable<typeof w> => w !== null && w.value !== 0);
        if (writes.length === 0) continue;
        const targetEnters = enterByRoom.get(e.targetMap) ?? [];
        const matches = targetEnters.some((re) =>
            re.guards.some((gStr) => {
                const g = parseGuardEquality(gStr);
                return g !== null && g.op === '==' && writes.some((w) => w.name === g.name && w.value === g.value);
            }),
        );
        if (matches) detours.add(e.id);
    }
    return detours;
}

function isSubpath(sub: readonly number[], full: readonly number[]): boolean {
    if (sub.length > full.length) return false;
    for (let i = 0; i <= full.length - sub.length; i++) {
        if (sub.every((v, j) => full[i + j] === v)) return true;
    }
    return false;
}

/** Trace connected strings of cutscene / boss-death transitions across rooms with persistent WRAM compatibility. */
export function traceCutsceneChains(
    edges: readonly (Pick<WorldEdge, 'id' | 'sourceMap' | 'targetMap' | 'kind'> & Partial<Pick<WorldEdge, 'sourceKind' | 'selectors' | 'guards' | 'destinationPrep'>>)[],
    nameOf: (mapId: number) => string,
    /** Rooms only scenes pass through (world-graph.ts `sceneOnlyRooms`): a chain may start there. */
    sceneRooms: ReadonlySet<number> = new Set(),
): CutsceneChain[] {
    const chainEdges = edges.filter((e) => e.kind === 'cutscene_chain' || e.kind === 'boss_death_exit');
    const out = new Map<number, typeof chainEdges>();
    const inDeg = new Map<number, number>();
    const nodes = new Set<number>();
    const edgeById = new Map(chainEdges.map((e) => [e.id, e]));
    for (const e of chainEdges) {
        if (e.sourceMap === e.targetMap) continue;
        nodes.add(e.sourceMap);
        nodes.add(e.targetMap);
        inDeg.set(e.targetMap, (inDeg.get(e.targetMap) ?? 0) + 1);
        const list = out.get(e.sourceMap) ?? [];
        const gSig = (e.guards ?? []).join('|');
        if (!list.some((x) => x.targetMap === e.targetMap && x.kind === e.kind && (x.guards ?? []).join('|') === gSig)) list.push(e);
        out.set(e.sourceMap, list);
    }

    const roots = [...nodes].filter((n) =>
        (inDeg.get(n) ?? 0) === 0 || sceneRooms.has(n) || (out.get(n) ?? []).some((e) => e.sourceKind && e.sourceKind !== 'enter'),
    ).sort((a, b) => a - b);
    const raw: Array<{ rooms: number[]; edgeIds: number[]; kinds: ConnectionKind[]; handoffs: string[]; triggerStart: boolean }> = [];
    const compatibleNext = (
        path: readonly typeof chainEdges[number][],
        state: ReadonlyMap<string, number>,
        nextEdge: typeof chainEdges[number],
    ): boolean => {
        if (path.length > 0 && nextEdge.sourceKind && nextEdge.sourceKind !== 'enter' && nextEdge.kind !== 'boss_death_exit') return false;
        const nextGuards = (nextEdge.guards ?? []).map(parseGuardEquality).filter((g): g is NonNullable<typeof g> => g !== null);
        for (const g of nextGuards) {
            if (state.has(g.name)) {
                const cur = state.get(g.name)!;
                if (g.op === '==' && cur !== g.value) return false;
                if (g.op === '!=' && cur === g.value) return false;
            }
            if (path.length > 0 && nextEdge.sourceKind === 'enter' && g.op === '==' && g.value !== 0 && !state.has(g.name)) {
                const low = g.name.toLowerCase();
                if (low.includes('house to enter') || low.includes('cutscene script')) return false;
            }
        }
        return true;
    };

    const dfs = (
        cur: number,
        rooms: number[],
        pathEdges: typeof chainEdges,
        seen: Set<number>,
        wramState: Map<string, number>,
    ) => {
        let nexts = (out.get(cur) ?? []).filter((e) => !seen.has(e.targetMap) && compatibleNext(pathEdges, wramState, e));
        const matched = nexts.filter((e) =>
            (e.guards ?? []).some((gs) => {
                const g = parseGuardEquality(gs);
                return g !== null && g.op === '==' && g.value !== 0 && wramState.get(g.name) === g.value;
            }),
        );
        if (matched.length > 0) nexts = matched;
        if (nexts.length === 0 || rooms.length >= 10) {
            if (pathEdges.length >= 2 || (pathEdges.length === 1 && (sceneRooms.has(rooms[0]) || sceneRooms.has(rooms[1])))) {
                raw.push({
                    rooms,
                    edgeIds: pathEdges.map((e) => e.id),
                    kinds: pathEdges.map((e) => e.kind),
                    handoffs: pathEdges.map((e) => formatHandoff(e)),
                    triggerStart: Boolean(pathEdges[0]?.sourceKind && pathEdges[0].sourceKind !== 'enter'),
                });
            }
            return;
        }
        for (const e of nexts) {
            const ns = new Set(seen);
            ns.add(e.targetMap);
            const nextState = new Map(wramState);
            for (const w of persistentWritesOf(e)) nextState.set(w.name, w.value);
            dfs(e.targetMap, [...rooms, e.targetMap], [...pathEdges, e], ns, nextState);
        }
    };
    for (const r of roots) dfs(r, [r], [], new Set([r]), new Map());

    const seenSig = new Set<string>();
    const unique = raw.filter((c) => {
        const sig = c.edgeIds.join('->');
        if (seenSig.has(sig)) return false;
        seenSig.add(sig);
        return true;
    }).sort((a, b) => b.edgeIds.length - a.edgeIds.length || a.rooms[0] - b.rooms[0]);

    const kept: CutsceneChain[] = [];
    for (const c of unique) {
        if (kept.some((k) => Boolean(k.triggerStart) === c.triggerStart && isSubpath(c.edgeIds, k.edgeIds))) continue;
        const firstEdge = edgeById.get(c.edgeIds[0]);
        kept.push({
            id: kept.length,
            label: `${hex2(c.rooms[0])} ${shortRoomName(nameOf(c.rooms[0]))} → ${hex2(c.rooms[c.rooms.length - 1])} ${shortRoomName(nameOf(c.rooms[c.rooms.length - 1]))}`,
            rooms: c.rooms, edgeIds: c.edgeIds, kinds: c.kinds,
            handoffs: c.handoffs,
            triggerStart: c.triggerStart ?? Boolean(firstEdge?.sourceKind && firstEdge.sourceKind !== 'enter'),
        });
    }
    return kept;
}
