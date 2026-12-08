// Ownership: Dark Forest room 0x22 OOB & test-maze physics model — step-trigger geometry,
// exact `$99:BC6D` / `$99:B0BB` / `$99:B36E` landing rules, trigger evaluation, inter-forest
// distance summary, and Dijkstra shortest-time OOB solver. Pure TypeScript: no ROM/VS Code/DOM.

import { templateOf } from './maze';
import type { Exit, Maze, Side } from './maze';
import { navMeshFor } from './trigger-nav';

export const TRIGGER_ORIGIN_TILES = 2;
export const ROOM22_WIDTH_PX = 75 * 16;
export const ROOM22_HEIGHT_PX = 79 * 16;
export const ROOM22_OOB_CROP = { x1: 0, y1: 0, x2: 57, y2: 45 } as const;
export const DOUBLES_CROSS_PX = 736; // Room 0x1F step triggers x=2..4 -> x=50..52 (46 tiles * 16px)
export const RUN_PX_PER_SEC = 180;
export const TRANSITION_SEC = 1.15;

export const KEY_CELLS = {
    alchemist: 95,
    oglin: 155,
} as const;

/** Cells with readable wooden sign posts in Room 0x22 (`$99:C1E4`). */
export const SIGN_CELLS: ReadonlySet<number> = new Set([15, 20, 42, 46, 64, 66, 106, 124, 153, 176]);

/** In-game pixel coordinates (inside Room 0x22) of sniff-spot objects (obj 20–23) per area. */
export const SNIFF_AREA_POS: Readonly<Record<number, { x: number; y: number }>> = {
    1: { x: 216, y: 104 },
    2: { x: 712, y: 232 },
    3: { x: 232, y: 632 },
    5: { x: 856, y: 520 },
};

/** In-game pixel coordinates (inside Room 0x22) of wooden sign posts per area (obj 18 / obj 2). */
export const SIGN_AREA_POS: Readonly<Record<number, { x: number; y: number }>> = {
    1: { x: 152, y: 72 },
    2: { x: 536, y: 176 },
};

/** In-game pixel coordinates (8px tile * 8) of NPC spawns in sub 6 (`$99:B7DF`). */
export const NPC_CELL_POS: Readonly<Record<number, { name: string; x: number; y: number }>> = {
    95: { name: 'Alchemy Vendor', x: 616, y: 184 },
    155: { name: 'Oglin', x: 312, y: 152 },
};

/** Exact sniff-spot cells and loot ranges from Room 0x22 B-trigger `$99:BB9D`. */
export const SNIFF_CELLS: Readonly<Record<number, string>> = {
    12: 'Mushroom (1–4)',
    18: 'Iron (1–2)',
    47: 'Brimstone (1–2)',
    52: 'Roots (1–2)',
    61: 'Feather (1–2)',
    75: 'Roots (1–3)',
    78: 'Brimstone (1–4)',
    92: 'Mushroom (1–3)',
    101: 'Iron (1–4)',
    107: 'Ash (1–4)',
    131: 'Feather (1–2)',
    136: 'Acorns (1–5)',
    152: 'Roots (1–3)',
    175: 'Mushroom (1–5)',
    188: 'Feather (1–4)',
};

export const ROOM22_AREAS: Readonly<Record<number, { x1: number; y1: number; x2: number; y2: number }>> = {
    1: { x1: 0, y1: 0, x2: 26, y2: 15 },
    2: { x1: 28, y1: 0, x2: 55, y2: 15 },
    3: { x1: 0, y1: 18, x2: 17, y2: 42 },
    4: { x1: 19, y1: 18, x2: 36, y2: 42 },
    5: { x1: 38, y1: 18, x2: 55, y2: 42 },
};

export interface StepTrigger {
    index: number;
    side: Side;
    delta: number;
    /** Raw ROM tile bounds (inclusive, before subtracting TRIGGER_ORIGIN_TILES = 2). */
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    /** Adjusted pixel bounds inside room 0x22. */
    px1: number;
    py1: number;
    px2: number;
    py2: number;
    area: number;
    label: string;
}

export interface OobState {
    cell: number;
    template: number;
    area: number;
    originX: number;
    originY: number;
    posX: number;
    posY: number;
    exited?: Exit;
}

export interface TriggerOutcome {
    trigger: StepTrigger;
    reachable: boolean;
    distPx: number;
    walkSec: number;
    totalSec: number;
    touchX: number;
    touchY: number;
    walkPath: [number, number][];
    next: OobState;
    inCurrentArea: boolean;
    validDoor: boolean;
    keptTemplate: boolean;
    keptOrigin: boolean;
}

export type OobTarget =
    | { kind: 'exit'; label: string; to: number }
    | { kind: 'cell'; cell: number; label: string };

export interface OobStep {
    from: OobState;
    trigger: StepTrigger;
    outcome: TriggerOutcome;
}

export interface OobRoute {
    target: OobTarget;
    steps: OobStep[];
    totalDistPx: number;
    totalTransitions: number;
    totalSec: number;
    reachable: boolean;
}

export interface InterForestSummary {
    part1Rows: [number, number];
    part2Rows: [number, number];
    emptyRows: number;
    emptyStartRow: number;
    emptyEndRow: number;
    doublesToBridgeCells: number | null;
    doublesToBridgeManhattan: number | null;
    doublesToBridgeRows: number | null;
    entranceToBossCells: number | null;
    entranceToBossManhattan: number | null;
    alchemistPresent: boolean;
    oglinPresent: boolean;
}

const SIDE_DELTA: Record<Side, number> = { N: -10, S: 10, W: -1, E: 1 };
const OPPOSITE: Record<Side, Side> = { N: 'S', E: 'W', S: 'N', W: 'E' };

export function areaForTriggerTiles(
    ax1: number,
    ay1: number,
    ax2: number,
    ay2: number,
): number {
    let bestArea = 1;
    let bestOverlap = -1;
    for (const [kStr, r] of Object.entries(ROOM22_AREAS)) {
        const k = Number(kStr);
        const ix = Math.max(0, Math.min(ax2, r.x2) - Math.max(ax1, r.x1) + 1);
        const iy = Math.max(0, Math.min(ay2, r.y2) - Math.max(ay1, r.y1) + 1);
        const area = ix * iy;
        if (area > bestOverlap) {
            bestOverlap = area;
            bestArea = k;
        }
    }
    if (bestOverlap > 0) return bestArea;
    const cx = (ax1 + ax2) / 2;
    const cy = (ay1 + ay2) / 2;
    let bestDist = Infinity;
    for (const [kStr, r] of Object.entries(ROOM22_AREAS)) {
        const k = Number(kStr);
        const dx = cx < r.x1 ? r.x1 - cx : cx > r.x2 ? cx - r.x2 : 0;
        const dy = cy < r.y1 ? r.y1 - cy : cy > r.y2 ? cy - r.y2 : 0;
        const d = dx * dx + dy * dy;
        if (d < bestDist) {
            bestDist = d;
            bestArea = k;
        }
    }
    return bestArea;
}

export function makeStepTrigger(
    index: number,
    side: Side,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    originX = TRIGGER_ORIGIN_TILES,
    originY = TRIGGER_ORIGIN_TILES,
): StepTrigger {
    const ax1 = x1 - originX;
    const ay1 = y1 - originY;
    const ax2 = x2 - originX;
    const ay2 = y2 - originY;
    const area = areaForTriggerTiles(ax1, ay1, ax2, ay2);
    const delta = SIDE_DELTA[side];
    return {
        index,
        side,
        delta,
        x1,
        y1,
        x2,
        y2,
        px1: ax1 * 16,
        py1: ay1 * 16,
        px2: (ax2 + 1) * 16,
        py2: (ay2 + 1) * 16,
        area,
        label: `A${area} ${side} (${delta > 0 ? `+${delta}` : delta})`,
    };
}

/**
 * Room 0x22's 17 step-on triggers (raw ROM tile coords before `-2` origin adjustment).
 * Used as default/fallback when no ROM is mounted; `readStepTriggers(rom)` decodes live from ROM.
 */
export const DEFAULT_ROOM22_TRIGGERS: readonly StepTrigger[] = [
    makeStepTrigger(0, 'S', 44, 43, 50, 45),
    makeStepTrigger(1, 'W', 21, 38, 23, 44),
    makeStepTrigger(2, 'W', 2, 8, 4, 17),
    makeStepTrigger(3, 'E', 27, 9, 29, 17),
    makeStepTrigger(4, 'S', 11, 16, 17, 18),
    makeStepTrigger(5, 'S', 33, 16, 43, 18),
    makeStepTrigger(6, 'E', 56, 9, 58, 18),
    makeStepTrigger(7, 'W', 30, 10, 32, 17),
    makeStepTrigger(8, 'W', 2, 27, 4, 33),
    makeStepTrigger(9, 'E', 18, 27, 20, 33),
    makeStepTrigger(10, 'N', 6, 20, 15, 22),
    makeStepTrigger(11, 'S', 5, 43, 17, 45),
    makeStepTrigger(12, 'N', 27, 20, 34, 22),
    makeStepTrigger(13, 'N', 45, 20, 55, 22),
    makeStepTrigger(14, 'E', 37, 34, 39, 44),
    makeStepTrigger(15, 'W', 40, 34, 42, 44),
    makeStepTrigger(16, 'S', 50, 16, 56, 18),
];

/** Exact `temp[7]` arrival direction from `temp[1] - temp[3]` in `$99:B0BB`. */
export function arrivalDirOf(delta: number): 1 | 2 | 3 | 4 {
    if (delta === 0x0a) return 1; // stepped S -> entered from N edge
    if (delta === 1) return 2;    // stepped E -> entered from W edge
    if (delta === -1) return 4;   // stepped W -> entered from E edge
    return 3;                     // stepped N (or anything else!) -> entered from S edge
}

/** Exact `$99:B36E` walk-in tile delta `(dx, dy)` after fade-in. */
export function walkInTilesOf(arrDir: 1 | 2 | 3 | 4): [number, number] {
    if (arrDir === 1) return [0, 3];
    if (arrDir === 2) return [3, 0];
    if (arrDir === 4) return [-3, 0];
    return [0, -3];
}

/**
 * Exact `$99:B0BB` landing origin `(PATH_VECTOR_ORIGIN_X, PATH_VECTOR_ORIGIN_Y)` for
 * `(temp[5], temp[7])`. Returns `null` when that area has no opening on `arrDir` (the script
 * jumps past setting `PATH_VECTOR_ORIGIN`, leaving the previous cell's coordinates intact!).
 */
export function landingOrigin(template: number, arrDir: 1 | 2 | 3 | 4): [number, number] | null {
    if (template === 1 || template === 6 || template === 7) {
        if (arrDir === 4) return [400, 184];
        if (arrDir === 2) return [16, 168];
        if (arrDir === 3) return [200, 232];
        return null;
    }
    if (template === 2 || template === 8 || template === 9) {
        if (arrDir === 4) return [872, 184];
        if (arrDir === 2) return [504, 192];
        if (arrDir === 3) return template === 8 ? [808, 240] : [568, 232];
        return null;
    }
    if (template === 3 || template === 10 || template === 11) {
        if (arrDir === 1) return [128, 312];
        if (arrDir === 4) return [264, 448];
        if (arrDir === 2) return [24, 448];
        return [144, 664];
    }
    if (template === 4 || template === 12) {
        if (arrDir === 1) return [456, 312];
        if (arrDir === 4) return [560, 600];
        if (arrDir === 2) return [328, 624];
        return null;
    }
    if (template === 5 || template === 13 || template === 14) {
        if (arrDir === 1) return [752, 312];
        if (arrDir === 2) return [624, 600];
        if (arrDir === 3) return [720, 664];
        return null;
    }
    return null;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export function initialOobState(maze: Maze, startExitLabel = 'entrance'): OobState {
    const exit = maze.exits.find((e) => e.label === startExitLabel) ?? maze.exits[0];
    if (!exit) {
        return { cell: 4, template: 3, area: 3, originX: 128, originY: 312, posX: 128, posY: 360 };
    }
    const startTemplate = maze.cells.get(exit.cell) ?? 3;
    const area = templateOf(startTemplate)?.area ?? 1;
    // Enter script calls step-trigger moving inward from `exit.to` to `exit.cell`.
    const stepDir = OPPOSITE[exit.side];
    const delta = SIDE_DELTA[stepDir];
    const arrDir = arrivalDirOf(delta);
    const origin = landingOrigin(startTemplate, arrDir) ?? [128, 312];
    const [wx, wy] = walkInTilesOf(arrDir);
    return {
        cell: exit.cell,
        template: startTemplate,
        area,
        originX: origin[0],
        originY: origin[1],
        posX: clamp(origin[0] + wx * 16, 0, ROOM22_WIDTH_PX),
        posY: clamp(origin[1] + wy * 16, 0, ROOM22_HEIGHT_PX),
    };
}

/** Initial OOB state when entering a specific maze cell from one of its open sides. */
export function initialOobStateAtCell(maze: Maze, cell: number): OobState {
    const tpl = maze.cells.get(cell) ?? 3;
    const info = templateOf(tpl);
    const area = info?.area ?? 3;
    const dirs: (1 | 2 | 3 | 4)[] = [];
    for (const s of (info?.sides ?? '') as Iterable<Side>) {
        dirs.push(arrivalDirOf(SIDE_DELTA[OPPOSITE[s]]));
    }
    for (const d of [1, 2, 3, 4] as const) if (!dirs.includes(d)) dirs.push(d);
    for (const d of dirs) {
        const origin = landingOrigin(tpl, d);
        if (origin) {
            const [wx, wy] = walkInTilesOf(d);
            return {
                cell,
                template: tpl,
                area,
                originX: origin[0],
                originY: origin[1],
                posX: clamp(origin[0] + wx * 16, 0, ROOM22_WIDTH_PX),
                posY: clamp(origin[1] + wy * 16, 0, ROOM22_HEIGHT_PX),
            };
        }
    }
    const r = ROOM22_AREAS[area] ?? ROOM22_AREAS[3];
    const cx = Math.round(((r.x1 + r.x2 + 1) / 2) * 16);
    const cy = Math.round(((r.y1 + r.y2 + 1) / 2) * 16);
    return { cell, template: tpl, area, originX: cx, originY: cy, posX: cx, posY: cy };
}

export function pointToTrigger(x: number, y: number, trig: StepTrigger): { touchX: number; touchY: number; distPx: number } {
    const touchX = clamp(x, trig.px1, trig.px2);
    const touchY = clamp(y, trig.py1, trig.py2);
    const dx = touchX - x;
    const dy = touchY - y;
    return { touchX, touchY, distPx: Math.hypot(dx, dy) };
}

export function isValidDoorTrigger(template: number, area: number, trig: StepTrigger): boolean {
    if (trig.area !== area) return false;
    const sides = templateOf(template)?.sides ?? '';
    if (!sides.includes(trig.side)) return false;
    // Area 2 has two South triggers: left (T2 ES) vs right (T8 SW).
    if (area === 2 && trig.side === 'S') {
        if (template === 2) return trig.x1 < 45;
        if (template === 8) return trig.x1 >= 45;
    }
    return true;
}

/**
 * Simulate stepping onto `trigger` from `state` in room 0x22, reproducing `$99:BC6D`,
 * `$99:B0BB`, and `$99:B36E` including obstacle-avoiding trigger walks, OOB void-cell,
 * and invalid-arrival persistence quirks.
 */
export function stepOob(
    maze: Maze,
    state: OobState,
    trigger: StepTrigger,
    triggers: readonly StepTrigger[] = DEFAULT_ROOM22_TRIGGERS,
): TriggerOutcome {
    const nav = navMeshFor(triggers).pathTo(state.posX, state.posY, trigger.index);
    const reachable = nav.reachable;
    const distPx = reachable ? nav.distPx : Infinity;
    const walkSec = reachable ? distPx / RUN_PX_PER_SEC : Infinity;
    const totalSec = reachable ? walkSec + TRANSITION_SEC : Infinity;
    const touchX = nav.touchX;
    const touchY = nav.touchY;
    const walkPath = nav.walkPath;
    const nextCell = state.cell + trigger.delta;
    const inCurrentArea = trigger.area === state.area;
    const validDoor = isValidDoorTrigger(state.template, state.area, trigger);

    const exited = maze.exits.find((e) => e.to === nextCell);
    if (exited) {
        return {
            trigger,
            reachable,
            distPx,
            walkSec,
            totalSec,
            touchX,
            touchY,
            walkPath,
            inCurrentArea,
            validDoor,
            keptTemplate: false,
            keptOrigin: false,
            next: {
                cell: nextCell,
                template: state.template,
                area: state.area,
                originX: touchX,
                originY: touchY,
                posX: touchX,
                posY: touchY,
                exited,
            },
        };
    }

    const mappedTemplate = maze.cells.get(nextCell);
    const keptTemplate = mappedTemplate === undefined;
    const nextTemplate = keptTemplate ? state.template : mappedTemplate;
    const nextArea = templateOf(nextTemplate)?.area ?? state.area;

    const arrDir = arrivalDirOf(trigger.delta);
    const origin = landingOrigin(nextTemplate, arrDir);
    const keptOrigin = origin === null;
    const originX = origin ? origin[0] : state.originX;
    const originY = origin ? origin[1] : state.originY;
    const [wx, wy] = walkInTilesOf(arrDir);
    const posX = clamp(originX + wx * 16, 0, ROOM22_WIDTH_PX);
    const posY = clamp(originY + wy * 16, 0, ROOM22_HEIGHT_PX);

    return {
        trigger,
        reachable,
        distPx,
        walkSec,
        totalSec,
        touchX,
        touchY,
        walkPath,
        inCurrentArea,
        validDoor,
        keptTemplate,
        keptOrigin,
        next: {
            cell: nextCell,
            template: nextTemplate,
            area: nextArea,
            originX,
            originY,
            posX,
            posY,
        },
    };
}

export function evaluateTriggers(
    maze: Maze,
    triggers: readonly StepTrigger[],
    state: OobState,
): TriggerOutcome[] {
    return triggers.map((t) => stepOob(maze, state, t, triggers));
}

interface HeapItem { cost: number; key: string }

class MinHeap {
    private a: HeapItem[] = [];
    get size(): number { return this.a.length; }
    push(item: HeapItem): void {
        this.a.push(item);
        let i = this.a.length - 1;
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (this.a[p].cost <= this.a[i].cost) break;
            [this.a[p], this.a[i]] = [this.a[i], this.a[p]];
            i = p;
        }
    }
    pop(): HeapItem | undefined {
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

function stateKey(s: OobState): string {
    if (s.exited) return `EXIT:${s.exited.to}:${s.exited.label}`;
    return `${s.cell}|${s.template}|${s.originX}|${s.originY}|${s.posX}|${s.posY}`;
}

export function targetMatches(state: OobState, target: OobTarget): boolean {
    if (target.kind === 'exit') return state.exited?.to === target.to;
    return !state.exited && state.cell === target.cell;
}

export interface SolveOobOptions {
    oob?: boolean;
    maxStates?: number;
}

/**
 * Dijkstra shortest-time search over room 0x22 `(cell, template, pos)` states.
 * When `oob` is true, allows walking OOB directly to any of the 17 triggers in room 0x22.
 * When `oob` is false, allows only valid open doors in the current cell's area.
 */
export function solveFastestOob(
    maze: Maze,
    triggers: readonly StepTrigger[],
    start: OobState,
    target: OobTarget,
    opts: SolveOobOptions = {},
): OobRoute {
    const oob = opts.oob !== false;
    const maxStates = opts.maxStates ?? 40_000;
    const cellNums = [...maze.cells.keys(), ...maze.exits.map((e) => e.to), start.cell];
    const minCell = Math.min(...cellNums) - 25;
    const maxCell = Math.max(...cellNums) + 25;

    const states = new Map<string, OobState>();
    const bestCost = new Map<string, number>();
    const parent = new Map<string, { prevKey: string; step: OobStep }>();
    const heap = new MinHeap();

    const startKey = stateKey(start);
    states.set(startKey, start);
    bestCost.set(startKey, 0);
    heap.push({ cost: 0, key: startKey });

    let foundKey: string | null = null;
    let expanded = 0;

    while (heap.size > 0 && expanded < maxStates) {
        const cur = heap.pop()!;
        const known = bestCost.get(cur.key);
        if (known === undefined || cur.cost > known + 1e-6) continue;
        const st = states.get(cur.key)!;
        if (targetMatches(st, target)) {
            foundKey = cur.key;
            break;
        }
        if (st.exited) continue;
        expanded++;

        for (const trig of triggers) {
            if (!oob && !isValidDoorTrigger(st.template, st.area, trig)) continue;
            const out = stepOob(maze, st, trig, triggers);
            if (!out.reachable) continue;
            const nc = out.next.cell;
            if (!out.next.exited && (nc < minCell || nc > maxCell)) continue;
            const nKey = stateKey(out.next);
            const nCost = cur.cost + out.totalSec;
            const prevBest = bestCost.get(nKey);
            if (prevBest === undefined || nCost < prevBest - 1e-6) {
                bestCost.set(nKey, nCost);
                states.set(nKey, out.next);
                parent.set(nKey, { prevKey: cur.key, step: { from: st, trigger: trig, outcome: out } });
                heap.push({ cost: nCost, key: nKey });
            }
        }
    }

    if (!foundKey) {
        return { target, steps: [], totalDistPx: 0, totalTransitions: 0, totalSec: Infinity, reachable: false };
    }

    const steps: OobStep[] = [];
    let cursor = foundKey;
    while (cursor !== startKey) {
        const p = parent.get(cursor);
        if (!p) break;
        steps.unshift(p.step);
        cursor = p.prevKey;
    }
    const totalDistPx = steps.reduce((acc, s) => acc + s.outcome.distPx, 0);
    return {
        target,
        steps,
        totalDistPx,
        totalTransitions: steps.length,
        totalSec: bestCost.get(foundKey) ?? 0,
        reachable: true,
    };
}

/** Distance & key-room summary between the two parts of the Dark Forest maze. */
export function interForestSummary(maze: Maze): InterForestSummary {
    const enter = maze.exits.find((e) => e.label === 'entrance');
    const doubles = maze.exits.find((e) => e.label === 'doubles');
    const bridge = maze.exits.find((e) => e.label === 'bridge');
    const boss = maze.exits.find((e) => e.label === 'boss');

    const part1RowsNums: number[] = [];
    const part2RowsNums: number[] = [];
    for (const c of maze.cells.keys()) {
        const r = Math.floor(c / 10);
        if (c < 140) part1RowsNums.push(r);
        else part2RowsNums.push(r);
    }
    const p1Min = part1RowsNums.length ? Math.min(...part1RowsNums) : 0;
    const p1Max = part1RowsNums.length ? Math.max(...part1RowsNums) : 0;
    const p2Min = part2RowsNums.length ? Math.min(...part2RowsNums) : 15;
    const p2Max = part2RowsNums.length ? Math.max(...part2RowsNums) : 15;
    const emptyStartRow = p1Max + 1;
    const emptyEndRow = p2Min - 1;
    const emptyRows = Math.max(0, p2Min - p1Max - 1);

    const manhattan = (a: number, b: number) => Math.abs((a % 10) - (b % 10)) + Math.abs(Math.floor(a / 10) - Math.floor(b / 10));

    return {
        part1Rows: [p1Min, p1Max],
        part2Rows: [p2Min, p2Max],
        emptyRows,
        emptyStartRow,
        emptyEndRow,
        doublesToBridgeCells: doubles && bridge ? bridge.cell - doubles.cell : null,
        doublesToBridgeManhattan: doubles && bridge ? manhattan(doubles.cell, bridge.cell) : null,
        doublesToBridgeRows: doubles && bridge ? Math.floor(bridge.cell / 10) - Math.floor(doubles.cell / 10) : null,
        entranceToBossCells: enter && boss ? boss.cell - enter.cell : null,
        entranceToBossManhattan: enter && boss ? manhattan(enter.cell, boss.cell) : null,
        alchemistPresent: maze.cells.has(KEY_CELLS.alchemist),
        oglinPresent: maze.cells.has(KEY_CELLS.oglin),
    };
}
