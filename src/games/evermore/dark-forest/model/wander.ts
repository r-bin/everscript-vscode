// Ownership: the Wandering forest (docs/todo/dark-forest-fun-mazes.md §3.1): the part is cut into blocks
// of about 3 × 3 cells, a coarse route over the blocks decides the way's big shape, and each block is a
// one-pass staircase toward one of its corners (the block's door out). Part of the reference model
// (shifting.ts calls these); evs/dark-forest.evs takes the same steps. Pure.
//
// Two halves:
// - `wanderPlan` (the tab, when it writes the per-ROM header): the blocks and up to ROUTES coarse routes
//   per part, each a corner and a door direction per block. The search runs here, in TypeScript; the game
//   only picks a route by a random number. No search at run time, no temp bytes.
// - `growWander` (the game, on every visit): the staircases, one block at a time, yours first.
//
// Why every cell keeps 1-3 sides. A block's staircase toward corner K points each cell one of K's two
// directions (the row and the column of K straight on), so a cell gets sides from at most its two
// neighbours on the far sides of those directions: pointer + 2. On the block's other two sides (its
// "open sides", away from K) one of those neighbours is outside the block: pointer + 1, room for one
// side from outside. So a door into a block, the part's entrance and the cell you came into always land
// on an open side; K itself (no pointer in the block, two in) takes its door out or the part's exit.
// The table search checks this for every route (`doorProblems`); the unit test checks it on the grown maze.

import { STEP } from './grow';
import type { Growing } from './grow';
import type { Difficulty } from './maze';

/** At most this many coarse routes per part (the game picks one by a random number). */
export const ROUTES = 16;
/** At most this many blocks per part (the header packs a route into 5 words of 3 blocks). */
export const MAX_BLOCKS = 15;
/** A block's door direction when it holds the part's exit (its corner is the origin). */
export const ORIGIN_OUT = 4;

/** One coarse route: where the entrance may be, the exit cell, and per block its corner and door. */
export interface WanderRoute {
    /** Entrance cells: `entryLo + k * entryStep`, k below `entryN` (part 1 along row 0, part 2 down column 0). */
    entryLo: number; entryN: number; entryStep: number;
    /** The exit cell: the last block's corner. */
    exit: number;
    /** Per block: corner (bit 0 east, bit 1 south) | door direction << 2 (0-3, or ORIGIN_OUT). */
    code: number[];
    /** Blocks on the way, in order (for the tab and the tests; the game does not need it). */
    way: number[];
}
/** One part's blocks and routes. Blocks are numbered row-major: `by * cols + bx`. */
export interface WanderPart {
    /** Block column starts and the part's width after them; block row starts and the height. */
    xs: number[]; ys: number[];
    routes: WanderRoute[];
}
export type WanderPlan = [WanderPart, WanderPart];

interface Rect { x0: number; y0: number; x1: number; y1: number }
const N = 0, E = 1, S = 2, W = 3;

/** Even cuts of `n` cells into `k` blocks (each 2 or more). */
function cuts(n: number, k: number): number[] {
    const out: number[] = [];
    for (let i = 0; i <= k; i++) out.push(Math.round((i * n) / k));
    return out;
}
/** Blocks along a side of `n` cells: 2 or 3 cells each. */
const blocksAlong = (n: number): number => (n >= 4 ? Math.ceil(n / 3) : 1);

export function blockRect(p: Pick<WanderPart, 'xs' | 'ys'>, b: number): Rect {
    const cols = p.xs.length - 1, bx = b % cols, by = Math.floor(b / cols);
    return { x0: p.xs[bx], y0: p.ys[by], x1: p.xs[bx + 1] - 1, y1: p.ys[by + 1] - 1 };
}
/** The block of local cell `c`. */
export function blockOf(p: Pick<WanderPart, 'xs' | 'ys'>, c: number): number {
    const r = Math.floor(c / 10), k = c % 10, cols = p.xs.length - 1;
    let bx = 0, by = 0;
    while (bx + 1 < cols && k >= p.xs[bx + 1]) bx++;
    while (by + 2 < p.ys.length && r >= p.ys[by + 1]) by++;
    return by * cols + bx;
}
/** Block -> cell map (shifting.ts move: a move must not change which blocks touch). */
export function blockMap(p: Pick<WanderPart, 'xs' | 'ys'>): Uint8Array {
    const m = new Uint8Array(140).fill(0xff);
    for (let r = 0; r < p.ys[p.ys.length - 1]; r++) for (let k = 0; k < p.xs[p.xs.length - 1]; k++) m[r * 10 + k] = blockOf(p, r * 10 + k);
    return m;
}
/** A block's corner cell and the two directions its cells point (toward the corner). */
export function cornerOf(r: Rect, corner: number): { k: number; h: number; v: number } {
    return { k: ((corner & 2) ? r.y1 : r.y0) * 10 + ((corner & 1) ? r.x1 : r.x0), h: (corner & 1) ? E : W, v: (corner & 2) ? S : N };
}
/** The block's sides that take a door in: those away from its corner. */
const openSides = (corner: number): number[] => [(corner & 1) ? W : E, (corner & 2) ? N : S];
/** Cell `c` lies on side `d` of rect `r`. */
function onSide(r: Rect, c: number, d: number): boolean {
    const row = Math.floor(c / 10), col = c % 10;
    return d === N ? row === r.y0 : d === S ? row === r.y1 : d === W ? col === r.x0 : col === r.x1;
}

/** mulberry32: the table search's own random numbers (the tab, not the game). */
function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Coarse route lengths (blocks) per difficulty, as a share of the part's blocks: [least, most]. */
const LENGTH: Record<Difficulty, [number, number]> = { easy: [0.5, 1], medium: [0.7, 1], hard: [0.9, 1], insane: [1, 1] };

/**
 * The blocks and coarse routes of part `part` (w × h cells). Part 1: the entrance on the north side, the
 * exit on the east side in the lower half; part 2: the entrance (bridge) on the west side in the lower
 * half, the exit (boss) on the north side in the right half. Deterministic (the header is cached by
 * its text).
 */
export function wanderPart(part: 1 | 2, w: number, h: number, difficulty: Difficulty): WanderPart {
    const cols = blocksAlong(w), rows = blocksAlong(h);
    const xs = cuts(w, cols), ys = cuts(h, rows), nb = cols * rows;
    if (nb > MAX_BLOCKS) throw new Error(`part ${part}: ${nb} blocks (at most ${MAX_BLOCKS})`);
    const p = { xs, ys };
    const random = rng((part * 7919 + w * 131 + h * 17 + difficulty.length * 3) >>> 0);
    const inSide = part === 1 ? N : W, outSide = part === 1 ? E : N;
    const bxOf = (b: number) => b % cols, byOf = (b: number) => Math.floor(b / cols);
    const neighbours = (b: number): [number, number][] => {
        const out: [number, number][] = [];
        if (byOf(b) > 0) out.push([b - cols, N]);
        if (bxOf(b) < cols - 1) out.push([b + 1, E]);
        if (byOf(b) < rows - 1) out.push([b + cols, S]);
        if (bxOf(b) > 0) out.push([b - 1, W]);
        return out;
    };
    const starts = [...Array(nb).keys()].filter((b) => (part === 1 ? byOf(b) === 0 : bxOf(b) === 0));
    const isEnd = (b: number) => (part === 1 ? bxOf(b) === cols - 1 : byOf(b) === 0);
    const [lo, hi] = LENGTH[difficulty];
    const want = [Math.max(Math.min(2, nb), Math.round(lo * nb)), Math.max(Math.min(2, nb), Math.round(hi * nb))];

    // Simple paths from a start block to an end block (randomized depth first, a step budget).
    const paths: number[][] = [];
    let budget = 200_000;
    const shuffle = <T>(a: T[]): T[] => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const walk = (way: number[], used: Set<number>): void => {
        if (--budget < 0 || paths.length >= 4000) return;
        const b = way[way.length - 1];
        if (isEnd(b) && way.length >= want[0] && way.length <= want[1]) paths.push([...way]);
        if (way.length >= want[1]) return;
        for (const [n] of shuffle(neighbours(b))) if (!used.has(n)) { used.add(n); way.push(n); walk(way, used); way.pop(); used.delete(n); }
    };
    for (const s of shuffle([...starts])) walk([s], new Set([s]));
    if (!paths.length) {
        // Nothing that long: the longest ways found from any start.
        budget = 200_000;
        const all: number[][] = [];
        const any = (way: number[], used: Set<number>): void => {
            if (--budget < 0) return;
            const b = way[way.length - 1];
            if (isEnd(b)) all.push([...way]);
            for (const [n] of neighbours(b)) if (!used.has(n)) { used.add(n); way.push(n); any(way, used); way.pop(); used.delete(n); }
        };
        for (const s of starts) any([s], new Set([s]));
        const best = Math.max(...all.map((x) => x.length));
        paths.push(...all.filter((x) => x.length === best));
    }

    const routes: WanderRoute[] = [];
    const seen = new Set<string>();
    for (const way of shuffle(paths)) {
        if (routes.length >= ROUTES) break;
        const r = routeOf(p, part, w, h, way, neighbours, inSide, outSide, difficulty, random);
        if (!r) continue;
        const key = r.code.join(',') + '/' + r.entryLo;
        if (seen.has(key)) continue;
        seen.add(key);
        routes.push(r);
    }
    if (!routes.length) throw new Error(`part ${part} (${w} × ${h}): no coarse route`);
    return { xs, ys, routes };
}

/** Corners and doors for one coarse route, the blocks off it hung on by a door each; null when they do not fit. */
function routeOf(p: Pick<WanderPart, 'xs' | 'ys'>, part: 1 | 2, w: number, h: number, way: number[], neighbours: (b: number) => [number, number][],
    inSide: number, outSide: number, difficulty: Difficulty, random: () => number): WanderRoute | null {
    const nb = (p.xs.length - 1) * (p.ys.length - 1);
    const code = new Array<number>(nb).fill(-1);
    const used = new Set<number>();          // cells taking a door in (one each)
    const dirTo = (a: number, b: number) => neighbours(a).find(([n]) => n === b)![1];
    const cornerOn = (o: number, other: number): number => (o === E ? 1 : o === W ? 0 : o === S ? 2 : 0) | (other === E ? 1 : other === S ? 2 : 0);
    let doorIn = -1;
    for (let i = 0; i < way.length; i++) {
        const b = way[i], r = blockRect(p, b);
        const I = i === 0 ? inSide : (dirTo(b, way[i - 1]));
        const O = i === way.length - 1 ? outSide : dirTo(b, way[i + 1]);
        // K: a corner on side O, away from side I (I across from O: either; harder levels away from the door in).
        let other: number;
        const perp = O === N || O === S ? [E, W] : [N, S];
        if (perp.includes(I)) other = I ^ 2;
        else if (doorIn >= 0 && (difficulty === 'hard' || difficulty === 'insane')) {
            const row = Math.floor(doorIn / 10), col = doorIn % 10;
            other = O === N || O === S ? (col === r.x0 ? E : W) : (row === r.y0 ? S : N);
        } else other = perp[Math.floor(random() * 2)];
        const corner = cornerOn(O, other);
        if (!openSides(corner).includes(I)) return null;
        const { k } = cornerOf(r, corner);
        if (doorIn >= 0 && (doorIn === k || !onSide(r, doorIn, I))) return null;
        code[b] = corner | ((i === way.length - 1 ? ORIGIN_OUT : O) << 2);
        if (i < way.length - 1) { doorIn = k + STEP[O]; used.add(doorIn); }
        else if (!onSide(r, k, outSide)) return null;
    }
    const exit = cornerOf(blockRect(p, way[way.length - 1]), code[way[way.length - 1]] & 3).k;
    // The exit away from the entrance's side: part 1 in the lower half, part 2 in the right half.
    if (part === 1 ? Math.floor(exit / 10) < h >> 1 : exit % 10 < w >> 1 || exit % 10 < 1) return null;
    // The entrance: on the first block's side, part 1 columns 1 to w-2, part 2 in the lower half if it can.
    const first = blockRect(p, way[0]);
    let entryLo: number, entryN: number, entryStep: number;
    if (part === 1) {
        const a = Math.max(first.x0, 1), z = Math.min(first.x1, w - 2);
        if (z < a) return null;
        entryLo = a; entryN = z - a + 1; entryStep = 1;
    } else {
        let a = Math.max(first.y0, h >> 1);
        if (a > first.y1) a = first.y0;
        entryLo = a * 10; entryN = first.y1 - a + 1; entryStep = 10;
    }
    const entries = Array.from({ length: entryN }, (_, k) => entryLo + k * entryStep);
    if (entries.includes(cornerOf(first, code[way[0]] & 3).k)) return null;

    // The blocks off the way: each hangs on an attached block by a door from one of its corners into a
    // cell on an open side of that block (not a corner, an entrance or a door cell already).
    const hung = new Set(way);
    for (let guard = 0; hung.size < nb && guard < nb * 4; guard++) {
        const loose = shuffleList([...Array(nb).keys()].filter((b) => !hung.has(b)), random);
        let placed = false;
        for (const b of loose) {
            const r = blockRect(p, b);
            const options: [number, number][] = [];
            for (const [x, O] of neighbours(b)) {
                if (!hung.has(x)) continue;
                const xc = code[x] & 3, xr = blockRect(p, x), xk = cornerOf(xr, xc).k;
                if (!openSides(xc).includes(O ^ 2)) continue;
                const perp = O === N || O === S ? [E, W] : [N, S];
                for (const other of perp) {
                    const corner = cornerOn(O, other), t = cornerOf(r, corner).k + STEP[O];
                    if (t === xk || used.has(t) || entries.includes(t) || t === exit || !onSide(xr, t, O ^ 2)) continue;
                    options.push([corner, O]);
                }
            }
            if (!options.length) continue;
            const [corner, O] = options[Math.floor(random() * options.length)];
            code[b] = corner | (O << 2);
            used.add(cornerOf(r, corner).k + STEP[O]);
            hung.add(b);
            placed = true;
            break;
        }
        if (!placed) return null;
    }
    if (hung.size < nb) return null;
    return { entryLo, entryN, entryStep, exit, code, way };
}
function shuffleList<T>(a: T[], random: () => number): T[] {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
}

/** Both parts' plans for a config's sizes. */
export function wanderPlan(sizes: [[number, number], [number, number]], difficulty: Difficulty): WanderPlan {
    return [wanderPart(1, sizes[0][0], sizes[0][1], difficulty), wanderPart(2, sizes[1][0], sizes[1][1], difficulty)];
}

/**
 * Grow the Wandering tree of route `route` (the exits are placed): every pointer `outward` (away from the
 * arrival's exit side, so no cell seems to point at the cell you came into), each block's corner pointed
 * through its door (the last block's is the origin, on the exit), then the block you came into (PHASE.TREE:
 * that cell has its sides), then the other blocks in order. A cell points along its corner's row or column
 * straight on, else one of the corner's two directions at random.
 */
export function growWander(f: Growing, p: WanderPart, route: WanderRoute, arrival: number, outward: number): void {
    const nb = (p.xs.length - 1) * (p.ys.length - 1);
    f.tree.fill(outward * 0x55);
    for (let b = 0; b < nb; b++) {
        const c = route.code[b], { k } = cornerOf(blockRect(p, b), c & 3);
        if (c >> 2 === ORIGIN_OUT) f.origin = k; else f.setPtr(k, c >> 2);
    }
    const first = blockOf(p, arrival);
    for (let i = -1; i < nb; i++) {
        const b = i < 0 ? first : i;
        if (i === first) continue;
        const r = blockRect(p, b), { k, h, v } = cornerOf(r, route.code[b] & 3);
        const kr = Math.floor(k / 10), kc = k % 10;
        for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) {
            const c = y * 10 + x;
            if (c === k) continue;
            f.setPtr(c, y === kr ? h : x === kc ? v : f.below(2) === 0 ? v : h);
        }
        if (i < 0) f.phase |= 1; // PHASE.TREE
    }
}
