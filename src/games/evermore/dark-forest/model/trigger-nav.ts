// Ownership: obstacle-avoiding 2D pathfinder inside room 0x22.
// Touching any step-on trigger immediately fires it and leaves the room, so a valid walk to a
// target trigger must route around all other triggers (and standing inside a trigger cannot reach
// any other trigger). Pure TypeScript: zero ROM/VS Code/DOM dependencies.

import type { StepTrigger } from './oob';

const OOB_ROOM_W = 58 * 16; // 928px (ROOM22_OOB_CROP x2=57)
const OOB_ROOM_H = 46 * 16; // 736px (ROOM22_OOB_CROP y2=45)

const CORNER_PAD = 2;
const OBS_PAD = 0.25;
const EDGE_INSET = 2;

export interface TriggerPath {
    reachable: boolean;
    distPx: number;
    touchX: number;
    touchY: number;
    walkPath: [number, number][];
}

function pointInRect(x: number, y: number, x1: number, y1: number, x2: number, y2: number): boolean {
    return x >= x1 && x <= x2 && y >= y1 && y <= y2;
}

/** Exact Liang-Barsky segment vs closed AABB intersection test. */
function segmentIntersectsRect(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    rx1: number,
    ry1: number,
    rx2: number,
    ry2: number,
): boolean {
    const dx = bx - ax;
    const dy = by - ay;
    let t0 = 0;
    let t1 = 1;
    const checks: [number, number][] = [
        [-dx, ax - rx1],
        [dx, rx2 - ax],
        [-dy, ay - ry1],
        [dy, ry2 - ay],
    ];
    for (const [p, q] of checks) {
        if (p === 0) {
            if (q < 0) return false;
        } else {
            const r = q / p;
            if (p < 0) {
                if (r > t1) return false;
                if (r > t0) t0 = r;
            } else {
                if (r < t0) return false;
                if (r < t1) t1 = r;
            }
        }
    }
    return t0 <= t1;
}

function clamp(v: number, lo: number, hi: number): number {
    return Math.max(lo, Math.min(hi, v));
}

function candidateTouches(ux: number, uy: number, t: StepTrigger): [number, number][] {
    const x1 = t.px1;
    const y1 = t.py1;
    const x2 = t.px2;
    const y2 = t.py2;
    const ix1 = Math.min(x2, x1 + EDGE_INSET);
    const ix2 = Math.max(x1, x2 - EDGE_INSET);
    const iy1 = Math.min(y2, y1 + EDGE_INSET);
    const iy2 = Math.max(y1, y2 - EDGE_INSET);
    return [
        [clamp(ux, x1, x2), clamp(uy, y1, y2)],
        [clamp(ux, ix1, ix2), y1],
        [clamp(ux, ix1, ix2), y2],
        [x1, clamp(uy, iy1, iy2)],
        [x2, clamp(uy, iy1, iy2)],
        [(x1 + x2) / 2, y1],
        [(x1 + x2) / 2, y2],
        [x1, (y1 + y2) / 2],
        [x2, (y1 + y2) / 2],
    ];
}

export class TriggerNavMesh {
    private readonly corners: [number, number][] = [];
    private readonly adj: { to: number; dist: number }[][] = [];
    private readonly posByIndex = new Map<number, number>();
    private readonly cache = new Map<string, Map<number, TriggerPath>>();

    constructor(readonly triggers: readonly StepTrigger[]) {
        triggers.forEach((t, pos) => this.posByIndex.set(t.index, pos));

        // 4 outer corners around every trigger, kept inside room bounds and clear of all triggers.
        const raw: [number, number][] = [];
        for (const t of triggers) {
            raw.push(
                [t.px1 - CORNER_PAD, t.py1 - CORNER_PAD],
                [t.px2 + CORNER_PAD, t.py1 - CORNER_PAD],
                [t.px1 - CORNER_PAD, t.py2 + CORNER_PAD],
                [t.px2 + CORNER_PAD, t.py2 + CORNER_PAD],
            );
        }
        for (const [cx, cy] of raw) {
            if (cx < 1 || cx > OOB_ROOM_W - 1 || cy < 1 || cy > OOB_ROOM_H - 1) continue;
            let blocked = false;
            for (const r of triggers) {
                if (pointInRect(cx, cy, r.px1 - OBS_PAD, r.py1 - OBS_PAD, r.px2 + OBS_PAD, r.py2 + OBS_PAD)) {
                    blocked = true;
                    break;
                }
            }
            if (!blocked) this.corners.push([cx, cy]);
        }

        const n = this.corners.length;
        for (let i = 0; i < n; i++) this.adj.push([]);
        for (let i = 0; i < n; i++) {
            const [ax, ay] = this.corners[i];
            for (let j = i + 1; j < n; j++) {
                const [bx, by] = this.corners[j];
                if (this.hitsAny(ax, ay, bx, by, -1) === 0) {
                    const d = Math.hypot(bx - ax, by - ay);
                    this.adj[i].push({ to: j, dist: d });
                    this.adj[j].push({ to: i, dist: d });
                }
            }
        }
    }

    private hitsAny(ax: number, ay: number, bx: number, by: number, ignorePos: number): number {
        let mask = 0;
        for (let k = 0; k < this.triggers.length; k++) {
            if (k === ignorePos) continue;
            const r = this.triggers[k];
            const pad = pointInRect(ax, ay, r.px1 - OBS_PAD, r.py1 - OBS_PAD, r.px2 + OBS_PAD, r.py2 + OBS_PAD)
                ? 0
                : OBS_PAD;
            if (segmentIntersectsRect(ax, ay, bx, by, r.px1 - pad, r.py1 - pad, r.px2 + pad, r.py2 + pad)) {
                mask |= (1 << k);
                if (ignorePos < 0) return mask;
            }
        }
        return mask;
    }

    private dijkstraFrom(startX: number, startY: number): { dist: Float64Array; prev: Int32Array } {
        const n = this.corners.length;
        const dist = new Float64Array(n + 1).fill(Infinity);
        const prev = new Int32Array(n + 1).fill(-1);
        const visited = new Uint8Array(n + 1);
        dist[n] = 0;

        const startEdges: { to: number; dist: number }[] = [];
        for (let i = 0; i < n; i++) {
            const [cx, cy] = this.corners[i];
            if (this.hitsAny(startX, startY, cx, cy, -1) === 0) {
                startEdges.push({ to: i, dist: Math.hypot(cx - startX, cy - startY) });
            }
        }

        for (;;) {
            let u = -1;
            let best = Infinity;
            for (let i = 0; i <= n; i++) {
                if (!visited[i] && dist[i] < best) {
                    best = dist[i];
                    u = i;
                }
            }
            if (u < 0 || !Number.isFinite(best)) break;
            visited[u] = 1;
            const edges = u === n ? startEdges : this.adj[u];
            for (const e of edges) {
                const nd = best + e.dist;
                if (nd < dist[e.to]) {
                    dist[e.to] = nd;
                    prev[e.to] = u;
                }
            }
        }
        return { dist, prev };
    }

    private buildPathFrom(startX: number, startY: number, prev: Int32Array, u: number, tx: number, ty: number): [number, number][] {
        const n = this.corners.length;
        const pts: [number, number][] = [];
        let cur = u;
        while (cur >= 0 && cur < n) {
            pts.push(this.corners[cur]);
            cur = prev[cur];
        }
        pts.push([startX, startY]);
        pts.reverse();
        const last = pts[pts.length - 1];
        if (Math.hypot(tx - last[0], ty - last[1]) > 0.25) pts.push([tx, ty]);
        return pts;
    }

    private computeFrom(startX: number, startY: number): Map<number, TriggerPath> {
        const result = new Map<number, TriggerPath>();
        const inside: StepTrigger[] = [];
        for (const t of this.triggers) {
            if (pointInRect(startX, startY, t.px1, t.py1, t.px2, t.py2)) inside.push(t);
        }
        if (inside.length > 0) {
            const insideSet = new Set(inside.map((t) => t.index));
            for (const t of this.triggers) {
                if (insideSet.has(t.index)) {
                    result.set(t.index, {
                        reachable: true,
                        distPx: 0,
                        touchX: startX,
                        touchY: startY,
                        walkPath: [[startX, startY]],
                    });
                } else {
                    result.set(t.index, {
                        reachable: false,
                        distPx: Infinity,
                        touchX: startX,
                        touchY: startY,
                        walkPath: [],
                    });
                }
            }
            return result;
        }

        const n = this.corners.length;
        const { dist, prev } = this.dijkstraFrom(startX, startY);

        for (let k = 0; k < this.triggers.length; k++) {
            const t = this.triggers[k];
            let bestDist = Infinity;
            let bestNode = -1;
            let bestTouch: [number, number] = [startX, startY];

            for (let u = 0; u <= n; u++) {
                const baseDist = dist[u];
                if (!Number.isFinite(baseDist)) continue;
                const [ux, uy] = u === n ? [startX, startY] : this.corners[u];
                for (const [tx, ty] of candidateTouches(ux, uy, t)) {
                    const segDist = Math.hypot(tx - ux, ty - uy);
                    const total = baseDist + segDist;
                    if (total >= bestDist - 1e-6) continue;
                    if (this.hitsAny(ux, uy, tx, ty, k) === 0) {
                        bestDist = total;
                        bestNode = u;
                        bestTouch = [tx, ty];
                    }
                }
            }

            if (bestNode >= 0 && Number.isFinite(bestDist)) {
                result.set(t.index, {
                    reachable: true,
                    distPx: bestDist,
                    touchX: bestTouch[0],
                    touchY: bestTouch[1],
                    walkPath: this.buildPathFrom(startX, startY, prev, bestNode, bestTouch[0], bestTouch[1]),
                });
            } else {
                result.set(t.index, {
                    reachable: false,
                    distPx: Infinity,
                    touchX: startX,
                    touchY: startY,
                    walkPath: [],
                });
            }
        }

        return result;
    }

    /** Shortest trigger-avoiding walk from `(startX, startY)` to an in-room target coordinate. */
    pathToPoint(startX: number, startY: number, targetX: number, targetY: number): {
        reachable: boolean;
        distPx: number;
        path: [number, number][];
    } {
        if (Math.hypot(targetX - startX, targetY - startY) < 0.25) {
            return { reachable: true, distPx: 0, path: [[startX, startY]] };
        }
        if (this.hitsAny(startX, startY, targetX, targetY, -1) === 0) {
            return {
                reachable: true,
                distPx: Math.hypot(targetX - startX, targetY - startY),
                path: [[startX, startY], [targetX, targetY]],
            };
        }
        for (const t of this.triggers) {
            if (pointInRect(startX, startY, t.px1, t.py1, t.px2, t.py2)) {
                return { reachable: false, distPx: Infinity, path: [] };
            }
        }
        const n = this.corners.length;
        const { dist, prev } = this.dijkstraFrom(startX, startY);
        let bestDist = Infinity;
        let bestNode = -1;
        for (let u = 0; u <= n; u++) {
            const baseDist = dist[u];
            if (!Number.isFinite(baseDist)) continue;
            const [ux, uy] = u === n ? [startX, startY] : this.corners[u];
            const total = baseDist + Math.hypot(targetX - ux, targetY - uy);
            if (total < bestDist && this.hitsAny(ux, uy, targetX, targetY, -1) === 0) {
                bestDist = total;
                bestNode = u;
            }
        }
        if (bestNode < 0 || !Number.isFinite(bestDist)) {
            return { reachable: false, distPx: Infinity, path: [] };
        }
        return {
            reachable: true,
            distPx: bestDist,
            path: this.buildPathFrom(startX, startY, prev, bestNode, targetX, targetY),
        };
    }

    pathTo(startX: number, startY: number, triggerIndex: number): TriggerPath {
        const key = `${Math.round(startX * 4)},${Math.round(startY * 4)}`;
        let map = this.cache.get(key);
        if (!map) {
            if (this.cache.size >= 512) this.cache.clear();
            map = this.computeFrom(startX, startY);
            this.cache.set(key, map);
        }
        return map.get(triggerIndex) ?? {
            reachable: false,
            distPx: Infinity,
            touchX: startX,
            touchY: startY,
            walkPath: [],
        };
    }
}

const MESH_CACHE = new WeakMap<readonly StepTrigger[], TriggerNavMesh>();

export function navMeshFor(triggers: readonly StepTrigger[]): TriggerNavMesh {
    let mesh = MESH_CACHE.get(triggers);
    if (!mesh) {
        mesh = new TriggerNavMesh(triggers);
        MESH_CACHE.set(triggers, mesh);
    }
    return mesh;
}

/** Sub-tile collision bitmap cropped to an area (`solid[r * w + c] === '1'` is solid/blocked). */
export interface TemplateCollisionGrid {
    x1: number;
    y1: number;
    w: number;
    h: number;
    subPx: number;
    solid: string;
}

/**
 * Collision-aware 8-directional A* + corner-safe string-pulling inside a single Room 0x22 area.
 * Follows actual tile collision instead of cutting corners diagonally across walls/trees.
 */
export function findCollisionWalkPath(
    grid: TemplateCollisionGrid,
    startX: number,
    startY: number,
    targetTrig: StepTrigger,
    allTriggers: readonly StepTrigger[],
): [number, number][] | null {
    const { x1, y1, w, h, subPx, solid } = grid;
    if (w <= 0 || h <= 0 || subPx <= 0 || solid.length < w * h) return null;

    const minPx = x1 * 16;
    const minPy = y1 * 16;
    const maxPx = minPx + w * subPx;
    const maxPy = minPy + h * subPx;
    const centerOf = (c: number, r: number): [number, number] => [
        minPx + (c + 0.5) * subPx,
        minPy + (r + 0.5) * subPx,
    ];
    const inTarget = (px: number, py: number): boolean =>
        px >= targetTrig.px1 - subPx * 0.5 &&
        px <= targetTrig.px2 + subPx * 0.5 &&
        py >= targetTrig.py1 - subPx * 0.5 &&
        py <= targetTrig.py2 + subPx * 0.5;
    const hitsOtherTrigger = (px: number, py: number, pad: number): boolean => {
        for (const t of allTriggers) {
            if (t.index === targetTrig.index) continue;
            if (px >= t.px1 - pad && px <= t.px2 + pad && py >= t.py1 - pad && py <= t.py2 + pad) return true;
        }
        return false;
    };
    const isCellFree = (c: number, r: number): boolean => {
        if (c < 0 || c >= w || r < 0 || r >= h) return false;
        if (solid[r * w + c] === '1') return false;
        const [px, py] = centerOf(c, r);
        return !hitsOtherTrigger(px, py, 0.5);
    };

    const rawSc = clamp(Math.floor((startX - minPx) / subPx), 0, w - 1);
    const rawSr = clamp(Math.floor((startY - minPy) / subPx), 0, h - 1);
    let sc = rawSc;
    let sr = rawSr;
    if (!isCellFree(sc, sr)) {
        let found = false;
        for (let rad = 1; rad <= 3 && !found; rad++) {
            for (let dr = -rad; dr <= rad && !found; dr++) {
                for (let dc = -rad; dc <= rad && !found; dc++) {
                    const nc = rawSc + dc;
                    const nr = rawSr + dr;
                    if (isCellFree(nc, nr)) { sc = nc; sr = nr; found = true; }
                }
            }
        }
        if (!found) return null;
    }

    // Target goal sub-cells overlapping `targetTrig` (or clipped inside area bounds).
    const tc1 = clamp(Math.floor((targetTrig.px1 - minPx) / subPx), 0, w - 1);
    const tr1 = clamp(Math.floor((targetTrig.py1 - minPy) / subPx), 0, h - 1);
    const tc2 = clamp(Math.floor((targetTrig.px2 - 0.5 - minPx) / subPx), 0, w - 1);
    const tr2 = clamp(Math.floor((targetTrig.py2 - 0.5 - minPy) / subPx), 0, h - 1);
    const goalCx = (tc1 + tc2) / 2;
    const goalCy = (tr1 + tr2) / 2;

    const total = w * h;
    const gScore = new Float64Array(total).fill(Infinity);
    const fScore = new Float64Array(total).fill(Infinity);
    const parent = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const startIdx = sr * w + sc;
    gScore[startIdx] = 0;
    const heur = (c: number, r: number): number => {
        const dx = Math.abs(c - goalCx);
        const dy = Math.abs(r - goalCy);
        return Math.max(dx, dy) + 0.41421356 * Math.min(dx, dy);
    };
    fScore[startIdx] = heur(sc, sr);
    const open: number[] = [startIdx];

    const DIRS: readonly [number, number, number][] = [
        [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
        [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
    ];

    let goalIdx = -1;
    while (open.length > 0) {
        let bestPos = 0;
        let bestF = fScore[open[0]];
        for (let i = 1; i < open.length; i++) {
            const f = fScore[open[i]];
            if (f < bestF) { bestF = f; bestPos = i; }
        }
        const cur = open.splice(bestPos, 1)[0];
        if (closed[cur]) continue;
        closed[cur] = 1;

        const cr = Math.floor(cur / w);
        const cc = cur - cr * w;
        const [cpx, cpy] = centerOf(cc, cr);
        if (inTarget(cpx, cpy)) {
            goalIdx = cur;
            break;
        }

        for (const [dc, dr, stepCost] of DIRS) {
            const nc = cc + dc;
            const nr = cr + dr;
            if (!isCellFree(nc, nr)) continue;
            // Prevent diagonal corner cutting across solid obstacles.
            if (dc !== 0 && dr !== 0 && (!isCellFree(cc + dc, cr) || !isCellFree(cc, cr + dr))) continue;
            const nIdx = nr * w + nc;
            if (closed[nIdx]) continue;
            const ng = gScore[cur] + stepCost;
            if (ng < gScore[nIdx]) {
                gScore[nIdx] = ng;
                fScore[nIdx] = ng + heur(nc, nr);
                parent[nIdx] = cur;
                open.push(nIdx);
            }
        }
    }

    if (goalIdx < 0) return null;

    const rawPts: [number, number][] = [];
    for (let cur = goalIdx; cur >= 0; cur = parent[cur]) {
        const r = Math.floor(cur / w);
        const c = cur - r * w;
        rawPts.push(centerOf(c, r));
        if (cur === startIdx) break;
    }
    rawPts.reverse();
    rawPts[0] = [startX, startY];
    const lastPt = rawPts[rawPts.length - 1];
    rawPts[rawPts.length - 1] = [
        clamp(lastPt[0], targetTrig.px1, targetTrig.px2),
        clamp(lastPt[1], targetTrig.py1, targetTrig.py2),
    ];

    const pointClear = (px: number, py: number, isEnd: boolean): boolean => {
        if (px < minPx || px >= maxPx || py < minPy || py >= maxPy) return false;
        const pad = isEnd ? 0 : 2;
        for (const [ox, oy] of [[0, 0], [-pad, -pad], [pad, -pad], [-pad, pad], [pad, pad]]) {
            const sx = clamp(Math.floor((px + ox - minPx) / subPx), 0, w - 1);
            const sy = clamp(Math.floor((py + oy - minPy) / subPx), 0, h - 1);
            if (solid[sy * w + sx] === '1') return false;
        }
        return !hitsOtherTrigger(px, py, 0.25);
    };

    const hasLos = (ax: number, ay: number, bx: number, by: number): boolean => {
        const dist = Math.hypot(bx - ax, by - ay);
        const steps = Math.max(2, Math.ceil(dist / 2));
        for (let i = 1; i < steps; i++) {
            const t = i / steps;
            if (!pointClear(ax + (bx - ax) * t, ay + (by - ay) * t, false)) return false;
        }
        return pointClear(bx, by, true);
    };

    // Greedy line-of-sight string-pulling keeping full collision clearance.
    const smooth: [number, number][] = [rawPts[0]];
    let anchor = 0;
    while (anchor < rawPts.length - 1) {
        let next = rawPts.length - 1;
        while (next > anchor + 1 && !hasLos(rawPts[anchor][0], rawPts[anchor][1], rawPts[next][0], rawPts[next][1])) {
            next--;
        }
        smooth.push(rawPts[next]);
        anchor = next;
    }
    return smooth;
}

/** Collision-aware A* walk path from `(startX, startY)` to an in-room target coordinate (avoiding all step triggers). */
export function findCollisionWalkPathToPoint(
    grid: TemplateCollisionGrid,
    startX: number,
    startY: number,
    targetX: number,
    targetY: number,
    allTriggers: readonly StepTrigger[],
): [number, number][] | null {
    const syntheticTarget: StepTrigger = {
        index: -1,
        side: 'N',
        delta: 0,
        x1: Math.floor(targetX / 16),
        y1: Math.floor(targetY / 16),
        x2: Math.floor(targetX / 16),
        y2: Math.floor(targetY / 16),
        px1: targetX - 8,
        py1: targetY - 8,
        px2: targetX + 8,
        py2: targetY + 8,
        area: 1,
        label: 'Target',
    };
    const path = findCollisionWalkPath(grid, startX, startY, syntheticTarget, allTriggers);
    if (!path || !path.length) return null;
    path[path.length - 1] = [targetX, targetY];
    return path;
}
