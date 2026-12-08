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

export type MovementSpeedId = 'boy-spear-run' | 'boy-sword-run' | 'boy-spear-walk' | 'dog-act3-run';

export interface MovementSpeedProfile {
    id: MovementSpeedId;
    label: string;
    ewPxPerSec: number;
    northPxPerSec: number;
    southPxPerSec: number;
    diagAxisPxPerSec: number;
}

/**
 * Verified SNES movement speeds (60 ticks/sec, docs/cheats.md § Diagonal speed boost):
 * diagonal steps apply full axis velocity on both X and Y with zero √2 scaling.
 */
export const MOVEMENT_SPEEDS: readonly MovementSpeedProfile[] = [
    {
        id: 'boy-spear-run',
        label: 'Boy · Spear / Bazooka (Run)',
        ewPxPerSec: 180,     // 3.00 px/f
        northPxPerSec: 165,  // 2.75 px/f
        southPxPerSec: 165,
        diagAxisPxPerSec: 180,
    },
    {
        id: 'boy-sword-run',
        label: 'Boy · Sword / Axe / Bone (Run)',
        ewPxPerSec: 165,     // 2.75 px/f
        northPxPerSec: 150,  // 2.50 px/f
        southPxPerSec: 150,
        diagAxisPxPerSec: 165,
    },
    {
        id: 'boy-spear-walk',
        label: 'Boy · Spear (Walk)',
        ewPxPerSec: 120,     // 2.00 px/f
        northPxPerSec: 90,   // 1.50 px/f
        southPxPerSec: 90,
        diagAxisPxPerSec: 120,
    },
    {
        id: 'dog-act3-run',
        label: 'Dog · Act 3 Poodle (Run)',
        ewPxPerSec: 150,     // 2.50 px/f
        northPxPerSec: 150,  // 2.50 px/f
        southPxPerSec: 195,  // 3.25 px/f
        diagAxisPxPerSec: 150,
    },
];

export function movementSpeedOf(id?: MovementSpeedId): MovementSpeedProfile {
    return MOVEMENT_SPEEDS.find((s) => s.id === id) ?? MOVEMENT_SPEEDS[0];
}

/**
 * Travel time (in seconds) between `(ax, ay)` and `(bx, by)` under Evermore's
 * diagonal + directional movement model.
 */
export function segmentTravelSec(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    speed: MovementSpeedProfile,
): number {
    const dx = Math.abs(bx - ax);
    const dy = Math.abs(by - ay);
    const diag = Math.min(dx, dy);
    const vy = by < ay ? speed.northPxPerSec : speed.southPxPerSec;
    return diag / speed.diagAxisPxPerSec + (dx - diag) / speed.ewPxPerSec + (dy - diag) / vy;
}

export interface TriggerPath {
    reachable: boolean;
    distPx: number;
    walkSec: number;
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
    const cx = clamp(ux, x1, x2);
    const cy = clamp(uy, y1, y2);
    const dyTop = Math.abs(y1 - uy);
    const dyBot = Math.abs(y2 - uy);
    const dxLeft = Math.abs(x1 - ux);
    const dxRight = Math.abs(x2 - ux);
    const pts: [number, number][] = [
        [cx, cy],
        [clamp(ux, ix1, ix2), y1],
        [clamp(ux, ix1, ix2), y2],
        [x1, clamp(uy, iy1, iy2)],
        [x2, clamp(uy, iy1, iy2)],
        // 45° diagonal intersections exploit Secret of Evermore's diagonal speed boost.
        [clamp(ux - dyTop, ix1, ix2), y1],
        [clamp(ux + dyTop, ix1, ix2), y1],
        [clamp(ux - dyBot, ix1, ix2), y2],
        [clamp(ux + dyBot, ix1, ix2), y2],
        [x1, clamp(uy - dxLeft, iy1, iy2)],
        [x1, clamp(uy + dxLeft, iy1, iy2)],
        [x2, clamp(uy - dxRight, iy1, iy2)],
        [x2, clamp(uy + dxRight, iy1, iy2)],
        [(x1 + x2) / 2, y1],
        [(x1 + x2) / 2, y2],
        [x1, (y1 + y2) / 2],
        [x2, (y1 + y2) / 2],
    ];
    return pts;
}

export class TriggerNavMesh {
    private readonly corners: [number, number][] = [];
    private readonly adj: { to: number; sec: number; dist: number }[][] = [];
    private readonly posByIndex = new Map<number, number>();
    private readonly cache = new Map<string, Map<number, TriggerPath>>();
    readonly speed: MovementSpeedProfile;

    constructor(readonly triggers: readonly StepTrigger[], speed: MovementSpeedProfile = movementSpeedOf()) {
        this.speed = speed;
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
                    this.adj[i].push({ to: j, sec: segmentTravelSec(ax, ay, bx, by, speed), dist: d });
                    this.adj[j].push({ to: i, sec: segmentTravelSec(bx, by, ax, ay, speed), dist: d });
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
                        walkSec: 0,
                        touchX: startX,
                        touchY: startY,
                        walkPath: [[startX, startY]],
                    });
                } else {
                    result.set(t.index, {
                        reachable: false,
                        distPx: Infinity,
                        walkSec: Infinity,
                        touchX: startX,
                        touchY: startY,
                        walkPath: [],
                    });
                }
            }
            return result;
        }

        // Dijkstra from start (node = n) over corners (0..n-1) minimizing directional walkSec.
        const n = this.corners.length;
        const bestSec = new Float64Array(n + 1).fill(Infinity);
        const distAt = new Float64Array(n + 1).fill(Infinity);
        const prev = new Int32Array(n + 1).fill(-1);
        const visited = new Uint8Array(n + 1);
        bestSec[n] = 0;
        distAt[n] = 0;

        // Direct edges from start to visible corners.
        const startEdges: { to: number; sec: number; dist: number }[] = [];
        for (let i = 0; i < n; i++) {
            const [cx, cy] = this.corners[i];
            if (this.hitsAny(startX, startY, cx, cy, -1) === 0) {
                startEdges.push({
                    to: i,
                    sec: segmentTravelSec(startX, startY, cx, cy, this.speed),
                    dist: Math.hypot(cx - startX, cy - startY),
                });
            }
        }

        for (;;) {
            let u = -1;
            let best = Infinity;
            for (let i = 0; i <= n; i++) {
                if (!visited[i] && bestSec[i] < best) {
                    best = bestSec[i];
                    u = i;
                }
            }
            if (u < 0 || !Number.isFinite(best)) break;
            visited[u] = 1;
            const edges = u === n ? startEdges : this.adj[u];
            for (const e of edges) {
                const ns = best + e.sec;
                const nd = distAt[u] + e.dist;
                if (ns < bestSec[e.to] - 1e-9 || (Math.abs(ns - bestSec[e.to]) <= 1e-9 && nd < distAt[e.to] - 1e-6)) {
                    bestSec[e.to] = ns;
                    distAt[e.to] = nd;
                    prev[e.to] = u;
                }
            }
        }

        const buildPath = (u: number, tx: number, ty: number): [number, number][] => {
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
        };

        for (let k = 0; k < this.triggers.length; k++) {
            const t = this.triggers[k];
            let optSec = Infinity;
            let optDist = Infinity;
            let bestNode = -1;
            let bestTouch: [number, number] = [startX, startY];

            for (let u = 0; u <= n; u++) {
                const baseSec = bestSec[u];
                if (!Number.isFinite(baseSec)) continue;
                const baseDist = distAt[u];
                const [ux, uy] = u === n ? [startX, startY] : this.corners[u];
                for (const [tx, ty] of candidateTouches(ux, uy, t)) {
                    const segSec = segmentTravelSec(ux, uy, tx, ty, this.speed);
                    const totalSec = baseSec + segSec;
                    const segDist = Math.hypot(tx - ux, ty - uy);
                    const totalDist = baseDist + segDist;
                    if (totalSec > optSec + 1e-9) continue;
                    if (Math.abs(totalSec - optSec) <= 1e-9 && totalDist >= optDist - 1e-6) continue;
                    if (this.hitsAny(ux, uy, tx, ty, k) === 0) {
                        optSec = totalSec;
                        optDist = totalDist;
                        bestNode = u;
                        bestTouch = [tx, ty];
                    }
                }
            }

            if (bestNode >= 0 && Number.isFinite(optSec)) {
                result.set(t.index, {
                    reachable: true,
                    distPx: optDist,
                    walkSec: optSec,
                    touchX: bestTouch[0],
                    touchY: bestTouch[1],
                    walkPath: buildPath(bestNode, bestTouch[0], bestTouch[1]),
                });
            } else {
                result.set(t.index, {
                    reachable: false,
                    distPx: Infinity,
                    walkSec: Infinity,
                    touchX: startX,
                    touchY: startY,
                    walkPath: [],
                });
            }
        }

        return result;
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
            walkSec: Infinity,
            touchX: startX,
            touchY: startY,
            walkPath: [],
        };
    }
}

const MESH_CACHE = new WeakMap<readonly StepTrigger[], Map<MovementSpeedId, TriggerNavMesh>>();

export function navMeshFor(
    triggers: readonly StepTrigger[],
    speed: MovementSpeedProfile = movementSpeedOf(),
): TriggerNavMesh {
    let bySpeed = MESH_CACHE.get(triggers);
    if (!bySpeed) {
        bySpeed = new Map();
        MESH_CACHE.set(triggers, bySpeed);
    }
    let mesh = bySpeed.get(speed.id);
    if (!mesh) {
        mesh = new TriggerNavMesh(triggers, speed);
        bySpeed.set(speed.id, mesh);
    }
    return mesh;
}
