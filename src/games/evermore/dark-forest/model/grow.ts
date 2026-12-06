// Ownership: growing the tree of the forest the game generates (docs/scripts/dark-forest.md §6): fast (one
// pass toward a corner) or twisty (way first: the walk from the cell you came into to the far exit, then the
// rest grown from the way, your end first). Part of the reference model (shifting.ts calls these);
// evs/dark-forest.evs takes the same steps, with the game's random numbers (the model draws its own: a
// preview is one forest the game could make). Pure. Depends on nothing of shifting.ts: the forest arrives
// as the `Growing` view.

/** Cell steps by direction (0 north, 1 east, 2 south, 3 west): cells are `row * 10 + column`. */
export const STEP: readonly number[] = [-10, 1, 10, -1];
/** The PHASE bits growing sets (the same values as shifting.ts PHASE). */
const TREE = 1, GROWING = 16, WAY = 32;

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
    reroot(c: number): void;
}
type Forest = Growing;

// ---- the twisty tree ------------------------------------------------------------------------------
// While it grows (PHASE.GROWING) the game keeps a bitmap of the cells already in the tree in the LOOPS and
// HOSTS bytes (bit = cell number, 18 bytes from LOOPS) and sets them back (no loops, $FF) when it is
// grown; the model keeps the bitmap apart. Cells not yet in the tree hold a pointer that never points at
// the cell you came into, so the room change can show that cell at once. A room change shows any other
// cell once it is settled: in the tree with every neighbour in it (its sides cannot change any more; a
// cell only gains a side when a cell not yet in the tree joins it). PHASE.WAY: the way is grown and the
// tree rooted at the far exit (the owl's way is known).

const NO_DIR = 4;
/** A random direction set in mask `m` (non-empty): a random start, then round to the next one set (the game's way: cheap). */
function pickDir(f: Forest, m: number): number {
    let d = f.below(4);
    while (!(m & (1 << d))) d = (d + 1) & 3;
    return d;
}
/** The growing tree's cells (the game's bitmap) and the cell you came into, by forest. */
const grown = new WeakMap<Forest, { cells: Uint8Array; arrival: number }>();
function inTree(f: Forest, c: number): boolean { return grown.get(f)!.cells[c] === 1; }
function addToTree(f: Forest, c: number): void { grown.get(f)!.cells[c] = 1; }
/** Sides `c` has while the tree grows: its pointer (not the origin's), the cells in the tree that point at it, its exit. */
function growDegree(f: Forest, c: number): number {
    let n = (c !== f.origin ? 1 : 0) + (c === f.entry ? 1 : 0) + (c === f.exit ? 1 : 0);
    for (let d = 0; d < 4; d++) {
        if (!f.inGrid(c, d)) continue;
        const x = c + STEP[d];
        if (x !== f.origin && inTree(f, x) && f.ptr(x) === (d ^ 2)) n++;
    }
    return n;
}
/** Directions from `c` to cells not in the tree, while `c` has room for a side (the cell you came into: one only). */
function freeDirs(f: Forest, c: number, fresh = false): number {
    let m = 0;
    for (let d = 0; d < 4; d++) if (f.inGrid(c, d) && !inTree(f, c + STEP[d])) m |= 1 << d;
    if (m && !fresh && growDegree(f, c) >= (c === grown.get(f)!.arrival ? 2 : 3)) return 0;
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
 * nearer it are kept on a roll below `shape.toward` (when there is another choice and one is nearer).
 */
function chooseDir(f: Forest, m: number, c: number, came: number, target: number, shape: Shape): number {
    if (came !== NO_DIR && (m & (1 << came)) && (m & (m - 1)) && f.below(256) < shape.straight) m &= ~(1 << came);
    if (target >= 0 && (m & (m - 1)) && f.below(256) < shape.toward) { const t = m & towardDirs(c, target); if (t) m = t; }
    return pickDir(f, m);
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
    let c = s, fresh = false;
    for (;;) {
        const m = freeDirs(f, c, fresh);
        fresh = false;
        if (m) {
            const d = chooseDir(f, m, c, came, target, shape);
            c = link(f, c, d); came = d; fresh = true;
            if (c === target) return true;
        } else if (c === s) return false;
        else { c += STEP[f.ptr(c)]; came = NO_DIR; }
    }
}
/**
 * The twisty tree, from the cell you came into (`a`, the origin meanwhile), which takes one side only:
 * 1. its first step (PHASE.TREE: that cell can be shown);
 * 2. the way: a walk that backs up at dead ends until the far exit `b` joins;
 * 3. re-root at `b` (PHASE.WAY): the pointers now lead from `a` along the way to `b`;
 * 4. along the way from `a`'s end: a side passage off each cell on a roll below `shape.branch`;
 * 5. along the way from `a`'s end again: the rest grown from each cell's side passages and the cell (a
 *    cell the walk backed out of had no free neighbour, so every cell still out is next to one of them).
 *    Your end settles first.
 * The game may also settle a cell early when a room change waits for it (the .evs `serve`).
 * A cell can end up with every neighbour at three sides: then the growth starts over after step 1 (never
 * on Hard or Insane over all seeds; rare on the smallest parts).
 */
export function growTree(f: Forest, a: number, b: number, shape: Shape): void {
    const total = f.w * f.h;
    // Not yet in the tree: a pointer away from `a`'s exit side, so no such cell points at `a`.
    const outward = (a === f.entry ? (f.state === 1 ? 0 : 3) : (f.state === 1 ? 1 : 0)) ^ 2;
    const start = () => { f.tree.fill(outward * 0x55); grown.set(f, { cells: new Uint8Array(140), arrival: a }); addToTree(f, a); f.origin = a; };
    f.phase |= GROWING;
    start();
    const d0 = chooseDir(f, freeDirs(f, a), a, NO_DIR, b, shape);
    const first = link(f, a, d0);
    f.phase |= TREE;
    for (;;) {
        // (In the game a cell settled early, below, can take `b` as a side passage: then the way is the tree's.)
        let ok = first === b || grow(f, first, d0, b, shape) || inTree(f, b);
        if (ok) {
            f.reroot(b);
            f.phase |= WAY;
            for (let r = first; ; r += STEP[f.ptr(r)]) {
                if (f.below(256) < shape.branch) { const m = freeDirs(f, r); if (m) link(f, r, pickDir(f, m)); }
                if (r === b) break;
            }
            for (let r = first, prev = a; ; prev = r, r += STEP[f.ptr(r)]) {
                for (let d = 0; d < 4; d++) {
                    if (!f.inGrid(r, d)) continue;
                    const x = r + STEP[d];
                    if (x !== prev && inTree(f, x) && f.ptr(x) === (d ^ 2)) grow(f, x, NO_DIR, -1, shape);
                }
                grow(f, r, NO_DIR, -1, shape);
                if (r === b) break;
            }
            // In the game a room change may settle a cell early (side passages into all its free neighbours,
            // `serve` in the .evs): those can lie off the way, so a sweep grows from any cell with a free
            // neighbour (in the model, which has no room changes, it finds none).
            for (let c = 0; c < f.h * 10; c++) if (c % 10 < f.w && inTree(f, c)) grow(f, c, NO_DIR, -1, shape);
            let n = 0;
            for (let c = 0; c < f.h * 10; c++) n += inTree(f, c) ? 1 : 0;
            ok = n === total;
        }
        if (ok) break;
        f.count.retries++;
        f.phase &= ~WAY;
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
