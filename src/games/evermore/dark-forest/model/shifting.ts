// Ownership: the Dark Forest the game generates itself (docs/scripts/dark-forest.md §6): an Origin Shift
// maze, two bits per cell in the temp block, made by room 0x22's enter script when the block is empty
// and optionally shifted while you walk. This is the reference model: the Everscript generator
// (evs/dark-forest.evs) takes these steps, drawing from the game's own generator (so its forest is one
// this model could make, not the same one; the model draws xorshift16 for previews and tests). The
// in-game walk checks the block for consistency instead (tools/dark-forest/walk.mts --dynamic). Pure.
//
// A maze is a tree: every cell points at one neighbour, all pointers lead to one cell, the origin.
// Two cells are joined when one points at the other. The tree is grown way first: a walk from the cell
// you came into to the far exit (it prefers turning, and on easier levels heads for the exit), then a
// side passage off the way's cells, then the rest of the forest grown from the way (every side passage
// is a junction you must choose at). Shifting is Origin Shift: a move points the origin at a random
// neighbour, which becomes the new origin; the maze stays a tree (one way between any two cells), so
// the exit stays reachable however often it moves. Cells are local numbers `row * 10 + column`; the game's cell
// (`temp[1]`) is `BASE + local`, BASE 0 for the first part and 150 for the second, as in vanilla.

import { TEMPLATES, owlKeepCell, resolveOwlMode, templateOf } from './maze';
import { STEP, growFast, growTree } from './grow';
import { BLOCK_BRANCH, BLOCK_JOIN, MAX_BLOCKS, ROUTES, blockMap, growWander, wanderPlan } from './wander';
import type { WanderPlan } from './wander';
import type { Shape } from './grow';
export type { Shape } from './grow';
import type { Difficulty, Exit, Maze, OwlMode, ResolvedOwlMode, Side } from './maze';

/** Directions as the matrix stores them (two bits): 0 north, 1 east, 2 south, 3 west. Side bits: 1 << direction. */
const DIRS: readonly Side[] = ['N', 'E', 'S', 'W'];
/** Side mask (N 1, E 2, S 4, W 8) -> template, 0 for none (no sides, or the cross). */
export const SIDES_OF: readonly number[] = Array.from({ length: 16 }, (_, mask) => {
    const key = DIRS.filter((_, d) => mask & (1 << d)).join('');
    return TEMPLATES.find((t) => t.sides === key)?.id ?? 0;
});

/**
 * The maze block in the temp area (`$7E:2834` + {@link MAZE_TEMP}): byte offsets in it. STATE, W and H
 * are bytes, the rest words; LOOPS 4 words, HOSTS 17 bytes, TREE 35 bytes (140 cells, 2 bits each).
 * evs/dark-forest.evs names the same addresses (enum MAZE); the ROM test checks they agree.
 */
export const BLOCK = {
    STATE: 0, W: 1, H: 2, BASE: 3, ORIGIN: 5, ENTRY: 7, EXIT: 9, RNG: 11, SEED: 13, EXTRA: 15,
    LOOPS: 17, HOSTS: 25, TREE: 42, PHASE: 77, SIZE: 78,
} as const;
/**
 * PHASE bits: the cell you came into has its sides (it can be looked up), the maze is done, you came in by
 * the exit side, the first cell was looked up, the tree is growing (LOOPS and HOSTS are its bitmap
 * meanwhile), the twisty way is grown and the tree rooted at the far exit (settled cells can be looked up
 * before DONE), and a room change waits for the generator (it stops pausing for the game meanwhile: the
 * screen is black anyway).
 */
export const PHASE = { TREE: 1, DONE: 2, FROM_EXIT: 4, SEEN: 8, GROWING: 16, WAY: 32, HURRY: 64 } as const;
/**
 * Where the block starts in the temp area. Room 0x22's own scripts use temp bytes 0-14 (the flag byte 0,
 * the words at 1, 3, 5, 7, 9, 11 and 13; census in docs/scripts/dark-forest.md §6). Everscript's
 * `CUSTOM_MEMORY` starts at `$7E:2891` (temp byte 93). The block is bytes 15-92 (`$7E:2843`-`$2890`);
 * the generator's own variables are its script's locals (`arg[]`), not temp.
 */
export const MAZE_TEMP = 15;
const TEMP_AREA = 0x7e2834;
export const MAZE_AT = TEMP_AREA + MAZE_TEMP;
/** Up to this many per-cell extras (sniff spots, the vendor, the Oglin) are moved to new cells. */
export const MAX_HOSTS = 17;
/** A loop entry is `(cell + 1) | direction << 8`, 0 for none. Direction 1 east or 2 south. */
const MAX_LOOPS = 4, NONE = 0, NO_HOST = 0xff, NO_EXTRA = 0xfffe;
/** No frozen cell. */
const FREE = -1;

export type ShiftMode = 'off' | 'enter' | 'transition' | 'timer';

export interface PartConfig { w: number; h: number; loops: number; shiftMoves: number }
export interface DynamicConfig {
    parts: [PartConfig, PartConfig];
    shape: Shape;
    /** Grow the twisty tree (way first: more turns and junctions, ~2-6 s of lag in the game) instead of the fast one-pass tree. */
    twisty: boolean;
    /**
     * Wandering (model/wander.ts): blocks and coarse routes per part, made by the tab; the game grows one
     * random tree per block along a route it picks. Shifting then stays inside the blocks. null: fast or twisty.
     */
    wander: WanderPlan | null;
    /** Wandering: the chance out of 256 that a block's tree branches instead of walking on (wander.ts BLOCK_BRANCH). */
    blockBranch: number;
    /** Wandering: the chance out of 256 that a hunt joins a corridor cell, making a junction (wander.ts BLOCK_JOIN). */
    blockJoin: number;
    /** The generator's VM work between pauses (dynamic-rom.ts VM_BUDGET when left out). Pacing only: the maze is the same. */
    budget?: number;
    /** The same while a room change waits (dynamic-rom.ts VM_HURRY when left out). */
    hurry?: number;
    /** The owl perches on cells of the way from the part's entrance to its exit (filtered by owlMode). */
    owls: boolean;
    /** Complex owl rule: all route cells, junctions only, percentage (75/50/25), or off. */
    owlMode: ResolvedOwlMode;
    /** Shift on every room change (off: the maze stays as it was made until you leave). */
    shifting: boolean;
    /** When Origin Shift runs: off, on enter, on room transition, or on a periodic timer. */
    shiftMode: ShiftMode;
    /** Set Boy & Dog INVINCIBLE attribute on room lookup so enemies can stay active. */
    invincible: boolean;
    /** A fixed seed (tests); 0: the frame counter when you walk in. */
    seed: number;
}
/** A per-cell extra moved to a cell with its template: its vanilla cell number, template and part. */
export interface Extra { cell: number; template: number; part: 1 | 2 }
/** The canopy choices (chain index) by area kind, and the owl's spot per canopy choice (0: none, else spot + 1). */
export interface CanopyTables { wide: number[]; narrow: number[]; owlSpot: number[] }

/**
 * Sizes, shape and loops per difficulty (docs/scripts/dark-forest.md §6). Loops only when asked. Harder:
 * a bigger grid, a way that turns more and heads less for the exit, more junctions on it (measured over
 * many seeds in §6: turns and junctions on the way grow with the level).
 */
const SIZES: Record<Difficulty, { p1: [number, number]; p2: [number, number]; shape: Shape; loops: number }> = {
    easy: { p1: [5, 6], p2: [4, 3], shape: { straight: 128, toward: 128, branch: 128 }, loops: 4 },
    medium: { p1: [7, 10], p2: [6, 4], shape: { straight: 166, toward: 77, branch: 192 }, loops: 2 },
    hard: { p1: [9, 12], p2: [8, 5], shape: { straight: 192, toward: 38, branch: 256 }, loops: 2 },
    insane: { p1: [9, 14], p2: [9, 10], shape: { straight: 218, toward: 0, branch: 256 }, loops: 1 },
};

/** At most this many shift moves a room change: each costs the script VM ~1.5 frames of black screen (Hard's 27 took ~40). */
const SHIFT_MOVES = 8;

export function dynamicConfig(difficulty: Difficulty, opts: { loops?: boolean; owls?: boolean; owlMode?: OwlMode; shifting?: boolean; shiftMode?: ShiftMode; twisty?: boolean; wander?: boolean; invincible?: boolean; seed?: number } = {}): DynamicConfig {
    const s = SIZES[difficulty];
    const part = ([w, h]: [number, number]): PartConfig => ({ w, h, loops: opts.loops ? s.loops : 0, shiftMoves: Math.min(SHIFT_MOVES, (w * h) >> 2) });
    const wander = opts.wander === true;
    const shiftMode: ShiftMode = opts.shiftMode ?? (opts.shifting ? 'transition' : 'off');
    const owlMode: ResolvedOwlMode = resolveOwlMode(opts.owlMode ?? (opts.owls === false ? 'off' : 'all'), difficulty);
    return {
        parts: [part(s.p1), part(s.p2)], shape: { ...s.shape }, twisty: !wander && opts.twisty === true,
        wander: wander ? wanderPlan([s.p1, s.p2], difficulty) : null, blockBranch: BLOCK_BRANCH[difficulty], blockJoin: BLOCK_JOIN[difficulty],
        owls: owlMode !== 'off', owlMode, shifting: shiftMode === 'transition', shiftMode, invincible: opts.invincible !== false, seed: (opts.seed ?? 0) & 0xffff,
    };
}

/** Problems with a config the native code would not survive. */
export function configProblems(c: DynamicConfig): string[] {
    const out: string[] = [];
    c.parts.forEach((p, k) => {
        if (p.w < 4 || p.w > 9) out.push(`part ${k + 1}: width ${p.w} (4-9: column 9 holds the east exits' numbers)`);
        if (p.h < 2 || p.h > (k === 0 ? 14 : 10)) out.push(`part ${k + 1}: height ${p.h} (part 1 rows 0-13, part 2 rows 15-24)`);
        if (p.loops > MAX_LOOPS) out.push(`part ${k + 1}: at most ${MAX_LOOPS} loops`);
        if (p.shiftMoves > 0x7fff) out.push(`part ${k + 1}: too many moves`);
    });
    for (const [k, v] of Object.entries(c.shape)) if (!(v >= 0 && v <= 256)) out.push(`${k}: ${v} (a chance out of 256)`);
    if (!(c.blockBranch >= 0 && c.blockBranch <= 256)) out.push(`blockBranch: ${c.blockBranch} (a chance out of 256)`);
    if (!(c.blockJoin >= 0 && c.blockJoin <= 256)) out.push(`blockJoin: ${c.blockJoin} (a chance out of 256)`);
    if (c.wander && c.twisty) out.push('wandering and twisty are two growths: one at a time');
    c.wander?.forEach((p, k) => {
        const nb = (p.xs.length - 1) * (p.ys.length - 1);
        if (!p.routes.length || p.routes.length > ROUTES) out.push(`part ${k + 1}: ${p.routes.length} coarse routes (1-${ROUTES})`);
        if (nb > MAX_BLOCKS) out.push(`part ${k + 1}: ${nb} blocks (the header packs ${MAX_BLOCKS})`);
    });
    return out;
}

/** The model's own random numbers (previews, tests): xorshift16 (7, 9, 8); `below(n)` = the high byte times n, over 256 (n <= 255). The game draws from its generator instead. */
export function next(x: number): number {
    x ^= (x << 7) & 0xffff; x ^= x >> 9; x ^= (x << 8) & 0xffff;
    return x & 0xffff;
}

/** The maze as the block holds it. */
export class Forest {
    state = 0; w = 0; h = 0; base = 0; origin = 0; entry = 0; exit = 0; rng = 1; seed = 1; phase = 0;
    extra = NO_EXTRA;
    tree = new Uint8Array(35);
    loops: number[] = [NONE, NONE, NONE, NONE];
    hosts: number[] = new Array(MAX_HOSTS).fill(NO_HOST);
    /** Rewires, reversals and refusals, and how often the growth started over (counted by the model only). */
    count = { rewired: 0, reversed: 0, refused: 0, retries: 0 };

    get limit(): number { return this.h * 10; }
    /** A loop entry's cell and direction. */
    private loopAt(e: number): [number, number] { return [(e & 0xff) - 1, e >> 8]; }
    below(n: number): number { this.rng = next(this.rng); return ((this.rng >> 8) * n) >> 8; }

    ptr(c: number): number { return (this.tree[c >> 2] >> ((c & 3) * 2)) & 3; }
    setPtr(c: number, d: number): void { const s = (c & 3) * 2; this.tree[c >> 2] = (this.tree[c >> 2] & ~(3 << s)) | (d << s); }
    inGrid(c: number, d: number): boolean {
        const col = c % 10;
        return d === 0 ? c >= 10 : d === 1 ? col < this.w - 1 : d === 2 ? c + 10 < this.limit : col > 0;
    }
    /** A block read while the tree grows (PHASE.GROWING): its bitmap of the cells in the tree (LOOPS and HOSTS bytes), else null. */
    growing: Uint8Array | null = null;
    /** Cell `x` is in the tree: always, but while a block read mid-growth says otherwise (a cell not in it points nowhere). */
    grown(x: number): boolean { return !this.growing || ((this.growing[x >> 3] >> (x & 7)) & 1) === 1; }
    /** `x` points at `c` (the origin points nowhere). */
    pointsAt(x: number, c: number): boolean { return x !== this.origin && x + STEP[this.ptr(x)] === c; }
    entrySide(): number { return this.state === 1 ? 1 : 8; }
    exitSide(): number { return this.state === 1 ? 2 : 1; }

    /** Open sides of local cell `c` (N 1, E 2, S 4, W 8): its pointer, neighbours pointing at it, loops, exits. */
    sides(c: number): number {
        let s = c !== this.origin ? 1 << this.ptr(c) : 0;
        for (let d = 0; d < 4; d++) if (this.inGrid(c, d) && this.pointsAt(c + STEP[d], c) && this.grown(c + STEP[d])) s |= 1 << d;
        for (const e of (this.phase & PHASE.GROWING ? [] : this.loops)) {
            if (e === NONE) continue;
            const [a, d] = this.loopAt(e);
            if (a === c) s |= 1 << d;
            if (a + STEP[d] === c) s |= 1 << (d ^ 2);
        }
        if (c === this.entry) s |= this.entrySide();
        if (c === this.exit) s |= this.exitSide();
        return s;
    }
    degree(c: number): number { let s = this.sides(c), n = 0; while (s) { n += s & 1; s >>= 1; } return n; }
    template(c: number): number { return SIDES_OF[this.sides(c)]; }
    isLoop(a: number, b: number): boolean {
        return this.loops.some((e) => { if (e === NONE) return false; const [c, d] = this.loopAt(e); return (c === a && c + STEP[d] === b) || (c === b && c + STEP[d] === a); });
    }

    /**
     * One Origin Shift move. `frozen`: a local cell whose sides must not change (the one you stand in), or -1.
     * `blocks` (Wandering: cell -> block): a move must keep which blocks touch, so it is refused unless the
     * passage it removes (new origin -> its old target) ends in the old origin's block: then it either stays
     * inside one block or slides a door along the same border.
     */
    move(frozen: number, blocks: Uint8Array | null = null): void {
        const o = this.origin;
        const dirs = [0, 1, 2, 3].filter((d) => this.inGrid(o, d));
        const d = dirs[this.below(dirs.length)];
        const n = o + STEP[d];
        if (n + STEP[this.ptr(n)] === o) { this.setPtr(o, d); this.origin = n; this.count.reversed++; return; }
        const p = n + STEP[this.ptr(n)];
        if ((blocks && blocks[o] !== blocks[p]) || this.isLoop(o, n) || this.degree(o) >= 3 || (frozen !== FREE && (frozen === o || frozen === n || frozen === p))) { this.count.refused++; return; }
        this.setPtr(o, d); this.origin = n; this.count.rewired++;
    }

    /** Make `x` the origin by turning the pointers on its way to the origin round (no passage changes). */
    reroot(x: number): void {
        if (x === this.origin) return;
        let d = this.ptr(x), cur = x + STEP[d], back = d ^ 2;
        for (;;) {
            if (cur === this.origin) { this.setPtr(cur, back); break; }
            const d2 = this.ptr(cur);
            this.setPtr(cur, back);
            back = d2 ^ 2; cur += STEP[d2];
        }
        this.origin = x;
    }

    /** The cells from the entrance to the origin (the exit after {@link reroot}). */
    route(): number[] {
        const out: number[] = [];
        for (let c = this.entry, guard = 0; guard < 140; guard++) { out.push(c); if (c === this.origin) break; c += STEP[this.ptr(c)]; }
        return out;
    }

    /** The game's numbers of the part's two exits (`temp[1]` one step outside). */
    entryNo(): number { return this.base + this.entry + STEP[this.state === 1 ? 0 : 3]; }
    exitNo(): number { return this.base + this.exit + STEP[this.state === 1 ? 1 : 0]; }
}

/** The pointer of a cell not grown yet: away from the arrival's exit side (part 1 north / east, part 2 west / north), so it never points at the cell you came into. */
const outwardOf = (part: 1 | 2, fromExit: boolean): number => (part === 1 ? (fromExit ? 3 : 2) : (fromExit ? 2 : 1));

/**
 * Generate part `part` (1 or 2) from `seed` (non-zero), as the game does: the enter script places the
 * exits, then a thread of its own grows the tree: fast (one pass, `growFast`) or twisty (from the cell
 * you came into, `growTree`; `fromExit`: you came in by the exit side); PHASE.TREE once that cell has its
 * sides. Then it adds the loops and re-roots at the exit (PHASE.DONE). Extras are placed by {@link lookup}.
 */
export function generate(cfg: DynamicConfig, _extras: Extra[], part: 1 | 2, seed: number, fromExit = false): Forest {
    const f = new Forest(), pc = cfg.parts[part - 1];
    f.state = part; f.w = pc.w; f.h = pc.h; f.base = part === 1 ? 0 : 150; f.rng = seed; f.seed = seed;
    // Exits: the Doubles exit and the bridge in the lower half, Timberdrake's exit in the right half.
    // Wandering: a coarse route first; its last block's corner is the exit, the entrance on its first block.
    const low = f.h >> 1, mid = f.w >> 1;
    const plan = cfg.wander?.[part - 1] ?? null;
    const route = plan ? plan.routes[f.below(plan.routes.length)] : null;
    if (route) {
        f.entry = route.entryLo + f.below(route.entryN) * route.entryStep;
        f.exit = route.exit;
    } else if (part === 1) {
        f.entry = 1 + f.below(f.w - 2);
        f.exit = (low + f.below(f.h - low)) * 10 + f.w - 1;
    } else {
        const row = low + f.below(f.h - low);
        f.entry = row * 10;
        let col = mid + f.below(f.w - 1 - mid);
        // Bridge in row 1 and the boss exit in column 1 would give one of them a fourth side.
        if (row === 1 && col === 1) col = f.w - 2;
        f.exit = col;
    }
    f.phase = fromExit ? PHASE.FROM_EXIT : 0;
    const arrival = fromExit ? f.exit : f.entry;
    if (plan && route) growWander(f, plan, route, arrival, outwardOf(part, fromExit), cfg.blockBranch, cfg.blockJoin);
    else if (cfg.twisty) growTree(f, arrival, fromExit ? f.entry : f.exit, cfg.shape);
    else growFast(f, arrival);
    // Loops: extra passages between cells that both have room for a side.
    for (let added = 0, tries = pc.loops * 8; added < pc.loops && tries > 0; tries--) {
        const r = f.below(f.h), k = f.below(f.w), d = f.below(2) === 0 ? 1 : 2;
        const c = r * 10 + k;
        if (d === 1 ? k === f.w - 1 : r === f.h - 1) continue;
        const n = c + STEP[d];
        if (c === arrival || n === arrival || f.pointsAt(c, n) || f.pointsAt(n, c) || f.isLoop(c, n) || f.degree(c) >= 3 || f.degree(n) >= 3) continue;
        f.loops[added++] = (c + 1) | (d << 8);
    }
    f.reroot(f.exit);
    if (cfg.shiftMode === 'enter') {
        const blocks = cfg.wander ? blockMap(cfg.wander[part - 1]) : null;
        if (blocks) f.reroot(f.below(f.h) * 10 + f.below(f.w));
        for (let i = 0; i < pc.shiftMoves * 2; i++) f.move(arrival, blocks);
        f.reroot(f.exit);
    }
    f.phase |= PHASE.DONE;
    return f;
}

/**
 * The room change into game cell `cell`: shift (when on, from the second room change of a visit, the
 * cell frozen), then the template (`temp[5]`)
 * and the extra the cell shows (EXTRA: the vanilla cell whose sniff spot, vendor or Oglin it hosts).
 * Extras are placed here, not when the part is made (evaluating every cell's sides is what the script VM
 * is slow at): a cell that hosts nothing yet, entered with the template of an extra of this part that has
 * no cell yet, takes the first such extra on a roll of 1 in 2. A host shows its extra while its template
 * is the extra's (with shifting it can change). Returns the template.
 */
export function lookup(f: Forest, cfg: DynamicConfig, extras: Extra[], cell: number): number {
    const local = cell - f.base;
    if (cfg.shifting && f.phase & PHASE.SEEN) {
        // Wandering: start from a random cell (re-rooted there), so the moves stir the whole forest over time, not only round the exit.
        const blocks = cfg.wander ? blockMap(cfg.wander[f.state - 1]) : null;
        if (blocks) f.reroot(f.below(f.h) * 10 + f.below(f.w));
        for (let i = 0; i < cfg.parts[f.state - 1].shiftMoves; i++) f.move(local, blocks);
        f.reroot(f.exit);
    }
    const t = f.template(local);
    f.extra = NO_EXTRA;
    const n = Math.min(extras.length, MAX_HOSTS);
    const here = f.hosts.slice(0, n).indexOf(local);
    // Not before PHASE.DONE: HOSTS is the growing tree's bitmap then (the cell you came into, an exit cell, hosts nothing anyway).
    if (!(f.phase & PHASE.DONE)) { /* nothing */ } else if (here >= 0) {
        if (extras[here].template === t) f.extra = extras[here].cell;
    } else if (local !== f.entry && local !== f.exit) {
        const i = extras.slice(0, n).findIndex((x, k) => x.part === f.state && x.template === t && f.hosts[k] === NO_HOST);
        if (i >= 0 && f.below(2) === 0) { f.hosts[i] = local; f.extra = extras[i].cell; }
    }
    f.phase |= PHASE.SEEN;
    return t;
}

/** The canopy choice (index into the vanilla chain) for game cell `cell` showing template `t`: by area width, `cell * 7 + seed` round its pool. */
export function canopyOf(f: Forest, tables: CanopyTables, t: number, cell: number): number {
    const pool = (templateOf(t)?.area ?? 0) <= 2 ? tables.wide : tables.narrow;
    const v = cell * 7 + (f.seed & 0xff);
    return pool[v - Math.floor(v / pool.length) * pool.length];
}

/** The owl's spot in game cell `cell` (0: hidden, else spot + 1): on the way from the entrance to the exit, filtered by `owlMode`, at the spot that goes with the canopy. */
export function owlOf(f: Forest, cfg: DynamicConfig, tables: CanopyTables, t: number, cell: number): number {
    return cfg.owls && f.route().includes(cell - f.base) && owlKeepCell(cell, t, f.seed, cfg.owlMode) ? tables.owlSpot[canopyOf(f, tables, t, cell)] : 0;
}

/** The part's maze as the tab draws it: game cell -> template, its two exits named as vanilla's. */
export function toMaze(f: Forest): Maze {
    const cells = new Map<number, number>();
    for (let r = 0; r < f.h; r++) for (let k = 0; k < f.w; k++) cells.set(f.base + r * 10 + k, f.template(r * 10 + k));
    const [inLabel, outLabel] = f.state === 1 ? ['entrance', 'doubles'] : ['bridge', 'boss'];
    const [inSide, outSide]: Side[] = f.state === 1 ? ['N', 'E'] : ['W', 'N'];
    const exits: Exit[] = [
        { cell: f.base + f.entry, side: inSide, to: f.entryNo(), label: inLabel },
        { cell: f.base + f.exit, side: outSide, to: f.exitNo(), label: outLabel },
    ];
    return { cells, exits };
}

/** Both parts in one maze (the preview), each generated from its own seed. */
export function previewMaze(cfg: DynamicConfig, extras: Extra[], seed: number): { maze: Maze; parts: Forest[] } {
    const s = (seed & 0xffff) || 1;
    const parts = [generate(cfg, extras, 1, s), generate(cfg, extras, 2, next(s) || 1)];
    const ms = parts.map(toMaze);
    return { maze: { cells: new Map([...ms[0].cells, ...ms[1].cells]), exits: [...ms[0].exits, ...ms[1].exits] }, parts };
}

// ---- The block in WRAM ------------------------------------------------------------------------

/** The block's bytes (what the game's generator leaves in WRAM). */
export function encodeBlock(f: Forest): Uint8Array {
    const b = new Uint8Array(BLOCK.SIZE);
    const w16 = (at: number, v: number) => { b[at] = v & 0xff; b[at + 1] = (v >> 8) & 0xff; };
    b[BLOCK.STATE] = f.state; b[BLOCK.W] = f.w; b[BLOCK.H] = f.h; w16(BLOCK.BASE, f.base); w16(BLOCK.ORIGIN, f.origin);
    w16(BLOCK.ENTRY, f.entry); w16(BLOCK.EXIT, f.exit); w16(BLOCK.RNG, f.rng); w16(BLOCK.SEED, f.seed); w16(BLOCK.EXTRA, f.extra);
    f.loops.forEach((e, i) => w16(BLOCK.LOOPS + 2 * i, e));
    f.hosts.forEach((h, i) => { b[BLOCK.HOSTS + i] = h; });
    b.set(f.tree, BLOCK.TREE);
    b[BLOCK.PHASE] = f.phase;
    return b;
}

/** A block read from WRAM as a model (to draw it, or to walk the maze the game holds). */
export function decodeBlock(b: ArrayLike<number>): Forest {
    const r16 = (at: number) => b[at] | (b[at + 1] << 8);
    const f = new Forest();
    f.state = b[BLOCK.STATE]; f.w = b[BLOCK.W]; f.h = b[BLOCK.H]; f.base = r16(BLOCK.BASE); f.origin = r16(BLOCK.ORIGIN);
    f.entry = r16(BLOCK.ENTRY); f.exit = r16(BLOCK.EXIT); f.rng = r16(BLOCK.RNG); f.seed = r16(BLOCK.SEED); f.extra = r16(BLOCK.EXTRA);
    f.loops = [0, 1, 2, 3].map((i) => r16(BLOCK.LOOPS + 2 * i));
    f.hosts = Array.from({ length: MAX_HOSTS }, (_, i) => b[BLOCK.HOSTS + i]);
    f.tree = Uint8Array.from({ length: 35 }, (_, i) => b[BLOCK.TREE + i]);
    f.phase = b[BLOCK.PHASE];
    if (f.phase & PHASE.GROWING) f.growing = Uint8Array.from({ length: 18 }, (_, i) => b[BLOCK.LOOPS + i]);
    return f;
}
