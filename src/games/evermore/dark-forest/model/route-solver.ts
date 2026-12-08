// Ownership: unified Dark Forest route solver across rooms (Waterfall 0x21, Doubles 0x1F,
// Timberdrake 0x20), normal corridors or trigger-avoiding OOB jumps, mandatory stops
// (Alchemist #95, Oglin #155), and Wings of Serenity (0..6) using the room 0x22 enter-script
// Wings anchor rule ($99:C38A: entry < 140 -> 0x21 Waterfall, else -> 0x1F Doubles west).
// Pure TypeScript: zero ROM/VS Code/DOM dependencies.

import { links } from './maze';
import type { Maze } from './maze';
import {
    DEFAULT_ROOM22_TRIGGERS,
    KEY_CELLS,
    initialOobState,
    initialOobStateAtCell,
    stepOob,
} from './oob';
import type { OobState, StepTrigger } from './oob';

export type SpecialRoomId = 'waterfall' | 'doubles' | 'timberdrake';
export type PortalLabel = 'entrance' | 'doubles' | 'bridge' | 'boss';

export type MapNode =
    | { kind: 'room'; room: SpecialRoomId }
    | { kind: 'cell'; cell: number };

export type RouteEdgeKind = 'walk' | 'oob' | 'enter' | 'exit' | 'wing';

export interface RouteHop {
    from: MapNode;
    to: MapNode;
    kind: RouteEdgeKind;
    sec: number;
    isVoid?: boolean;
    triggerIndex?: number;
    roomPortal?: PortalLabel;
}

export interface RouteSolverOptions {
    start: MapNode;
    goal: MapNode;
    visitAlchemist?: boolean;
    visitOglin?: boolean;
    wings?: number;
    oob?: boolean;
    triggers?: readonly StepTrigger[];
}

export interface SolvedMazeRoute {
    reachable: boolean;
    start: MapNode;
    goal: MapNode;
    hops: RouteHop[];
    nodes: MapNode[];
    totalSec: number;
    totalSteps: number;
    wingsUsed: number;
    visitedAlchemist: boolean;
    visitedOglin: boolean;
}

const NORMAL_CELL_SEC = 2.8;
const ROOM_ENTER_SEC = 1.6;
const DOUBLES_CROSS_SEC = 4.0;
const WING_SEC = 5.5;
const MAX_SOLVE_STATES = 60_000;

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

type WingsAnchor = 'waterfall' | 'doubles' | 'none';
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

function maskForCell(cell: number, needMask: number): number {
    let m = 0;
    if ((needMask & 1) && cell === KEY_CELLS.alchemist) m |= 1;
    if ((needMask & 2) && cell === KEY_CELLS.oglin) m |= 2;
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
    const maxWings = Math.max(0, Math.min(6, Math.floor(opts.wings ?? 0)));

    let needMask = 0;
    if (opts.visitAlchemist && maze.cells.has(KEY_CELLS.alchemist)) needMask |= 1;
    if (opts.visitOglin && maze.cells.has(KEY_CELLS.oglin)) needMask |= 2;

    const allCells = [...maze.cells.keys(), ...maze.exits.map((e) => e.to)];
    if (opts.start.kind === 'cell') allCells.push(opts.start.cell);
    if (opts.goal.kind === 'cell') allCells.push(opts.goal.cell);
    const minCell = allCells.length ? Math.min(...allCells) - 25 : -30;
    const maxCell = allCells.length ? Math.max(...allCells) + 25 : 260;

    const startMask = opts.start.kind === 'cell' ? maskForCell(opts.start.cell, needMask) : 0;
    const startOob: OobState | null = oob && opts.start.kind === 'cell'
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

    while (heap.size > 0 && expanded < MAX_SOLVE_STATES) {
        const top = heap.pop()!;
        const st = states[top.stateId];
        const k = baseStateKey(st);
        const arr = bestAtBase.get(k);
        if (!arr || top.cost > arr[st.wingsLeft] + 1e-6) continue;
        // Also prune if a state with strictly more wings now has <= cost.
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
            const portals: { label: PortalLabel; extraCost: number }[] = [];
            if (room === 'waterfall') portals.push({ label: 'entrance', extraCost: 0 });
            else if (room === 'timberdrake') portals.push({ label: 'boss', extraCost: 0 });
            else {
                portals.push({ label: 'doubles', extraCost: st.doublesSide === 'east' ? DOUBLES_CROSS_SEC : 0 });
                portals.push({ label: 'bridge', extraCost: st.doublesSide === 'west' ? DOUBLES_CROSS_SEC : 0 });
            }

            for (const p of portals) {
                const ex = maze.exits.find((e) => e.label === p.label);
                if (!ex) continue;
                const entryCell = ex.cell;
                const nextAnchor: WingsAnchor = entryCell < 140 ? 'waterfall' : 'doubles';
                const nextMask = st.mask | maskForCell(entryCell, needMask);
                const nextOob = oob ? initialOobState(maze, p.label) : null;
                const toNode: MapNode = { kind: 'cell', cell: entryCell };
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
                        sec: ROOM_ENTER_SEC + p.extraCost,
                        roomPortal: p.label,
                    },
                );
            }
            continue;
        }

        // Currently at a cell inside room 0x22.
        const cell = st.node.cell;

        // Wings escape to the entry room set when entering room 0x22.
        if (st.wingsLeft > 0 && (st.anchor === 'waterfall' || st.anchor === 'doubles')) {
            const wingRoom: SpecialRoomId = st.anchor === 'waterfall' ? 'waterfall' : 'doubles';
            const wingNode: MapNode = { kind: 'room', room: wingRoom };
            pushState(
                top.stateId,
                top.cost,
                {
                    node: wingNode,
                    oobState: null,
                    doublesSide: wingRoom === 'doubles' ? 'west' : 'any',
                    anchor: 'none',
                    mask: st.mask,
                    wingsLeft: st.wingsLeft - 1,
                },
                {
                    from: st.node,
                    to: wingNode,
                    kind: 'wing',
                    sec: WING_SEC,
                    roomPortal: wingRoom === 'waterfall' ? 'entrance' : 'doubles',
                },
            );
        }

        if (!oob) {
            for (const n of links(maze, cell)) {
                const toNode: MapNode = { kind: 'cell', cell: n };
                pushState(
                    top.stateId,
                    top.cost,
                    {
                        node: toNode,
                        oobState: null,
                        doublesSide: 'any',
                        anchor: st.anchor,
                        mask: st.mask | maskForCell(n, needMask),
                        wingsLeft: st.wingsLeft,
                    },
                    { from: st.node, to: toNode, kind: 'walk', sec: NORMAL_CELL_SEC },
                );
            }
            for (const ex of maze.exits) {
                if (ex.cell !== cell) continue;
                const dest = exitRoomOf(ex.label);
                const toNode: MapNode = { kind: 'room', room: dest.room };
                pushState(
                    top.stateId,
                    top.cost,
                    {
                        node: toNode,
                        oobState: null,
                        doublesSide: dest.doublesSide,
                        anchor: 'none',
                        mask: st.mask,
                        wingsLeft: st.wingsLeft,
                    },
                    {
                        from: st.node,
                        to: toNode,
                        kind: 'exit',
                        sec: ROOM_ENTER_SEC,
                        roomPortal: dest.portal,
                    },
                );
            }
        } else if (st.oobState) {
            for (const trig of triggers) {
                const out = stepOob(maze, st.oobState, trig, triggers);
                if (!out.reachable) continue;
                if (out.next.exited) {
                    const dest = exitRoomOf(out.next.exited.label);
                    const toNode: MapNode = { kind: 'room', room: dest.room };
                    pushState(
                        top.stateId,
                        top.cost,
                        {
                            node: toNode,
                            oobState: null,
                            doublesSide: dest.doublesSide,
                            anchor: 'none',
                            mask: st.mask,
                            wingsLeft: st.wingsLeft,
                        },
                        {
                            from: st.node,
                            to: toNode,
                            kind: 'exit',
                            sec: out.totalSec,
                            triggerIndex: trig.index,
                            roomPortal: dest.portal,
                        },
                    );
                } else {
                    const nc = out.next.cell;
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
                            mask: st.mask | maskForCell(nc, needMask),
                            wingsLeft: st.wingsLeft,
                        },
                        {
                            from: st.node,
                            to: toNode,
                            kind: out.validDoor ? 'walk' : 'oob',
                            sec: out.totalSec,
                            isVoid: !maze.cells.has(nc),
                            triggerIndex: trig.index,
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
            totalSteps: 0,
            wingsUsed: 0,
            visitedAlchemist: (startMask & 1) !== 0,
            visitedOglin: (startMask & 2) !== 0,
        };
    }

    const hops: RouteHop[] = [];
    let cur = goalId;
    while (cur > 0) {
        const p = parents[cur];
        if (!p) break;
        hops.unshift(p.hop);
        cur = p.prevId;
    }
    const nodes: MapNode[] = [opts.start];
    for (const h of hops) nodes.push(h.to);
    const finalState = states[goalId];
    return {
        reachable: true,
        start: opts.start,
        goal: opts.goal,
        hops,
        nodes,
        totalSec: goalCost,
        totalSteps: hops.length,
        wingsUsed: maxWings - finalState.wingsLeft,
        visitedAlchemist: (finalState.mask & 1) !== 0 || (opts.start.kind === 'cell' && opts.start.cell === KEY_CELLS.alchemist),
        visitedOglin: (finalState.mask & 2) !== 0 || (opts.start.kind === 'cell' && opts.start.cell === KEY_CELLS.oglin),
    };
}
