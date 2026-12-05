// Ownership: zero-overlap, crossing-minimizing 2D port-aware component placement for Map Atlas.
// Pure DOM-free geometry helper imported by world-atlas-layout.dom.ts.

import type { WorldEdge, WorldNode } from '../../script-model/world-graph-types';

export const ATLAS_GAP = 56;
export const ATLAS_MIN_GAP = 36;

export interface SolverBox {
    x: number;
    y: number;
    w: number;
    h: number;
    cx: number;
    cy: number;
    imgY: number;
    imgW: number;
    imgH: number;
}

export interface PlacedComponent<T extends SolverBox> {
    boxes: Array<{ id: number; box: T }>;
    w: number;
    h: number;
}

interface WeightedEdge {
    e: WorldEdge;
    w: number;
}

interface Seg2D {
    s: number;
    t: number;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    w: number;
}

function edgeWeight(e: WorldEdge): number {
    if (e.kind === 'static_door') return e.bidirectional ? 10 : 6;
    if (e.kind === 'conditional_door' || e.kind === 'interactive_door') return 7;
    if (e.kind === 'selector_portal' || e.kind === 'cutscene_door') return 3;
    if (e.kind === 'one_way_drop') return 2;
    return 0.4;
}

function overlapsAny(
    x: number, y: number, w: number, h: number,
    placed: ReadonlyArray<{ id: number; box: SolverBox }>, skipId = -1,
): boolean {
    for (const item of placed) {
        if (item.id === skipId) continue;
        const b = item.box;
        if (x < b.x + b.w + ATLAS_MIN_GAP && x + w + ATLAS_MIN_GAP > b.x && y < b.y + b.h + ATLAS_MIN_GAP && y + h + ATLAS_MIN_GAP > b.y) {
            return true;
        }
    }
    return false;
}

function ccw(p1x: number, p1y: number, p2x: number, p2y: number, p3x: number, p3y: number): boolean {
    return (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
}

function segCross(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): boolean {
    return ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) && ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy);
}

function segHitsBox(ax: number, ay: number, bx: number, by: number, box: SolverBox): boolean {
    const minX = Math.min(ax, bx), maxX = Math.max(ax, bx);
    const minY = Math.min(ay, by), maxY = Math.max(ay, by);
    if (maxX <= box.x + 2 || minX >= box.x + box.w - 2 || maxY <= box.y + 2 || minY >= box.y + box.h - 2) return false;
    const x0 = box.x + 2, y0 = box.y + 2, x1 = box.x + box.w - 2, y1 = box.y + box.h - 2;
    return segCross(ax, ay, bx, by, x0, y0, x1, y0) || segCross(ax, ay, bx, by, x1, y0, x1, y1) ||
        segCross(ax, ay, bx, by, x1, y1, x0, y1) || segCross(ax, ay, bx, by, x0, y1, x0, y0);
}

/** Deduplicate 1:1 paired edges and lay out every connected component within one Act without overlaps. */
export function placeActComponents<T extends SolverBox>(
    list: readonly WorldNode[],
    rawActEdges: readonly WorldEdge[],
    makeBox: (r: WorldNode, x: number, y: number) => T,
    portOn: (box: T, e: WorldEdge, isSrc: boolean) => { x: number; y: number },
): PlacedComponent<T>[] {
    const byId = new Map<number, WorldNode>(list.map((r) => [r.mapId, r]));
    const seenEdge = new Set<number>();
    const actEdges: WeightedEdge[] = [];
    for (const e of rawActEdges) {
        if (e.sourceMap === e.targetMap || seenEdge.has(e.id)) continue;
        seenEdge.add(e.id);
        if (e.pairedEdgeId !== null) seenEdge.add(e.pairedEdgeId);
        actEdges.push({ e, w: edgeWeight(e) });
    }

    const adj = new Map<number, Array<{ peer: number; le: WeightedEdge; isSrc: boolean }>>();
    for (const le of actEdges) {
        (adj.get(le.e.sourceMap) ?? (() => { const l: Array<{ peer: number; le: WeightedEdge; isSrc: boolean }> = []; adj.set(le.e.sourceMap, l); return l; })()).push({ peer: le.e.targetMap, le, isSrc: true });
        (adj.get(le.e.targetMap) ?? (() => { const l: Array<{ peer: number; le: WeightedEdge; isSrc: boolean }> = []; adj.set(le.e.targetMap, l); return l; })()).push({ peer: le.e.sourceMap, le, isSrc: false });
    }

    const wDeg = (id: number) => (adj.get(id) ?? []).reduce((s, x) => s + x.le.w, 0);
    const sorted = [...list].sort((a, b) => {
        const pa = a.role === 'multi_subroom_hub' ? -1 : 0;
        const pb = b.role === 'multi_subroom_hub' ? -1 : 0;
        return (pb - pa) || (wDeg(b.mapId) - wDeg(a.mapId)) || (a.mapId - b.mapId);
    });

    const placedAll = new Set<number>();
    const components: PlacedComponent<T>[] = [];

    for (const seed of sorted) {
        if (placedAll.has(seed.mapId)) continue;
        const compIds = new Set<number>([seed.mapId]);
        const q = [seed.mapId];
        while (q.length) {
            const u = q.shift()!;
            for (const n of adj.get(u) ?? []) {
                if (!compIds.has(n.peer) && !placedAll.has(n.peer)) { compIds.add(n.peer); q.push(n.peer); }
            }
        }
        for (const id of compIds) placedAll.add(id);

        const compMap = new Map<number, T>();
        const compList: Array<{ id: number; box: T }> = [];
        const compEdges = actEdges.filter((le) => compIds.has(le.e.sourceMap) && compIds.has(le.e.targetMap));
        const placedIds = new Set<number>([seed.mapId]);
        const seedBox = makeBox(seed, 0, 0);
        compMap.set(seed.mapId, seedBox);
        compList.push({ id: seed.mapId, box: seedBox });

        const buildSegs = (excludeId: number): Seg2D[] => {
            const segs: Seg2D[] = [];
            for (const le of compEdges) {
                if (le.e.sourceMap === excludeId || le.e.targetMap === excludeId) continue;
                const a = compMap.get(le.e.sourceMap), b = compMap.get(le.e.targetMap);
                if (!a || !b) continue;
                const p1 = portOn(a, le.e, true), p2 = portOn(b, le.e, false);
                segs.push({ s: le.e.sourceMap, t: le.e.targetMap, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, w: le.w });
            }
            return segs;
        };

        const scorePos = (
            vNode: WorldNode, cx: number, cy: number, v0: T,
            links: ReadonlyArray<{ peer: number; le: WeightedEdge; isSrc: boolean }>,
            otherSegs: readonly Seg2D[], skipId: number,
        ): number => {
            if (overlapsAny(cx, cy, v0.w, v0.h, compList, skipId)) return Infinity;
            const cb = makeBox(vNode, cx, cy);
            let cost = 0;
            for (const lk of links) {
                const uBox = compMap.get(lk.peer)!;
                const pV = portOn(cb, lk.le.e, lk.isSrc), pU = portOn(uBox, lk.le.e, !lk.isSrc);
                cost += Math.hypot(pV.x - pU.x, pV.y - pU.y) * (0.5 + lk.le.w * 0.25);
                for (const es of otherSegs) {
                    if (es.s === lk.peer || es.t === lk.peer) continue;
                    if (segCross(pV.x, pV.y, pU.x, pU.y, es.x1, es.y1, es.x2, es.y2)) cost += 900 * Math.min(lk.le.w, es.w);
                }
                for (const ob of compList) {
                    if (ob.id === skipId || ob.id === lk.peer) continue;
                    if (segHitsBox(pV.x, pV.y, pU.x, pU.y, ob.box)) cost += 600 * lk.le.w;
                }
            }
            return cost;
        };

        // Stage 1: weighted best-first tangent placement
        while (placedIds.size < compIds.size) {
            let bestId = -1, bestScore = -1;
            for (const cid of compIds) {
                if (placedIds.has(cid)) continue;
                let sc = 0;
                for (const n of adj.get(cid) ?? []) if (placedIds.has(n.peer)) sc += n.le.w;
                if (sc > bestScore || (sc === bestScore && (bestId < 0 || cid < bestId))) { bestScore = sc; bestId = cid; }
            }
            const vNode = byId.get(bestId)!;
            const v0 = makeBox(vNode, 0, 0);
            const links = (adj.get(bestId) ?? []).filter((n) => placedIds.has(n.peer));
            const existingSegs = buildSegs(-1);
            const cands: Array<[number, number]> = [];
            const add = (x: number, y: number) => cands.push([Math.round(x), Math.round(y)]);

            for (const lk of links) {
                const uBox = compMap.get(lk.peer)!;
                const uPt = portOn(uBox, lk.le.e, !lk.isSrc), vPt = portOn(v0, lk.le.e, lk.isSrc);
                add(uBox.x + uBox.w + ATLAS_GAP, uPt.y - vPt.y);
                add(uBox.x - v0.w - ATLAS_GAP, uPt.y - vPt.y);
                add(uPt.x - vPt.x, uBox.y + uBox.h + ATLAS_GAP);
                add(uPt.x - vPt.x, uBox.y - v0.h - ATLAS_GAP);
                add(uBox.x + uBox.w + ATLAS_GAP, uBox.y);
                add(uBox.x + uBox.w + ATLAS_GAP, uBox.y + uBox.h - v0.h);
                add(uBox.x - v0.w - ATLAS_GAP, uBox.y);
                add(uBox.x - v0.w - ATLAS_GAP, uBox.y + uBox.h - v0.h);
                add(uBox.x, uBox.y + uBox.h + ATLAS_GAP);
                add(uBox.x + uBox.w - v0.w, uBox.y + uBox.h + ATLAS_GAP);
                add(uBox.x, uBox.y - v0.h - ATLAS_GAP);
                add(uBox.x + uBox.w - v0.w, uBox.y - v0.h - ATLAS_GAP);
            }

            const refLink = links.slice().sort((a, b) => b.le.w - a.le.w)[0];
            const refU = refLink ? compMap.get(refLink.peer)! : seedBox;
            const refUPt = refLink ? portOn(refU, refLink.le.e, !refLink.isSrc) : { x: refU.cx, y: refU.cy };
            const refVPt = refLink ? portOn(v0, refLink.le.e, refLink.isSrc) : { x: v0.cx, y: v0.cy };
            for (const { box: b } of compList) {
                add(b.x + b.w + ATLAS_GAP, refUPt.y - refVPt.y);
                add(b.x - v0.w - ATLAS_GAP, refUPt.y - refVPt.y);
                add(refUPt.x - refVPt.x, b.y + b.h + ATLAS_GAP);
                add(refUPt.x - refVPt.x, b.y - v0.h - ATLAS_GAP);
                add(b.x + b.w + ATLAS_GAP, b.y);
                add(b.x - v0.w - ATLAS_GAP, b.y);
                add(b.x, b.y + b.h + ATLAS_GAP);
                add(b.x, b.y - v0.h - ATLAS_GAP);
            }

            let bestCost = Infinity, bestX = 0, bestY = 0;
            for (const [cx, cy] of cands) {
                const c = scorePos(vNode, cx, cy, v0, links, existingSegs, -1);
                if (c < bestCost) { bestCost = c; bestX = cx; bestY = cy; }
            }
            if (!Number.isFinite(bestCost)) {
                bestX = Math.max(...compList.map((b) => b.box.x + b.box.w)) + ATLAS_GAP;
                bestY = 0;
            }
            const placed = makeBox(vNode, bestX, bestY);
            compMap.set(bestId, placed);
            compList.push({ id: bestId, box: placed });
            placedIds.add(bestId);
        }

        // Stage 2: 2-pass coordinate refinement against all placed rooms & crossings
        for (let pass = 0; pass < 2 && compList.length > 2; pass++) {
            for (const cid of compIds) {
                const vNode = byId.get(cid)!;
                const cur = compMap.get(cid)!;
                const links = (adj.get(cid) ?? []).filter((n) => compIds.has(n.peer));
                if (!links.length) continue;
                const otherSegs = buildSegs(cid);
                let bestCost = scorePos(vNode, cur.x, cur.y, cur, links, otherSegs, cid);
                let bestX = cur.x, bestY = cur.y;
                for (const lk of links) {
                    const uBox = compMap.get(lk.peer)!;
                    const uPt = portOn(uBox, lk.le.e, !lk.isSrc), vPt = portOn(makeBox(vNode, 0, 0), lk.le.e, lk.isSrc);
                    for (const [rx, ry] of [
                        [uBox.x + uBox.w + ATLAS_GAP, uPt.y - vPt.y],
                        [uBox.x - cur.w - ATLAS_GAP, uPt.y - vPt.y],
                        [uPt.x - vPt.x, uBox.y + uBox.h + ATLAS_GAP],
                        [uPt.x - vPt.x, uBox.y - cur.h - ATLAS_GAP],
                    ]) {
                        const cx = Math.round(rx), cy = Math.round(ry);
                        const c = scorePos(vNode, cx, cy, cur, links, otherSegs, cid);
                        if (c + 1 < bestCost) { bestCost = c; bestX = cx; bestY = cy; }
                    }
                }
                if (bestX !== cur.x || bestY !== cur.y) {
                    const nb = makeBox(vNode, bestX, bestY);
                    compMap.set(cid, nb);
                    const idx = compList.findIndex((item) => item.id === cid);
                    if (idx >= 0) compList[idx] = { id: cid, box: nb };
                }
            }
        }

        const minX = Math.min(...compList.map((b) => b.box.x));
        const minY = Math.min(...compList.map((b) => b.box.y));
        const maxX = Math.max(...compList.map((b) => b.box.x + b.box.w));
        const maxY = Math.max(...compList.map((b) => b.box.y + b.box.h));
        components.push({
            boxes: compList.map((b) => ({ id: b.id, box: makeBox(byId.get(b.id)!, b.box.x - minX, b.box.y - minY) })),
            w: maxX - minX,
            h: maxY - minY,
        });
    }

    components.sort((a, b) => b.boxes.length - a.boxes.length || b.w * b.h - a.w * a.h);
    return components;
}
