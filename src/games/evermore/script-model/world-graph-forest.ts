// Ownership: Dark Forest (room 0x22) detection & pseudo-room splitting for WorldGraph (pure; zero VS Code/DOM).
// Room 0x22 encodes a 10-wide maze in temp[1] ($7E:2835) / CUTSCENE_TRIGGER_INDEX_F7 ($7E:24F7):
//   Part 1: cells < 140 (rows 0-13), between room 0x21 (entrance) and room 0x1F west (Doubles).
//   Part 2: cells >= 140 (rows 15-18), between room 0x1F east (Bridge) and room 0x20 (Timberdrake).

import {
    Expression, Instruction, ScriptRom, Term, advance, decodeAt, facts, roomScripts, scriptInstructions, smallConstant,
} from '../script-vm';
import type {
    ConnectionKind, ShufflePool, SvgRect, WorldAct, WorldDoorPair, WorldEdge, WorldEntrance, WorldGraph, WorldNode,
} from './world-graph-types';

export const DARK_FOREST_ROOM = 0x22;
export const DARK_FOREST_PART1_ID = 0x2201;
export const DARK_FOREST_PART2_ID = 0x2202;
export const DARK_FOREST_CELL_TILES = 4;

export type ForestSide = 'N' | 'E' | 'S' | 'W';
const SIDES: readonly ForestSide[] = ['N', 'E', 'S', 'W'];
const STEP: Record<ForestSide, number> = { N: -10, E: 1, S: 10, W: -1 };

/** The 14 cell templates: room 0x22 area (1..5) and open sides. */
export const DARK_FOREST_TEMPLATES: readonly { id: number; area: number; sides: string }[] = [
    { id: 1, area: 1, sides: 'EW' }, { id: 2, area: 2, sides: 'ES' }, { id: 3, area: 3, sides: 'NS' },
    { id: 4, area: 4, sides: 'NE' }, { id: 5, area: 5, sides: 'NW' }, { id: 6, area: 1, sides: 'ESW' },
    { id: 7, area: 1, sides: 'W' }, { id: 8, area: 2, sides: 'SW' }, { id: 9, area: 2, sides: 'E' },
    { id: 10, area: 3, sides: 'NES' }, { id: 11, area: 3, sides: 'NSW' }, { id: 12, area: 4, sides: 'NEW' },
    { id: 13, area: 5, sides: 'S' }, { id: 14, area: 5, sides: 'N' },
];
const TEMPLATE_BY_ID = new Map(DARK_FOREST_TEMPLATES.map((t) => [t.id, t]));

/** Five rectangles of room 0x22 (16px tiles, inclusive), from camera sub 4 ($99:AF97). */
export const DARK_FOREST_AREAS: Record<number, { x1: number; y1: number; x2: number; y2: number }> = {
    1: { x1: 0, y1: 0, x2: 26, y2: 15 },
    2: { x1: 28, y1: 0, x2: 55, y2: 15 },
    3: { x1: 0, y1: 18, x2: 17, y2: 42 },
    4: { x1: 19, y1: 18, x2: 36, y2: 42 },
    5: { x1: 38, y1: 18, x2: 55, y2: 42 },
};

/** Object states per template (object index -> state) with sniff spots/signs hidden. */
export const DARK_FOREST_OBJECT_STATES: Record<number, Record<number, number>> = {
    1: { 0: 0, 1: 0, 18: 1, 20: 1 }, 6: { 0: 1, 1: 0, 18: 1, 20: 1 }, 7: { 0: 0, 1: 1, 18: 1, 20: 1 },
    2: { 3: 0, 2: 1, 18: 1, 21: 1 }, 8: { 2: 3, 3: 1, 21: 1 }, 9: { 2: 2, 3: 0, 21: 1 },
    3: { 4: 0, 5: 0, 22: 1 }, 10: { 4: 0, 5: 1, 22: 1 }, 11: { 4: 1, 5: 0, 22: 1 },
    4: { 6: 0, 7: 0 }, 12: { 6: 0, 7: 1 },
    5: { 8: 0, 19: 0, 23: 1 }, 13: { 8: 1, 19: 1, 23: 1 }, 14: { 8: 2, 19: 0, 23: 1 },
};

export interface DarkForestExit {
    cell: number;
    side: ForestSide;
    to: number;
    part: 1 | 2;
    targetMap: number | null;
    tileX: number;
    tileY: number;
    changeMapAt: number;
}

export interface DarkForestPartBounds {
    part: 1 | 2;
    minCol: number;
    maxCol: number;
    minRow: number;
    maxRow: number;
    cols: number;
    rows: number;
    widthTiles: number;
    heightTiles: number;
}

export interface DarkForestLayout {
    roomChange: number;
    cells: Map<number, number>;
    exits: DarkForestExit[];
    part1: DarkForestPartBounds;
    part2: DarkForestPartBounds;
}

const OP_JUMP_IF_FALSE = 0x09;
const OP_WRITE_TEMP_WORD = 0x19;
const OP_LOAD_MAP = 0x22;
const OP_CALL = 0x29;
const SUB_TEMP_WORD_SIGNED = 0x0d;
const SUB_LOCAL_WORD_SIGNED = 0x12;
const SUB_EQ = 0x22;
const SUB_BIT_OR = 0x25;
const SUB_OR = 0x27;
const SUB_PUSH = 0x29;

function constOf(t: Term): number | null {
    const small = smallConstant(t.subOp);
    if (small !== null) return small;
    const v = t.value ?? 0;
    if (t.subOp === 0x01) return (v | 0xff00) - 0x10000;
    if (t.subOp === 0x02 || t.subOp === 0x04) return v;
    if (t.subOp === 0x03) return v - 0x10000;
    return null;
}

const exprOf = (ins: Instruction): Expression | null => {
    const o = ins.operands.find((x) => x.k === 'E');
    return o && o.k === 'E' ? o.expr : null;
};

const isCellRead = (t: Term): boolean =>
    (t.subOp === SUB_LOCAL_WORD_SIGNED && t.value === 0) || (t.subOp === SUB_TEMP_WORD_SIGNED && t.value === 1);

function cellList(e: Expression): number[] | null {
    const out: number[] = [];
    const t = e.terms;
    for (let i = 0; i < t.length;) {
        const s = t[i].subOp;
        if (s === SUB_PUSH || s === SUB_OR || s === SUB_BIT_OR) { i++; continue; }
        if (!isCellRead(t[i]) || t[i + 1]?.subOp !== SUB_PUSH || t[i + 3]?.subOp !== SUB_EQ) return null;
        const c = t[i + 2] ? constOf(t[i + 2]) : null;
        if (c === null) return null;
        out.push(c);
        i += 4;
    }
    return out.length ? out : null;
}

const isTemplateWrite = (i: Instruction): boolean =>
    i.opcode === OP_WRITE_TEMP_WORD && i.operands[0]?.k === 'u16' && i.operands[0].value === 5;

const isRedirect = (sr: ScriptRom, at: number): boolean => {
    const i = decodeAt(sr, at);
    return i.opcode === OP_CALL && i.target !== null && i.target >= 0xa00000;
};

function neighbourCell(cell: number, side: ForestSide): number | null {
    const col = ((cell % 10) + 10) % 10;
    if ((side === 'E' && col === 9) || (side === 'W' && col === 0)) return null;
    return cell + STEP[side];
}

function computePartBounds(cells: ReadonlyMap<number, number>, part: 1 | 2): DarkForestPartBounds {
    let minCol = Infinity, maxCol = -Infinity, minRow = Infinity, maxRow = -Infinity;
    for (const c of cells.keys()) {
        if ((part === 1 && c >= 140) || (part === 2 && c < 140)) continue;
        const col = ((c % 10) + 10) % 10;
        const row = Math.floor(c / 10);
        if (col < minCol) minCol = col;
        if (col > maxCol) maxCol = col;
        if (row < minRow) minRow = row;
        if (row > maxRow) maxRow = row;
    }
    if (!Number.isFinite(minCol)) {
        return { part, minCol: 0, maxCol: 0, minRow: 0, maxRow: 0, cols: 1, rows: 1, widthTiles: DARK_FOREST_CELL_TILES, heightTiles: DARK_FOREST_CELL_TILES };
    }
    const cols = maxCol - minCol + 1;
    const rows = maxRow - minRow + 1;
    return {
        part, minCol, maxCol, minRow, maxRow, cols, rows,
        widthTiles: cols * DARK_FOREST_CELL_TILES,
        heightTiles: rows * DARK_FOREST_CELL_TILES,
    };
}

/** Read room 0x22's Dark Forest maze cells and exits from the ROM, or null if room 0x22 is not the forest. */
export function readDarkForestLayout(sr: ScriptRom): DarkForestLayout | null {
    try {
        const room = roomScripts(sr, DARK_FOREST_ROOM);
        const steps = room.triggers.filter((t) => t.kind === 'step');
        if (steps.length === 0) return null;
        const calls = new Set(steps.map((t) => scriptInstructions(sr, t.script).find((x) => x.opcode === OP_CALL)?.target ?? 0));
        if (calls.size !== 1 || calls.has(0)) return null;
        const roomChange = [...calls][0];

        let at = roomChange;
        let chainAt = 0;
        for (let guard = 0; guard < 80 && !chainAt; guard++) {
            const i = decodeAt(sr, at);
            const e = i.opcode === OP_JUMP_IF_FALSE ? exprOf(i) : null;
            if ((e && cellList(e) && isTemplateWrite(decodeAt(sr, i.next))) || isRedirect(sr, at)) chainAt = at;
            else at = i.next;
        }
        if (!chainAt) return null;

        let listAt = isRedirect(sr, chainAt) ? decodeAt(sr, chainAt).target! : chainAt;
        const cells = new Map<number, number>();
        for (let guard = 0; guard < 64; guard++) {
            const jump = decodeAt(sr, listAt);
            const e = jump.opcode === OP_JUMP_IF_FALSE ? exprOf(jump) : null;
            const cl = e ? cellList(e) : null;
            if (!cl || jump.target === null) break;
            const act = decodeAt(sr, jump.next);
            if (!isTemplateWrite(act)) break;
            const kExpr = exprOf(act);
            const k = kExpr ? constOf(kExpr.terms[0]) : null;
            if (k !== null) for (const c of cl) if (!cells.has(c)) cells.set(c, k);
            listAt = jump.target;
        }
        if (cells.size === 0) return null;

        const exitTargets = new Map<number, { targetMap: number; tileX: number; tileY: number; changeMapAt: number }>();
        for (let p = roomChange; p < chainAt;) {
            const i = decodeAt(sr, p);
            const e = i.opcode === OP_JUMP_IF_FALSE ? exprOf(i) : null;
            const one = e ? cellList(e) : null;
            if (e && one && one.length === 1) {
                let q = i.next;
                for (let k = 0; k < 4; k++) {
                    const a = decodeAt(sr, q);
                    if (a.opcode === OP_LOAD_MAP) {
                        const f = facts(a);
                        if (f.k === 'changeMap' && f.map !== null) {
                            exitTargets.set(one[0], { targetMap: f.map, tileX: f.x, tileY: f.y, changeMapAt: a.address });
                        }
                        break;
                    }
                    q = advance(q, a.size);
                }
            }
            p = i.next;
        }

        const exits: DarkForestExit[] = [];
        for (const [c, t] of cells) {
            const tpl = TEMPLATE_BY_ID.get(t);
            if (!tpl) continue;
            for (const d of tpl.sides as Iterable<ForestSide>) {
                const n = neighbourCell(c, d);
                if (n !== null && cells.has(n)) continue;
                const to = c + STEP[d];
                const info = exitTargets.get(to);
                exits.push({
                    cell: c,
                    side: d,
                    to,
                    part: c < 140 ? 1 : 2,
                    targetMap: info?.targetMap ?? null,
                    tileX: info?.tileX ?? 0,
                    tileY: info?.tileY ?? 0,
                    changeMapAt: info?.changeMapAt ?? 0,
                });
            }
        }

        const part1 = computePartBounds(cells, 1);
        const part2 = computePartBounds(cells, 2);
        return { roomChange, cells, exits, part1, part2 };
    } catch {
        return null;
    }
}

function exitTriggerRect(ex: DarkForestExit, bounds: DarkForestPartBounds): SvgRect {
    const lc = (((ex.cell % 10) + 10) % 10) - bounds.minCol;
    const lr = Math.floor(ex.cell / 10) - bounds.minRow;
    const u = DARK_FOREST_CELL_TILES * 2; // 8px units per cell
    const x0 = lc * u;
    const y0 = lr * u;
    if (ex.side === 'N') return { x1: x0 + 2, y1: y0, x2: x0 + 6, y2: y0 + 2 };
    if (ex.side === 'S') return { x1: x0 + 2, y1: y0 + u - 2, x2: x0 + 6, y2: y0 + u };
    if (ex.side === 'W') return { x1: x0, y1: y0 + 2, x2: x0 + 2, y2: y0 + 6 };
    return { x1: x0 + u - 2, y1: y0 + 2, x2: x0 + u, y2: y0 + 6 };
}

function entranceTileXY(ex: DarkForestExit, bounds: DarkForestPartBounds): { tileX: number; tileY: number } {
    const lc = (((ex.cell % 10) + 10) % 10) - bounds.minCol;
    const lr = Math.floor(ex.cell / 10) - bounds.minRow;
    const u = DARK_FOREST_CELL_TILES * 2;
    const cx = lc * u + u / 2;
    const cy = lr * u + u / 2;
    if (ex.side === 'N') return { tileX: cx, tileY: cy - 1 };
    if (ex.side === 'S') return { tileX: cx, tileY: cy + 1 };
    if (ex.side === 'W') return { tileX: cx - 1, tileY: cy };
    return { tileX: cx + 1, tileY: cy };
}

function parseArrivalSelectorValue(e: WorldEdge): number | null {
    for (const group of e.roomSelectors ?? []) {
        for (const text of group) {
            const m = text.match(/=\s*(-?\d+)/);
            if (m) return Number(m[1]);
        }
    }
    return null;
}

/**
 * Return a copy of `graph` where room 0x22 (Dark Forest) is split into 2 pseudo rooms:
 * `0x2201` (Part 1, temp[1] < 140) and `0x2202` (Part 2, temp[1] >= 140),
 * with dedicated entrances, exits, 1:1 door pairs, and maze dimensions.
 */
export function splitDarkForestGraph(graph: WorldGraph, forest: DarkForestLayout): WorldGraph {
    const orig22 = graph.rooms.find((r) => r.mapId === DARK_FOREST_ROOM);
    if (!orig22) return graph;

    const exitByTo = new Map<number, DarkForestExit>(forest.exits.map((ex) => [ex.to, ex]));
    const boundsOf = (part: 1 | 2) => (part === 1 ? forest.part1 : forest.part2);
    const pseudoIdOf = (part: 1 | 2) => (part === 1 ? DARK_FOREST_PART1_ID : DARK_FOREST_PART2_ID);

    // 1. Keep non-0x22 edges, retargeting incoming edges to 0x22 -> Part 1 or Part 2 by CUTSCENE_TRIGGER_INDEX_F7.
    const edges: WorldEdge[] = [];
    const oldToNewId = new Map<number, number>();

    for (const e of graph.edges) {
        if (e.sourceMap === DARK_FOREST_ROOM) continue;
        const copy: WorldEdge = { ...e };
        if (copy.targetMap === DARK_FOREST_ROOM) {
            const selVal = parseArrivalSelectorValue(copy);
            const matchedExit = selVal !== null ? exitByTo.get(selVal) : undefined;
            const part: 1 | 2 = matchedExit ? matchedExit.part : (selVal !== null && selVal >= 140 ? 2 : 1);
            copy.targetMap = pseudoIdOf(part);
            if (matchedExit) {
                const xy = entranceTileXY(matchedExit, boundsOf(part));
                copy.tileX = xy.tileX;
                copy.tileY = xy.tileY;
            }
            copy.bidirectional = false;
            copy.pairedEdgeId = null;
            copy.pairMethod = null;
        }
        const newId = edges.length;
        oldToNewId.set(e.id, newId);
        copy.id = newId;
        edges.push(copy);
    }

    // Remap pairedEdgeId for non-0x22 edges.
    for (const e of edges) {
        if (e.pairedEdgeId !== null) {
            e.pairedEdgeId = oldToNewId.get(e.pairedEdgeId) ?? null;
            if (e.pairedEdgeId === null) {
                e.bidirectional = false;
                e.pairMethod = null;
            }
        }
    }

    // 2. Add one dedicated outgoing edge per Dark Forest exit, paired 1:1 with its incoming edge.
    const newPairs: WorldDoorPair[] = graph.doorPairs
        .filter((p) => p.mapA !== DARK_FOREST_ROOM && p.mapB !== DARK_FOREST_ROOM)
        .map((p) => ({
            ...p,
            edgeA: oldToNewId.get(p.edgeA) ?? p.edgeA,
            edgeB: oldToNewId.get(p.edgeB) ?? p.edgeB,
        }));

    for (const ex of forest.exits) {
        if (ex.targetMap === null) continue;
        const sourceMap = pseudoIdOf(ex.part);
        const bounds = boundsOf(ex.part);
        const rectSvg = exitTriggerRect(ex, bounds);
        const outId = edges.length;

        const matchingIn = edges.find((inE) =>
            inE.targetMap === sourceMap &&
            inE.sourceMap === ex.targetMap &&
            inE.pairedEdgeId === null &&
            (parseArrivalSelectorValue(inE) === ex.to || parseArrivalSelectorValue(inE) === null),
        );

        const outEdge: WorldEdge = {
            id: outId,
            sourceMap,
            targetMap: ex.targetMap,
            kind: 'static_door',
            sourceKind: 'step-on',
            triggerIndices: [ex.cell],
            scriptEntry: forest.roomChange,
            changeMapAt: ex.changeMapAt,
            rectSvg,
            tileX: ex.tileX,
            tileY: ex.tileY,
            enterDirection: null,
            selectors: [`temp[1]=${ex.to}`],
            guards: [],
            splitClean: true,
            unknownPreOps: [],
            sourcePreamble: [],
            departure: [],
            destinationPrep: [`load_map(0x${ex.targetMap.toString(16)}, ${ex.tileX}, ${ex.tileY})`],
            bidirectional: Boolean(matchingIn),
            pairedEdgeId: matchingIn ? matchingIn.id : null,
            pairMethod: matchingIn ? 'geometry' : null,
            shufflePool: matchingIn ? 'coupled_door' : 'one_way',
            reason: 'exit_door',
            conditionsKnown: true,
        };
        edges.push(outEdge);

        if (matchingIn) {
            matchingIn.bidirectional = true;
            matchingIn.pairedEdgeId = outId;
            matchingIn.pairMethod = 'geometry';
            matchingIn.shufflePool = 'coupled_door';
            newPairs.push({
                id: newPairs.length,
                edgeA: matchingIn.id,
                edgeB: outId,
                mapA: matchingIn.sourceMap,
                mapB: sourceMap,
                method: 'geometry',
                clean: matchingIn.splitClean && outEdge.splitClean,
            });
        }
    }

    // 3. Rebuild entrances.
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
    for (const ent of entrances) coordFreq.set(`${ent.mapId}:${ent.tileX}:${ent.tileY}`, (coordFreq.get(`${ent.mapId}:${ent.tileX}:${ent.tileY}`) ?? 0) + 1);
    for (const ent of entrances) if ((coordFreq.get(`${ent.mapId}:${ent.tileX}:${ent.tileY}`) ?? 0) > 1) ent.coordCollision = true;

    // 4. Replace room 0x22 with the 2 pseudo rooms and refresh edge/entrance IDs on all rooms.
    const makePseudoNode = (part: 1 | 2): WorldNode => {
        const id = pseudoIdOf(part);
        const b = boundsOf(part);
        return {
            mapId: id,
            realMapId: DARK_FOREST_ROOM,
            hex: `0x22·${part}`,
            name: `Gothica › Dark Forest › forest (part ${part})`,
            shortName: `forest (part ${part})`,
            act: 'Gothica',
            area: 'Dark Forest',
            role: 'normal',
            hasEnter: true,
            originX: 0,
            originY: 0,
            widthTiles: b.widthTiles,
            heightTiles: b.heightTiles,
            selectorsRead: ['CUTSCENE_TRIGGER_INDEX_F7'],
            selectorCellsRead: orig22.selectorCellsRead,
            cellsRead: orig22.cellsRead,
            startsMusic: orig22.startsMusic,
            invariants: orig22.invariants,
            checksInAnimation: orig22.checksInAnimation,
            checksChangeMusic: orig22.checksChangeMusic,
            outEdgeIds: [],
            inEdgeIds: [],
            entranceIds: [],
            coupledCount: 0,
        };
    };

    const rooms: WorldNode[] = [];
    for (const r of graph.rooms) {
        if (r.mapId === DARK_FOREST_ROOM) {
            rooms.push(makePseudoNode(1), makePseudoNode(2));
        } else {
            rooms.push({ ...r, outEdgeIds: [], inEdgeIds: [], entranceIds: [], coupledCount: 0 });
        }
    }
    const roomMap = new Map(rooms.map((r) => [r.mapId, r]));
    for (const e of edges) {
        roomMap.get(e.sourceMap)?.outEdgeIds.push(e.id);
        roomMap.get(e.targetMap)?.inEdgeIds.push(e.id);
    }
    for (const ent of entrances) {
        roomMap.get(ent.mapId)?.entranceIds.push(ent.id);
    }
    for (const r of rooms) {
        r.coupledCount = r.outEdgeIds.filter((id) => edges[id].bidirectional).length;
    }

    // 5. Remap cutscene chains.
    const cutsceneChains = graph.cutsceneChains.map((c) => ({
        ...c,
        edgeIds: c.edgeIds.map((eid) => oldToNewId.get(eid)).filter((x): x is number => x !== undefined),
    }));

    // 6. Recompute stats.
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
        rooms,
        edges,
        entrances,
        doorPairs: newPairs,
        cutsceneChains,
        stats: {
            totalRooms: rooms.length,
            totalEdges: edges.length,
            totalEntrances: entrances.length,
            coupledPairs: newPairs.length,
            cutsceneChains: cutsceneChains.length,
            cleanEdges,
            dirtyEdges,
            byKind,
            byAct,
            byShufflePool,
        },
    };
}
