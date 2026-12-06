// Ownership: growing the tree of the forest the game generates (docs/scripts/dark-forest.md §6), way first:
// the walk from the cell you came into to the far exit, side passages off it, then the rest. Part of the
// reference model (shifting.ts calls `growTree`); evs/dark-forest.evs takes the same steps with the same
// random numbers. Pure. Depends on nothing of shifting.ts: the forest arrives as the `Growing` view.

/** Cell steps by direction (0 north, 1 east, 2 south, 3 west): cells are `row * 10 + column`. */
export const STEP: readonly number[] = [-10, 1, 10, -1];
/** The PHASE bits growing sets (the same values as shifting.ts PHASE). */
const TREE = 1, GROWING = 16;

/**
 * How the maze is grown, each a chance out of 256 drawn as `below(256) < chance`: `straight` leaves the
 * way going straight on out of the choices (more turns), `toward` keeps only the directions that bring the
 * way nearer the far exit (a shorter way), `branch` gives a cell of the way a side passage (a junction).
 */
export interface Shape { straight: number; toward: number; branch: number }

/** What growing needs of a forest (shifting.ts `Forest`). */
export interface Growing {
    state: number; w: number; h: number; entry: number; exit: number; origin: number; phase: number;
    tree: Uint8Array;
    count: { retries: number };
    below(n: number): number;
    ptr(c: number): number;
    setPtr(c: number, d: number): void;
    inGrid(c: number, d: number): boolean;
}
type Forest = Growing;

// ---- growing the tree (the Everscript generator takes these steps with the same random numbers) ----
// While the tree grows (PHASE.GROWING), the game keeps a bitmap of the cells already in it in the LOOPS
// and HOSTS bytes (bit = cell number, 18 bytes from LOOPS), and sets them back (no loops, $FF) when it is
// grown; the model keeps the bitmap apart. Cells not yet in the tree hold a pointer that never points at
// the cell you came into (see `growTree`), so the room change can show that cell while the rest grows.

const NO_DIR = 4;
const bitCount = (m: number) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1);
/** The `k`-th (from 0) direction set in mask `m`. */
function nthDir(m: number, k: number): number {
    for (let d = 0; d < 4; d++) if (m & (1 << d)) { if (k === 0) return d; k--; }
    return 0;
}
/** The growing tree's cells (the game's bitmap), by forest. */
const grown = new WeakMap<Forest, Uint8Array>();
function inTree(f: Forest, c: number): boolean { return grown.get(f)![c] === 1; }
function addToTree(f: Forest, c: number): void { grown.get(f)![c] = 1; }
/** Sides `c` has while the tree grows: its pointer (not the root's), the cells in the tree that point at it, its exit. */
function growDegree(f: Forest, c: number): number {
    let n = (c !== f.origin ? 1 : 0) + (c === f.entry ? 1 : 0) + (c === f.exit ? 1 : 0);
    for (let d = 0; d < 4; d++) {
        if (!f.inGrid(c, d)) continue;
        const x = c + STEP[d];
        if (x !== f.origin && inTree(f, x) && f.ptr(x) === (d ^ 2)) n++;
    }
    return n;
}
/** Directions from `c` to cells not in the tree, while `c` has room for a side (the root, the cell you came into, only for its first). */
function freeDirs(f: Forest, c: number): number {
    if (growDegree(f, c) >= (c === f.origin ? 2 : 3)) return 0;
    let m = 0;
    for (let d = 0; d < 4; d++) if (f.inGrid(c, d) && !inTree(f, c + STEP[d])) m |= 1 << d;
    return m;
}
/** Directions from `c` that bring it nearer cell `t`. */
function towardDirs(c: number, t: number): number {
    const rc = Math.floor(c / 10), rt = Math.floor(t / 10), kc = c - rc * 10, kt = t - rt * 10;
    return (rt < rc ? 1 : 0) | (kt > kc ? 2 : 0) | (rt > rc ? 4 : 0) | (kt < kc ? 8 : 0);
}
/**
 * One direction out of `m` from cell `c`, which was entered going `came`: going straight on is left out
 * on a roll below `shape.straight` (when there is another choice); with a `target`, the directions
 * nearer it are kept on a roll below `toward` (when there is another choice and one is nearer).
 */
function chooseDir(f: Forest, m: number, c: number, came: number, target: number, toward: number, shape: Shape): number {
    if (came !== NO_DIR && (m & (1 << came)) && bitCount(m) > 1 && f.below(256) < shape.straight) m &= ~(1 << came);
    if (target >= 0 && bitCount(m) > 1 && f.below(256) < toward) { const t = m & towardDirs(c, target); if (t) m = t; }
    return nthDir(m, f.below(bitCount(m)));
}
/** Join the neighbour of `c` in direction `d` to the tree (it points back at `c`); returns it. */
function link(f: Forest, c: number, d: number): number {
    const n = c + STEP[d];
    f.setPtr(n, d ^ 2); addToTree(f, n);
    return n;
}
/**
 * Grow from `s` (entered going `came`): walk into free neighbours, back up along the pointers at a dead
 * end, until back at `s` with nothing free. With a `target`, stop when it joins (true).
 */
function grow(f: Forest, s: number, came: number, target: number, shape: Shape): boolean {
    let c = s;
    for (;;) {
        const m = freeDirs(f, c);
        if (m) {
            const d = chooseDir(f, m, c, came, target, shape.toward, shape);
            c = link(f, c, d); came = d;
            if (c === target) return true;
        } else if (c === s) return false;
        else { c += STEP[f.ptr(c)]; came = NO_DIR; }
    }
}
/**
 * The tree, rooted at the cell you came into (`a`, the origin meanwhile), which takes one side only: its
 * first step is taken before anything else (PHASE.TREE: that cell can be shown now). Then the way from
 * there to the far exit `b`; a side passage off each of its cells on a roll below `shape.branch` (from
 * `b` back); then the rest grown from each cell of the way, its side passages first (every cell left out
 * is next to one of them: a cell the walk backed out of had no free neighbour). A cell can end up with
 * no free neighbour of room (every one at three sides): then the growth starts over after the first step.
 */
export function growTree(f: Forest, a: number, b: number, shape: Shape): void {
    const total = f.w * f.h;
    // Not yet in the tree: a pointer away from `a`'s exit side, so no such cell points at `a`.
    const outward = (a === f.entry ? (f.state === 1 ? 0 : 3) : (f.state === 1 ? 1 : 0)) ^ 2;
    const start = () => { f.tree.fill(outward * 0x55); grown.set(f, new Uint8Array(140)); addToTree(f, a); };
    f.phase |= GROWING;
    start();
    f.origin = a;
    const d0 = chooseDir(f, freeDirs(f, a), a, NO_DIR, b, shape.toward, shape);
    const first = link(f, a, d0);
    f.phase |= TREE;
    for (;;) {
        let ok = first === b || grow(f, first, d0, b, shape);
        if (ok) {
            for (let r = b; r !== a; r += STEP[f.ptr(r)]) {
                if (f.below(256) < shape.branch) { const m = freeDirs(f, r); if (m) link(f, r, nthDir(m, f.below(bitCount(m)))); }
            }
            for (let r = b, prev = -1; r !== a; prev = r, r += STEP[f.ptr(r)]) {
                for (let d = 0; d < 4; d++) {
                    if (!f.inGrid(r, d)) continue;
                    const x = r + STEP[d];
                    if (x !== prev && inTree(f, x) && f.ptr(x) === (d ^ 2)) grow(f, x, NO_DIR, -1, shape);
                }
                grow(f, r, NO_DIR, -1, shape);
            }
            let n = 0;
            for (let c = 0; c < f.h * 10; c++) n += inTree(f, c) ? 1 : 0;
            ok = n === total;
        }
        if (ok) break;
        f.count.retries++;
        start();
        link(f, a, d0);
    }
    grown.delete(f);
    f.phase &= ~GROWING;
}


/**
 * The fast tree (the default): one pass, a cell a random number. Every cell points one of the two ways
 * toward the corner opposite both exits' sides (part 1, exits north and east: the bottom-left corner,
 * south or west; part 2, exits west and north: the bottom-right, south or east), the bottom row and the
 * corner's column straight on; the corner is the origin. A cell gets sides only from its two far
 * neighbours (north and the side away from the corner), so never a fourth, exits included. Rows go top
 * down, every pointer starting south (none points at a cell above), so the cell you came into (`a`) has
 * its sides once its row is done (PHASE.TREE).
 */
export function growFast(f: Growing, a: number): void {
    const left = f.state === 1, across = left ? 3 : 1, edge = left ? 0 : f.w - 1;
    const corner = (f.h - 1) * 10 + edge;
    f.tree.fill(0xaa);
    f.origin = corner;
    for (let r = 0; r < f.h; r++) {
        for (let k = 0; k < f.w; k++) {
            const c = r * 10 + k;
            if (c === corner) continue;
            f.setPtr(c, r === f.h - 1 ? across : k === edge ? 2 : f.below(2) === 0 ? 2 : across);
        }
        if (r === Math.floor(a / 10)) f.phase |= TREE;
    }
}
