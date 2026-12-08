// Ownership: unified Dark Forest route solver across rooms (Waterfall 0x21, Doubles 0x1F,
// Timberdrake 0x20), normal corridors or trigger-avoiding OOB jumps, chronological checklist
// stops (Waterfall, Alchemist #95, Doubles, Oglin #155, Timberdrake), SNES movement speeds,
// and Wings of Serenity (0..6) using `$99:C38A` & `$90:8F30` room-hook rules.
// Pure TypeScript: zero ROM/VS Code/DOM dependencies.

import type { Maze } from './maze';
import {
    DEFAULT_ROOM22_TRIGGERS,
    DOUBLES_CROSS_PX,
    KEY_CELLS,
    NPC_CELL_POS,
    RUN_PX_PER_SEC,
    initialOobState,
    initialOobStateAtCell,
    isValidDoorTrigger,
    stepOob,
} from './oob';
import type { OobState, OobStep, StepTrigger } from './oob';
import { navMeshFor } from './trigger-nav';

export type SpecialRoomId = 'waterfall' | 'doubles' | 'timberdrake';
export type PortalLabel = 'entrance' | 'doubles' | 'bridge' | 'boss';
export type WingsAnchor = 'waterfall' | 'doubles' | 'none';

export type MapNode =
    | { kind: 'room'; room: SpecialRoomId }
    | { kind: 'cell'; cell: number };

export type RouteEdgeKind = 'walk' | 'oob' | 'enter' | 'exit' | 'wing' | 'talk';

export interface NpcVisitInfo {
    name: string;
    x: number;
    y: number;
    entryX: number;
    entryY: number;
    toNpcPath: [number, number][];
    distPx: number;
}

export interface RouteHop {
    from: MapNode;
    to: MapNode;
    kind: RouteEdgeKind;
    sec: number;
    distPx?: number;
    walkSec?: number;
    isVoid?: boolean;
    triggerIndex?: number;
    roomPortal?: PortalLabel;
    oobStep?: OobStep;
    npcVisit?: NpcVisitInfo;
    wingsAnchorAfter?: WingsAnchor;
}

export interface RouteSolverOptions {
    start: MapNode;
    goal: MapNode;
    visitWaterfall?: boolean;
    visitAlchemist?: boolean;
    visitDoubles?: boolean;
    visitOglin?: boolean;
    visitTimberdrake?: boolean;
    avoidDoubles?: boolean;
    wings?: number;
    oob?: boolean;
    triggers?: readonly StepTrigger[];
    maxStates?: number;
}

export interface SolvedMazeRoute {
    reachable: boolean;
    start: MapNode;
    goal: MapNode;
    hops: RouteHop[];
    nodes: MapNode[];
    totalSec: number;
    totalDistPx: number;
    totalSteps: number;
    wingsUsed: number;
    visitedWaterfall: boolean;
    visitedAlchemist: boolean;
    visitedDoubles: boolean;
    visitedOglin: boolean;
    visitedTimberdrake: boolean;
    visitedRooms: SpecialRoomId[];
}

const ROOM_ENTER_SEC = 1.6;
const WING_SEC = 5.5;
const DEFAULT_MAX_SOLVE_STATES = 150_000;

export function mapNodeKey(n: MapNode): string {
    return n.kind === 'room' ? `room:${n.room}` : `cell:${n.cell}`;
}

export function mapNodeEquals(a: MapNode, b: MapNode): boolean {
    if (a.kind !== b.kind) return false;
    return a.kind === 'room' && b.kind === 'room' ? a.room === b.room : a.kind === 'cell' && b.kind === 'cell' && a.cell === b.cell;
}

export function mapNodeLabel(n: MapNode): string {
    if (n.kind === 'cell') return `Cell #${n.cell}`;
    if (n.room === 'waterfall') return 'Waterfall (0x21)';
    if (n.room === 'doubles') return 'Doubles (0x1F)';
    return 'Timberdrake (0x20)';
}

type DoublesSide = 'west' | 'east' | 'any';

interface SolverState {
    node: MapNode;
    oobState: OobState | null;
    doublesSide: DoublesSide;
    anchor: WingsAnchor;
    mask: number;
    wingsLeft: number;
}

interface HeapEntry {
    cost: number;
    stateId: number;
}

class MinHeap {
    private a: HeapEntry[] = [];
    get size(): number { return this.a.length; }
    push(e: HeapEntry): void {
        this.a.push(e);
        let i = this.a.length - 1;
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (this.a[p].cost <= this.a[i].cost) break;
            [this.a[p], this.a[i]] = [this.a[i], this.a[p]];
            i = p;
        }
    }
    pop(): HeapEntry | undefined {
        const top = this.a[0];
        const last = this.a.pop();
        if (this.a.length > 0 && last) {
            this.a[0] = last;
            let i = 0;
            for (;;) {
                const l = 2 * i + 1;
                const r = l + 1;
                let m = i;
                if (l < this.a.length && this.a[l].cost < this.a[m].cost) m = l;
                if (r < this.a.length && this.a[r].cost < this.a[m].cost) m = r;
                if (m === i) break;
                [this.a[i], this.a[m]] = [this.a[m], this.a[i]];
                i = m;
            }
        }
        return top;
    }
}

function exitRoomOf(label: string): { room: SpecialRoomId; doublesSide: DoublesSide; portal: PortalLabel } {
    if (label === 'entrance') return { room: 'waterfall', doublesSide: 'any', portal: 'entrance' };
    if (label === 'doubles') return { room: 'doubles', doublesSide: 'west', portal: 'doubles' };
    if (label === 'bridge') return { room: 'doubles', doublesSide: 'east', portal: 'bridge' };
    return { room: 'timberdrake', doublesSide: 'any', portal: 'boss' };
}

const BIT_WATERFALL = 1;
const BIT_ALCHEMIST = 2;
const BIT_DOUBLES = 4;
const BIT_OGLIN = 8;
const BIT_TIMBERDRAKE = 16;

function maskForNode(node: MapNode, needMask: number): number {
    let m = 0;
    if (node.kind === 'room') {
        if ((needMask & BIT_WATERFALL) && node.room === 'waterfall') m |= BIT_WATERFALL;
        if ((needMask & BIT_DOUBLES) && node.room === 'doubles') m |= BIT_DOUBLES;
        if ((needMask & BIT_TIMBERDRAKE) && node.room === 'timberdrake') m |= BIT_TIMBERDRAKE;
    }
    return m;
}

function baseStateKey(s: SolverState): string {
    if (s.node.kind === 'room') {
        return `R:${s.node.room}:${s.node.room === 'doubles' ? s.doublesSide : '-'}:${s.mask}`;
    }
    if (s.oobState) {
        const o = s.oobState;
        return `O:${o.cell}:${o.template}:${o.originX},${o.originY}:${o.posX},${o.posY}:${s.anchor}:${s.mask}`;
    }
    return `C:${s.node.cell}:${s.anchor}:${s.mask}`;
}

export function solveMazeRoute(maze: Maze, opts: RouteSolverOptions): SolvedMazeRoute {
    const oob = opts.oob === true;
    const triggers = opts.triggers ?? DEFAULT_ROOM22_TRIGGERS;
    const maxStates = opts.maxStates ?? DEFAULT_MAX_SOLVE_STATES;
    const maxWings = Math.max(0, Math.min(6, Math.floor(opts.wings ?? 0)));

    let needMask = 0;
    if (opts.visitWaterfall) needMask |= BIT_WATERFALL;
    if (opts.visitAlchemist && maze.cells.has(KEY_CELLS.alchemist)) needMask |= BIT_ALCHEMIST;
    if (opts.visitDoubles) needMask |= BIT_DOUBLES;
    if (opts.visitOglin && maze.cells.has(KEY_CELLS.oglin)) needMask |= BIT_OGLIN;
    if (opts.visitTimberdrake) needMask |= BIT_TIMBERDRAKE;
    const forbidDoubles = Boolean(
        opts.avoidDoubles &&
        !opts.visitDoubles &&
        !(opts.start.kind === 'room' && opts.start.room === 'doubles') &&
        !(opts.goal.kind === 'room' && opts.goal.room === 'doubles'),
    );

    const allCells = [...maze.cells.keys(), ...maze.exits.map((e) => e.to)];
    if (opts.start.kind === 'cell') allCells.push(opts.start.cell);
    if (opts.goal.kind === 'cell') allCells.push(opts.goal.cell);
    const minCell = allCells.length ? Math.min(...allCells) - 25 : -30;
    const maxCell = allCells.length ? Math.max(...allCells) + 25 : 260;

    const startMask = maskForNode(opts.start, needMask);
    const startOob: OobState | null = opts.start.kind === 'cell'
        ? initialOobStateAtCell(maze, opts.start.cell)
        : null;
    const startAnchor: WingsAnchor = opts.start.kind === 'cell'
        ? (opts.start.cell < 140 ? 'waterfall' : 'doubles')
        : 'none';

    const initState: SolverState = {
        node: opts.start,
        oobState: startOob,
        doublesSide: 'any',
        anchor: startAnchor,
        mask: startMask,
        wingsLeft: maxWings,
    };

    const states: SolverState[] = [initState];
    const parents: ({ prevId: number; hop: RouteHop } | null)[] = [null];
    const bestAtBase = new Map<string, number[]>();
    const setBest = (k: string, w: number, c: number): void => {
        let arr = bestAtBase.get(k);
        if (!arr) {
            arr = new Array<number>(maxWings + 1).fill(Infinity);
            bestAtBase.set(k, arr);
        }
        arr[w] = c;
    };
    const isDominated = (k: string, w: number, c: number): boolean => {
        const arr = bestAtBase.get(k);
        if (!arr) return false;
        for (let i = w; i <= maxWings; i++) {
            if (arr[i] <= c + 1e-6) return true;
        }
        return false;
    };

    const initKey = baseStateKey(initState);
    setBest(initKey, maxWings, 0);

    const heap = new MinHeap();
    heap.push({ cost: 0, stateId: 0 });

    const pushState = (prevId: number, prevCost: number, next: SolverState, hop: RouteHop): void => {
        const nextCost = prevCost + hop.sec;
        const k = baseStateKey(next);
        if (isDominated(k, next.wingsLeft, nextCost)) return;
        setBest(k, next.wingsLeft, nextCost);
        const id = states.length;
        states.push(next);
        parents.push({ prevId, hop });
        heap.push({ cost: nextCost, stateId: id });
    };

    const isGoal = (s: SolverState): boolean =>
        mapNodeEquals(s.node, opts.goal) && (s.mask & needMask) === needMask;

    let goalId = -1;
    let goalCost = Infinity;
    let expanded = 0;

    while (heap.size > 0 && expanded < maxStates) {
        const top = heap.pop()!;
        const st = states[top.stateId];
        const k = baseStateKey(st);
        const arr = bestAtBase.get(k);
        if (!arr || top.cost > arr[st.wingsLeft] + 1e-6) continue;
        let sup = false;
        for (let w = st.wingsLeft + 1; w <= maxWings; w++) {
            if (arr[w] <= top.cost + 1e-6) { sup = true; break; }
        }
        if (sup) continue;

        if (isGoal(st)) {
            goalId = top.stateId;
            goalCost = top.cost;
            break;
        }
        expanded++;

        if (st.node.kind === 'room') {
            const room = st.node.room;
            const portals: { label: PortalLabel; extraDist: number }[] = [];
            if (room === 'waterfall') portals.push({ label: 'entrance', extraDist: 0 });
            else if (room === 'timberdrake') portals.push({ label: 'boss', extraDist: 0 });
            else {
                portals.push({ label: 'doubles', extraDist: st.doublesSide === 'east' ? DOUBLES_CROSS_PX : 0 });
                portals.push({ label: 'bridge', extraDist: st.doublesSide === 'west' ? DOUBLES_CROSS_PX : 0 });
            }

            for (const p of portals) {
                const ex = maze.exits.find((e) => e.label === p.label);
                if (!ex) continue;
                const entryCell = ex.cell;
                // Entering room 0x22 executes $99:C38A: temp[1] < 0x8c sets Wings -> Waterfall (0x21), else -> Doubles W (0x1F).
                const nextAnchor: WingsAnchor = entryCell < 140 ? 'waterfall' : 'doubles';
                const toNode: MapNode = { kind: 'cell', cell: entryCell };
                const nextMask = st.mask | maskForNode(toNode, needMask);
                const nextOob = initialOobState(maze, p.label);
                const walkSec = p.extraDist > 0 ? p.extraDist / RUN_PX_PER_SEC : 0;
                pushState(
                    top.stateId,
                    top.cost,
                    {
                        node: toNode,
                        oobState: nextOob,
                        doublesSide: 'any',
                        anchor: nextAnchor,
                        mask: nextMask,
                        wingsLeft: st.wingsLeft,
                    },
                    {
                        from: st.node,
                        to: toNode,
                        kind: 'enter',
                        sec: ROOM_ENTER_SEC + walkSec,
                        distPx: p.extraDist,
                        walkSec,
                        roomPortal: p.label,
                        wingsAnchorAfter: nextAnchor,
                    },
                );
            }
            continue;
        }

        // Currently at a cell inside room 0x22.
        const cell = st.node.cell;

        // Walk to required NPC spawn point inside #95 (Alchemist) or #155 (Oglin) before continuing.
        const npcBit = cell === KEY_CELLS.alchemist ? BIT_ALCHEMIST : cell === KEY_CELLS.oglin ? BIT_OGLIN : 0;
        const npcInfo = npcBit ? NPC_CELL_POS[cell] : undefined;
        if (npcBit && npcInfo && (needMask & npcBit) && !(st.mask & npcBit) && st.oobState) {
            const walk = navMeshFor(triggers).pathToPoint(st.oobState.posX, st.oobState.posY, npcInfo.x, npcInfo.y);
            if (walk.reachable) {
                const walkSec = walk.distPx / RUN_PX_PER_SEC;
                pushState(
                    top.stateId,
                    top.cost,
                    {
                        node: st.node,
                        oobState: { ...st.oobState, posX: npcInfo.x, posY: npcInfo.y },
                        doublesSide: 'any',
                        anchor: st.anchor,
                        mask: st.mask | npcBit,
                        wingsLeft: st.wingsLeft,
                    },
                    {
                        from: st.node,
                        to: st.node,
                        kind: 'talk',
                        sec: walkSec,
                        distPx: walk.distPx,
                        walkSec,
                        npcVisit: {
                            name: npcInfo.name,
                            x: npcInfo.x,
                            y: npcInfo.y,
                            entryX: st.oobState.posX,
                            entryY: st.oobState.posY,
                            toNpcPath: walk.path,
                            distPx: walk.distPx,
                        },
                        wingsAnchorAfter: st.anchor,
                    },
                );
            }
        }

        // Wings escape to the entry room set when entering room 0x22 (preserved across OOB transitions in 0x22).
        if (st.wingsLeft > 0 && (st.anchor === 'waterfall' || st.anchor === 'doubles')) {
            const wingRoom: SpecialRoomId = st.anchor === 'waterfall' ? 'waterfall' : 'doubles';
            if (!(forbidDoubles && wingRoom === 'doubles')) {
                const wingNode: MapNode = { kind: 'room', room: wingRoom };
                pushState(
                    top.stateId,
                    top.cost,
                    {
                        node: wingNode,
                        oobState: null,
                        doublesSide: wingRoom === 'doubles' ? 'west' : 'any',
                        anchor: 'none',
                        mask: st.mask | maskForNode(wingNode, needMask),
                        wingsLeft: st.wingsLeft - 1,
                    },
                    {
                        from: st.node,
                        to: wingNode,
                        kind: 'wing',
                        sec: WING_SEC,
                        distPx: 0,
                        walkSec: 0,
                        roomPortal: wingRoom === 'waterfall' ? 'entrance' : 'doubles',
                        wingsAnchorAfter: 'none',
                    },
                );
            }
        }

        if (st.oobState) {
            for (const trig of triggers) {
                if (!oob && !isValidDoorTrigger(st.oobState.template, st.oobState.area, trig)) continue;
                const out = stepOob(maze, st.oobState, trig, triggers);
                if (!out.reachable) continue;
                if (out.next.exited) {
                    const dest = exitRoomOf(out.next.exited.label);
                    if (forbidDoubles && dest.room === 'doubles') continue;
                    const toNode: MapNode = { kind: 'room', room: dest.room };
                    // $90:8F30 clears WINGS_HOOK ($0EB4 = $FFFF) upon loading room 0x21, 0x1F, or 0x20.
                    pushState(
                        top.stateId,
                        top.cost,
                        {
                            node: toNode,
                            oobState: null,
                            doublesSide: dest.doublesSide,
                            anchor: 'none',
                            mask: st.mask | maskForNode(toNode, needMask),
                            wingsLeft: st.wingsLeft,
                        },
                        {
                            from: st.node,
                            to: toNode,
                            kind: 'exit',
                            sec: out.totalSec,
                            distPx: out.distPx,
                            walkSec: out.walkSec,
                            triggerIndex: trig.index,
                            roomPortal: dest.portal,
                            oobStep: { from: st.oobState, trigger: trig, outcome: out },
                            wingsAnchorAfter: 'none',
                        },
                    );
                } else {
                    const nc = out.next.cell;
                    if (!oob && !maze.cells.has(nc)) continue;
                    if (nc < minCell || nc > maxCell) continue;
                    const toNode: MapNode = { kind: 'cell', cell: nc };
                    pushState(
                        top.stateId,
                        top.cost,
                        {
                            node: toNode,
                            oobState: out.next,
                            doublesSide: 'any',
                            anchor: st.anchor,
                            mask: st.mask | maskForNode(toNode, needMask),
                            wingsLeft: st.wingsLeft,
                        },
                        {
                            from: st.node,
                            to: toNode,
                            kind: out.validDoor ? 'walk' : 'oob',
                            sec: out.totalSec,
                            distPx: out.distPx,
                            walkSec: out.walkSec,
                            isVoid: !maze.cells.has(nc),
                            triggerIndex: trig.index,
                            oobStep: { from: st.oobState, trigger: trig, outcome: out },
                            wingsAnchorAfter: st.anchor,
                        },
                    );
                }
            }
        }
    }

    if (goalId < 0) {
        return {
            reachable: false,
            start: opts.start,
            goal: opts.goal,
            hops: [],
            nodes: [opts.start],
            totalSec: Infinity,
            totalDistPx: 0,
            totalSteps: 0,
            wingsUsed: 0,
            visitedWaterfall: opts.start.kind === 'room' && opts.start.room === 'waterfall',
            visitedAlchemist: opts.start.kind === 'cell' && opts.start.cell === KEY_CELLS.alchemist,
            visitedDoubles: opts.start.kind === 'room' && opts.start.room === 'doubles',
            visitedOglin: opts.start.kind === 'cell' && opts.start.cell === KEY_CELLS.oglin,
            visitedTimberdrake: opts.start.kind === 'room' && opts.start.room === 'timberdrake',
            visitedRooms: opts.start.kind === 'room' ? [opts.start.room] : [],
        };
    }

    const rawHops: RouteHop[] = [];
    let cur = goalId;
    while (cur > 0) {
        const p = parents[cur];
        if (!p) break;
        rawHops.unshift(p.hop);
        cur = p.prevId;
    }
    const hops: RouteHop[] = [];
    for (let i = 0; i < rawHops.length; i++) {
        const h = rawHops[i];
        if (h.kind === 'talk' && i + 1 < rawHops.length && mapNodeEquals(rawHops[i + 1].from, h.to)) {
            const next = rawHops[i + 1];
            hops.push({
                ...next,
                sec: next.sec + h.sec,
                distPx: (next.distPx ?? 0) + (h.distPx ?? 0),
                walkSec: (next.walkSec ?? 0) + (h.walkSec ?? 0),
                npcVisit: h.npcVisit,
            });
            i++;
        } else {
            hops.push(h);
        }
    }
    const nodes: MapNode[] = [opts.start];
    for (const h of hops) nodes.push(h.to);
    const finalState = states[goalId];
    let totalDistPx = 0;
    const roomSet = new Set<SpecialRoomId>();
    const cellSet = new Set<number>();
    for (const h of hops) totalDistPx += h.distPx ?? 0;
    for (const n of nodes) {
        if (n.kind === 'room') roomSet.add(n.room);
        else cellSet.add(n.cell);
    }

    return {
        reachable: true,
        start: opts.start,
        goal: opts.goal,
        hops,
        nodes,
        totalSec: goalCost,
        totalDistPx,
        totalSteps: hops.length,
        wingsUsed: maxWings - finalState.wingsLeft,
        visitedWaterfall: roomSet.has('waterfall'),
        visitedAlchemist: cellSet.has(KEY_CELLS.alchemist),
        visitedDoubles: roomSet.has('doubles'),
        visitedOglin: cellSet.has(KEY_CELLS.oglin),
        visitedTimberdrake: roomSet.has('timberdrake'),
        visitedRooms: [...roomSet],
    };
}
