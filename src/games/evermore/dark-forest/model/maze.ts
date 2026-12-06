// Ownership: the Dark Forest maze as a grid — the 14 cell templates, a maze (cell -> template), its
// paths and loops, the box-drawing picture, and the generator. Pure: no ROM, no VS Code.
//
// What the game does (docs/scripts/dark-forest.md): room 0x22 is one room with five areas; a cell
// is a number `row * 10 + col` (`temp[1]`), and the room-change script maps each cell to one of 14
// templates (`temp[5]`). A template is an area plus the object states that close some of its
// openings, so each template is one cell shape: the 14 non-empty sets of sides except the cross.

/** A side of a cell. */
export type Side = 'N' | 'E' | 'S' | 'W';
export const SIDES: readonly Side[] = ['N', 'E', 'S', 'W'];
const STEP: Record<Side, number> = { N: -10, E: 1, S: 10, W: -1 };
const OPPOSITE: Record<Side, Side> = { N: 'S', E: 'W', S: 'N', W: 'E' };

/** One template: the area of room 0x22 it shows and the sides it is open on. */
export interface Template { id: number; area: number; sides: string }

/**
 * The 14 templates. Sides: inferred from the vanilla maze (every pair of neighbouring cells agrees
 * on the side between them, 0 conflicts over 140 cells, tests/memory/dark-forest.test.mts) and
 * seen in the area renders. Areas: the camera bounds each template sets (`$99:AF97`, sub 4).
 */
export const TEMPLATES: readonly Template[] = [
    { id: 1, area: 1, sides: 'EW' }, { id: 2, area: 2, sides: 'ES' }, { id: 3, area: 3, sides: 'NS' },
    { id: 4, area: 4, sides: 'NE' }, { id: 5, area: 5, sides: 'NW' }, { id: 6, area: 1, sides: 'ESW' },
    { id: 7, area: 1, sides: 'W' }, { id: 8, area: 2, sides: 'SW' }, { id: 9, area: 2, sides: 'E' },
    { id: 10, area: 3, sides: 'NES' }, { id: 11, area: 3, sides: 'NSW' }, { id: 12, area: 4, sides: 'NEW' },
    { id: 13, area: 5, sides: 'S' }, { id: 14, area: 5, sides: 'N' },
];
const BY_SIDES = new Map(TEMPLATES.map((t) => [t.sides, t.id]));
export const templateOf = (id: number): Template | undefined => TEMPLATES.find((t) => t.id === id);

/** Canonical side order, so a set of sides names one template. */
const sidesKey = (s: Iterable<Side>): string => SIDES.filter((d) => [...s].includes(d)).join('');

/** A maze: the template of every cell. Exits: the openings that leave the grid (to other rooms). */
export interface Maze { cells: Map<number, number>; exits: Exit[] }
/** An opening out of the grid: `cell`'s side `side` leads to the virtual cell `to` (`temp[1]` on the way out). */
export interface Exit { cell: number; side: Side; to: number; label: string }

/** The neighbour of `cell` through `side`, or null off the 10-wide grid. */
export function neighbour(cell: number, side: Side): number | null {
    const col = ((cell % 10) + 10) % 10;
    if ((side === 'E' && col === 9) || (side === 'W' && col === 0)) return null;
    return cell + STEP[side];
}

/** Open sides of a cell in a maze. */
export function sidesOf(maze: Maze, cell: number): string {
    const t = templateOf(maze.cells.get(cell) ?? 0);
    return t ? t.sides : '';
}

/** Where a cell leads: neighbour cells in the maze (and exits). */
export function links(maze: Maze, cell: number): number[] {
    const out: number[] = [];
    for (const d of sidesOf(maze, cell) as Iterable<Side>) {
        const n = neighbour(cell, d);
        if (n !== null && maze.cells.has(n)) out.push(n);
    }
    return out;
}

/** Sides that disagree with their neighbour, sides into nothing that are no exit: what a playable maze never has. */
export function problems(maze: Maze): string[] {
    const out: string[] = [];
    const exit = new Set(maze.exits.map((e) => e.cell + e.side));
    for (const [c, t] of maze.cells) {
        if (!templateOf(t)) { out.push(`cell ${c}: template ${t} does not exist`); continue; }
        for (const d of SIDES) {
            const open = sidesOf(maze, c).includes(d);
            const n = neighbour(c, d);
            if (n !== null && maze.cells.has(n)) {
                if (open !== sidesOf(maze, n).includes(OPPOSITE[d])) out.push(`cell ${c} ${d} and cell ${n} ${OPPOSITE[d]} disagree`);
            } else if (open !== exit.has(c + d)) {
                out.push(open ? `cell ${c} opens ${d} into nothing` : `exit ${c} ${d} is closed`);
            }
        }
    }
    return out;
}

/** Steps from `from` to every reachable cell. */
export function distances(maze: Maze, from: number): Map<number, number> {
    const dist = new Map([[from, 0]]);
    const queue = [from];
    while (queue.length) {
        const c = queue.shift()!;
        for (const n of links(maze, c)) if (!dist.has(n)) { dist.set(n, dist.get(c)! + 1); queue.push(n); }
    }
    return dist;
}

/** The shortest path between two cells (inclusive), or [] when there is none. */
export function path(maze: Maze, from: number, to: number): number[] {
    const prev = new Map<number, number>([[from, from]]);
    const queue = [from];
    while (queue.length) {
        const c = queue.shift()!;
        if (c === to) break;
        for (const n of links(maze, c)) if (!prev.has(n)) { prev.set(n, c); queue.push(n); }
    }
    if (!prev.has(to)) return [];
    const out = [to];
    while (out[0] !== from) out.unshift(prev.get(out[0])!);
    return out;
}

/** The two routes through the forest: entrance -> first exit, and the second part's entrance -> its exit. */
export function routes(maze: Maze): { from: Exit; to: Exit; cells: number[] }[] {
    const [enter, doubles, bridge, boss] = ['entrance', 'doubles', 'bridge', 'boss'].map((l) => maze.exits.find((e) => e.label === l));
    const out: { from: Exit; to: Exit; cells: number[] }[] = [];
    if (enter && doubles) out.push({ from: enter, to: doubles, cells: path(maze, enter.cell, doubles.cell) });
    if (bridge && boss) out.push({ from: bridge, to: boss, cells: path(maze, bridge.cell, boss.cell) });
    return out;
}

export interface MazeStats { cells: number; links: number; loops: number; deadEnds: number; junctions: number; route: number[]; reachable: boolean }

export function stats(maze: Maze): MazeStats {
    let degreeSum = 0, deadEnds = 0, junctions = 0;
    for (const c of maze.cells.keys()) {
        const k = links(maze, c).length;
        degreeSum += k;
        const open = sidesOf(maze, c).length;
        if (open === 1) deadEnds++;
        if (open === 3) junctions++;
    }
    const parts = components(maze);
    const linkCount = degreeSum / 2;
    const r = routes(maze);
    return {
        cells: maze.cells.size, links: linkCount, loops: linkCount - maze.cells.size + parts, deadEnds, junctions,
        route: r.map((x) => Math.max(0, x.cells.length - 1)),
        reachable: parts === r.length && r.every((x) => x.cells.length > 0),
    };
}

function components(maze: Maze): number {
    const seen = new Set<number>();
    let n = 0;
    for (const c of maze.cells.keys()) {
        if (seen.has(c)) continue;
        n++;
        for (const k of distances(maze, c).keys()) seen.add(k);
    }
    return n;
}

// ---- The picture ----------------------------------------------------------------------------

/** One glyph per set of open sides (double lines; a dead end is a heavy stub towards its opening). */
const GLYPH: Record<string, string> = {
    EW: '═', NS: '║', ES: '╔', NE: '╚', NW: '╝', SW: '╗', ESW: '╦', NES: '╠', NSW: '╣', NEW: '╩', NESW: '╬',
    N: '╹', E: '╺', S: '╻', W: '╸',
};
export const glyph = (sides: string): string => GLYPH[sides] || '·';

/**
 * The maze in box-drawing characters: one glyph per cell, `═` between cells joined east-west,
 * exits drawn as the path leaving the grid (`║` above, `═` beside) and named at the row's end.
 * Rows without cells are left out.
 */
export function ascii(maze: Maze): string {
    const rows = [...maze.cells.keys()].map((c) => Math.floor(c / 10));
    const exitAt = (cell: number, side: Side) => maze.exits.find((e) => e.cell === cell && e.side === side);
    const lines: string[] = [];
    let last = -2;
    for (let r = Math.min(...rows); r <= Math.max(...rows); r++) {
        const cells = [...Array(10).keys()].map((c) => r * 10 + c);
        if (!cells.some((c) => maze.cells.has(c))) continue;
        if (last >= 0 && r !== last + 1) lines.push('');
        last = r;
        const north = cells.map((c) => (exitAt(c, 'N') ? '║ ' : '  ')).join('');
        if (north.trim()) lines.push('    ' + north.trimEnd() + '   ▲ ' + cells.map((c) => exitAt(c, 'N')?.label).filter(Boolean).join(', '));
        let line = '';
        const notes: string[] = [];
        for (const c of cells) {
            const w = exitAt(c, 'W');
            if (c % 10 === 0) line += w ? '═' : ' ';
            line += maze.cells.has(c) ? glyph(sidesOf(maze, c)) : ' ';
            const east = sidesOf(maze, c).includes('E');
            const e = exitAt(c, 'E');
            line += east ? '═' : ' ';
            if (w) notes.push('◄ ' + w.label);
            if (e) notes.push('► ' + e.label);
            const s = exitAt(c, 'S');
            if (s) notes.push('▼ ' + s.label);
        }
        lines.push(String(r).padStart(2, ' ') + ' ' + line.trimEnd() + (notes.length ? '   ' + notes.join(', ') : ''));
    }
    return lines.join('\n');
}

// ---- The generator --------------------------------------------------------------------------

export type Difficulty = 'easy' | 'medium' | 'hard';

/** A seeded generator (mulberry32): the same seed gives the same maze. */
export function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** What each difficulty asks for: how winding (0 random .. 1 depth-first), loops added, candidates and what wins. */
const TUNING: Record<Difficulty, { winding: number; loops: number; tries: number; size: [number, number]; score: (s: MazeStats) => number }> = {
    // A smaller forest, short routes, a few loops, few dead ends.
    easy: { winding: 0.2, loops: 8, tries: 40, size: [0.55, 0.75], score: (s) => -sum(s.route) * 3 - s.deadEnds },
    // Like the original: about its size, one route about as long as vanilla's (29 + 16 steps), a couple of loops.
    medium: { winding: 0.6, loops: 3, tries: 40, size: [0.85, 1.0], score: (s) => -Math.abs(sum(s.route) - 45) * 2 },
    // A larger perfect maze (no loops) with the longest routes found.
    hard: { winding: 0.9, loops: 0, tries: 60, size: [1.0, 1.15], score: (s) => sum(s.route) * 3 + s.deadEnds },
};
const sum = (a: number[]): number => a.reduce((x, y) => x + y, 0);

/**
 * A new maze from `base`: by default on a new footprint too (`footprint: 'random'`, see
 * {@link randomFootprint}), or on `base`'s own cells (`'same'`). The exits stay. Every cell keeps
 * 1 to 3 open sides (no template is a cross). `keep`: cells whose vanilla template a candidate
 * gains a point for keeping (what is drawn and found there stays: sniff spots, signs, the vendor).
 */
export function generate(base: Maze, difficulty: Difficulty, seed: number, keep: number[] = [], opts: { footprint?: 'random' | 'same' } = {}): Maze {
    const tune = TUNING[difficulty];
    const random = rng(seed);
    const same = opts.footprint === 'same';
    let best: Maze | null = null, bestScore = -Infinity;
    for (let i = 0; i < tune.tries * 4 && (best === null || i < tune.tries); i++) {
        const m = carve(same ? base : randomFootprint(base, tune.size, random), tune.winding, tune.loops, random);
        if (!m) continue;
        const s = stats(m);
        if (!s.reachable) continue;
        const kept = keep.filter((c) => m.cells.get(c) === base.cells.get(c)).length;
        const score = tune.score(s) + kept * 2;
        if (score > bestScore) { best = m; bestScore = score; }
    }
    if (!best) throw new Error('no maze found on this footprint (every try left a cell unreached)');
    return best;
}

/**
 * Where a maze on `base` may put cells: per part of `base` (cells joined on the grid), the rows that
 * part spans, all ten columns, except the numbers an exit leads to (a cell there would be an exit:
 * the room-change script tests `temp[1]` against them first). The parts' rows keep them apart, so
 * `temp[1] < 140` still tells the first part from the second.
 */
export function allowedCells(base: Maze): { cells: Set<number>; exits: Set<number> }[] {
    const exitTo = new Set(base.exits.map((e) => e.to));
    return parts(base).map((part) => {
        const rows = [...part].map((c) => Math.floor(c / 10));
        const cells = new Set<number>();
        for (let r = Math.min(...rows); r <= Math.max(...rows); r++) for (let c = 0; c < 10; c++) if (!exitTo.has(r * 10 + c)) cells.add(r * 10 + c);
        return { cells, exits: new Set(base.exits.filter((e) => part.has(e.cell)).map((e) => e.cell)) };
    });
}

/** `base`'s cells in groups that touch on the grid (walls ignored). */
function parts(base: Maze): Set<number>[] {
    const seen = new Set<number>(), out: Set<number>[] = [];
    for (const start of base.cells.keys()) {
        if (seen.has(start)) continue;
        const part = new Set([start]), queue = [start];
        seen.add(start);
        while (queue.length) {
            const c = queue.shift()!;
            for (const d of SIDES) {
                const n = neighbour(c, d);
                if (n !== null && base.cells.has(n) && !seen.has(n)) { seen.add(n); part.add(n); queue.push(n); }
            }
        }
        out.push(part);
    }
    return out;
}

/**
 * A new footprint: per part, its exit cells joined by a wandering path, then grown at random edges
 * to `size` (a range, as a share of the part's vanilla cells) within {@link allowedCells}. The
 * exits stay; the templates are placeholders until {@link carve} sets the walls.
 */
export function randomFootprint(base: Maze, size: [number, number], random: () => number): Maze {
    const cells = new Map<number, number>();
    const vanilla = parts(base);
    allowedCells(base).forEach(({ cells: allowed, exits }, k) => {
        const want = Math.min(allowed.size, Math.round(vanilla[k].size * (size[0] + random() * (size[1] - size[0]))));
        const [first, ...rest] = [...exits];
        const got = new Set<number>(first === undefined ? [] : [first]);
        // Join the exits: walk from the last cell joined, towards the next exit more often than not.
        for (const goal of rest) {
            let c = [...got][Math.floor(random() * got.size)];
            for (let guard = 0; c !== goal && guard < 2000; guard++) {
                const moves = SIDES.map((d) => neighbour(c, d)).filter((n): n is number => n !== null && allowed.has(n));
                const closer = moves.filter((n) => gridDistance(n, goal) < gridDistance(c, goal));
                const pick = random() < 0.65 && closer.length ? closer : moves;
                c = pick[Math.floor(random() * pick.length)];
                got.add(c);
            }
            got.add(goal);
        }
        // Grow at random edges.
        while (got.size < want) {
            const edge = [...got].flatMap((c) => SIDES.map((d) => neighbour(c, d))).filter((n): n is number => n !== null && allowed.has(n) && !got.has(n));
            if (!edge.length) break;
            got.add(edge[Math.floor(random() * edge.length)]);
        }
        for (const c of got) cells.set(c, base.cells.get(c) ?? 0);
    });
    return { cells, exits: base.exits };
}

const gridDistance = (a: number, b: number): number => Math.abs((a % 10) - (b % 10)) + Math.abs(Math.floor(a / 10) - Math.floor(b / 10));

/** One candidate: a spanning tree grown from each part's entrance (degree <= 3 with exits), then loops. */
function carve(base: Maze, winding: number, loops: number, random: () => number): Maze | null {
    const open = new Map<number, Set<Side>>([...base.cells.keys()].map((c) => [c, new Set<Side>()]));
    for (const e of base.exits) open.get(e.cell)!.add(e.side);
    const free = (c: number) => open.get(c)!.size < 3;
    const join = (a: number, d: Side) => { const b = neighbour(a, d)!; open.get(a)!.add(d); open.get(b)!.add(OPPOSITE[d]); };
    const visited = new Set<number>();
    const starts = base.exits.filter((e) => e.label === 'entrance' || e.label === 'bridge').map((e) => e.cell);
    for (const start of starts) {
        visited.add(start);
        const active = [start];
        while (active.length) {
            const k = random() < winding ? active.length - 1 : Math.floor(random() * active.length);
            const c = active[k];
            const options = SIDES.filter((d) => {
                const n = neighbour(c, d);
                return n !== null && open.has(n) && !visited.has(n) && free(c) && free(n);
            });
            if (!options.length) { active.splice(k, 1); continue; }
            const d = options[Math.floor(random() * options.length)];
            const n = neighbour(c, d)!;
            join(c, d);
            visited.add(n);
            active.push(n);
        }
    }
    if (visited.size !== open.size) return null;
    // Loops: walls between two cells that both have room for one more side.
    const walls: [number, Side][] = [];
    for (const c of open.keys()) for (const d of ['E', 'S'] as Side[]) {
        const n = neighbour(c, d);
        if (n !== null && open.has(n) && !open.get(c)!.has(d)) walls.push([c, d]);
    }
    for (let added = 0; added < loops && walls.length;) {
        const [c, d] = walls.splice(Math.floor(random() * walls.length), 1)[0];
        if (free(c) && free(neighbour(c, d)!)) { join(c, d); added++; }
    }
    const cells = new Map<number, number>();
    for (const [c, s] of open) {
        const t = BY_SIDES.get(sidesKey(s));
        if (t === undefined) return null;
        cells.set(c, t);
    }
    return { cells, exits: base.exits };
}
