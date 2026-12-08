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

export type OwlMode = 'auto' | 'all' | 'junctions' | '75' | '50' | '25' | 'off';
export type ResolvedOwlMode = Exclude<OwlMode, 'auto'>;

const AUTO_OWL_BY_DIFFICULTY: Record<Difficulty, ResolvedOwlMode> = {
    easy: 'all',
    medium: '75',
    hard: '50',
    insane: '25',
};

export function resolveOwlMode(mode: OwlMode, difficulty: Difficulty): ResolvedOwlMode {
    return mode === 'auto' ? AUTO_OWL_BY_DIFFICULTY[difficulty] : mode;
}

/** Deterministic per-cell owl visibility matching the SNES VM formula (`((cell * 37 + seed) >> 2) & 3`). */
export function owlKeepCell(cell: number, templateId: number, seed: number, resolved: ResolvedOwlMode): boolean {
    if (resolved === 'off') return false;
    if (resolved === 'all') return true;
    if (resolved === 'junctions') return templateId === 6 || templateId === 10 || templateId === 11 || templateId === 12;
    const h = ((((cell * 37 + (seed & 0xffff)) & 0xffff) >> 2) & 3);
    if (resolved === '75') return h !== 0;
    if (resolved === '50') return h >= 2;
    return h === 3;
}

export function selectOwlCells(maze: Maze, routeCells: number[], seed: number, mode: OwlMode, difficulty: Difficulty): number[] {
    const resolved = resolveOwlMode(mode, difficulty);
    if (resolved === 'off') return [];
    const uniq = [...new Set(routeCells)].sort((a, b) => a - b);
    return uniq.filter((c) => owlKeepCell(c, maze.cells.get(c) ?? 0, seed, resolved));
}

/**
 * Alternate longer simple routes through each part of `maze` (only present when the part has loops).
 * Prunes dead-end trees and contracts degree-2 chains so DFS stays fast even on large grids with loops.
 */
export function alternateRoutes(maze: Maze, maxPerPart = 3): number[][] {
    const out: number[][] = [];
    for (const r of routes(maze)) {
        if (r.cells.length < 2) continue;
        const from = r.from.cell, to = r.to.cell;
        const comp = [...distances(maze, from).keys()];
        const adj = new Map<number, Set<number>>();
        let degSum = 0;
        for (const c of comp) {
            const ns = new Set(links(maze, c));
            adj.set(c, ns);
            degSum += ns.size;
        }
        const partLoops = (degSum / 2) - comp.length + 1;
        if (partLoops <= 0) continue;

        // Prune degree-1 vertices (except endpoints).
        const queue = comp.filter((c) => c !== from && c !== to && (adj.get(c)?.size ?? 0) <= 1);
        while (queue.length) {
            const c = queue.pop()!;
            const ns = adj.get(c);
            if (!ns) continue;
            for (const n of ns) {
                const nSet = adj.get(n);
                if (!nSet) continue;
                nSet.delete(c);
                if (n !== from && n !== to && nSet.size === 1) queue.push(n);
            }
            adj.delete(c);
        }

        // Contract degree-2 vertices (except endpoints) into multiedges storing intermediate cells.
        interface CEdge { to: number; via: number[] }
        const cAdj = new Map<number, CEdge[]>();
        for (const [c, ns] of adj) cAdj.set(c, [...ns].map((n) => ({ to: n, via: [] })));
        for (const c of [...cAdj.keys()]) {
            if (c === from || c === to) continue;
            const edges = cAdj.get(c);
            if (!edges || edges.length !== 2) continue;
            const [e0, e1] = edges;
            if (e0.to === e1.to) continue; // Keep at least one intermediate node on a self-cycle to preserve simple paths.
            const merged01: CEdge = { to: e1.to, via: [...e0.via.slice().reverse(), c, ...e1.via] };
            const merged10: CEdge = { to: e0.to, via: [...e1.via.slice().reverse(), c, ...e0.via] };
            const list0 = cAdj.get(e0.to);
            if (list0) {
                const idx = list0.findIndex((x) => x.to === c && x.via.length === e0.via.length);
                if (idx >= 0) list0.splice(idx, 1, merged01);
            }
            const list1 = cAdj.get(e1.to);
            if (list1) {
                const idx = list1.findIndex((x) => x.to === c && x.via.length === e1.via.length);
                if (idx >= 0) list1.splice(idx, 1, merged10);
            }
            cAdj.delete(c);
        }

        const shortestKey = r.cells.join(',');
        const found: number[][] = [];
        const visitedNodes = new Set<number>([from]);
        const curCells: number[] = [from];
        let dfsSteps = 0;

        const dfs = (u: number): void => {
            if (found.length >= 128 || ++dfsSteps > 10_000) return;
            if (u === to) {
                if (curCells.join(',') !== shortestKey) found.push([...curCells]);
                return;
            }
            const edges = [...(cAdj.get(u) ?? [])].sort((a, b) => b.via.length - a.via.length);
            for (const e of edges) {
                if (visitedNodes.has(e.to)) continue;
                // Avoid revisiting any intermediate cell in contracted edges.
                if (e.via.some((v) => visitedNodes.has(v))) continue;
                visitedNodes.add(e.to);
                for (const v of e.via) visitedNodes.add(v);
                const prevLen = curCells.length;
                curCells.push(...e.via, e.to);
                dfs(e.to);
                curCells.length = prevLen;
                for (const v of e.via) visitedNodes.delete(v);
                visitedNodes.delete(e.to);
            }
        };
        dfs(from);

        found.sort((a, b) => b.length - a.length);
        const seenSets = new Set<string>();
        let kept = 0;
        for (const p of found) {
            const setKey = [...p].sort((a, b) => a - b).join(',');
            if (seenSets.has(setKey)) continue;
            seenSets.add(setKey);
            out.push(p);
            if (++kept >= maxPerPart) break;
        }
    }
    return out;
}

export interface MazeMetrics {
    cover: number;
    reach: number;
    stretch: number;
    avgRun: number;
    turns: number;
    longestRoute: number[];
    altRouteCount: number;
}

/** Shape and exploration metrics computed from the maze's shortest and alternate routes. */
export function mazeMetrics(maze: Maze): MazeMetrics {
    const r = routes(maze);
    const routeSet = new Set(r.flatMap((x) => x.cells));
    const total = Math.max(1, maze.cells.size);
    const cover = routeSet.size / total;

    let near = 0;
    for (const c of maze.cells.keys()) {
        const cr = Math.floor(c / 10), cc = c % 10;
        let hit = false;
        for (const rc of routeSet) {
            if (Math.abs(Math.floor(rc / 10) - cr) <= 1 && Math.abs((rc % 10) - cc) <= 1) { hit = true; break; }
        }
        if (hit) near++;
    }
    const reach = near / total;

    let totalSteps = 0, totalManhattan = 0, turns = 0, segments = 0;
    for (const part of r) {
        const cells = part.cells;
        if (cells.length >= 2) {
            totalSteps += cells.length - 1;
            const a = cells[0], b = cells[cells.length - 1];
            totalManhattan += Math.abs(Math.floor(a / 10) - Math.floor(b / 10)) + Math.abs((a % 10) - (b % 10));
            segments++;
            for (let i = 2; i < cells.length; i++) {
                if (cells[i] - cells[i - 1] !== cells[i - 1] - cells[i - 2]) { turns++; segments++; }
            }
        }
    }
    const stretch = totalManhattan > 0 ? totalSteps / totalManhattan : 0;
    const avgRun = segments > 0 ? totalSteps / segments : 0;

    const alts = alternateRoutes(maze, 8);
    const longestRoute = r.map((part) => {
        let best = Math.max(0, part.cells.length - 1);
        for (const alt of alts) {
            if (alt[0] === part.from.cell && alt[alt.length - 1] === part.to.cell) {
                best = Math.max(best, alt.length - 1);
            }
        }
        return best;
    });

    return { cover, reach, stretch, avgRun, turns, longestRoute, altRouteCount: alts.length };
}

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

export type Difficulty = 'easy' | 'medium' | 'hard' | 'insane';
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard', 'insane'];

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

interface Tuning {
    /** How winding: 0 random growth .. 1 depth-first. */
    winding: number;
    /** Loops added when loops are asked for. */
    loops: number;
    tries: number;
    /** Size of the first part and of the later ones, as a share of their vanilla cells (a range). */
    size: [number, number]; size2: [number, number];
    score: (s: MazeStats) => number;
}
/** What each difficulty asks for. */
const TUNING: Record<Difficulty, Tuning> = {
    // A smaller forest, routes about half as long as vanilla's, few dead ends.
    easy: { winding: 0.2, loops: 8, tries: 40, size: [0.55, 0.75], size2: [0.55, 0.75], score: (s) => -Math.abs(sum(s.route) - 22) * 2 - s.deadEnds },
    // Like the original: about its size, routes about as long as vanilla's (29 + 16 steps).
    medium: { winding: 0.6, loops: 4, tries: 40, size: [0.85, 1.0], size2: [0.9, 1.1], score: (s) => -Math.abs(sum(s.route) - 45) * 2 },
    // Larger, the second part most: the longest routes found (the second part's counted double).
    hard: { winding: 0.9, loops: 3, tries: 60, size: [1.0, 1.15], size2: [1.3, 1.6], score: (s) => (s.route[0] ?? 0) * 3 + (s.route[1] ?? 0) * 6 + s.deadEnds },
    // As large as the rows allow, the second part doubled, depth-first.
    insane: { winding: 0.97, loops: 2, tries: 80, size: [1.15, 1.25], size2: [1.9, 2.3], score: (s) => (s.route[0] ?? 0) * 3 + (s.route[1] ?? 0) * 6 + s.deadEnds * 2 },
};
const sum = (a: number[]): number => a.reduce((x, y) => x + y, 0);

/** The last row a cell may use (cells stay below 250: 255 and -1 are the "no cell" constants of switched-off extras). */
export const MAX_ROW = 24;

export interface GenerateOptions {
    /** 'random' (default): a new footprint and new exit positions; 'same': vanilla's cells and exits, new walls. */
    footprint?: 'random' | 'same';
    /** Add loops (paths that join again); default off: a perfect maze, one way between any two cells. */
    loops?: boolean;
}

/**
 * A new maze from `base`. Every cell gets 1 to 3 open sides (no template is a cross); the exits keep
 * their labels and sides. `keep`: cells whose vanilla template a candidate gains a point for
 * keeping (what is drawn and found there stays: sniff spots, signs, the vendor).
 */
export function generate(base: Maze, difficulty: Difficulty, seed: number, keep: number[] = [], opts: GenerateOptions = {}): Maze {
    const tune = TUNING[difficulty];
    const random = rng(seed);
    const same = opts.footprint === 'same';
    const loops = opts.loops ? tune.loops : 0;
    let best: Maze | null = null, bestScore = -Infinity;
    for (let i = 0; i < tune.tries * 4 && (best === null || i < tune.tries); i++) {
        const m = carve(same ? base : randomFootprint(base, tune, random), tune.winding, loops, random);
        if (!m) continue;
        const s = stats(m);
        if (!s.reachable) continue;
        const kept = keep.filter((c) => m.cells.get(c) === base.cells.get(c)).length;
        const score = tune.score(s) + kept * 2;
        if (score > bestScore) { best = m; bestScore = score; }
    }
    if (!best) throw new Error('no maze found (every try left a cell unreached)');
    return best;
}

/** `base`'s cells in groups that touch on the grid (walls ignored), top first. */
function parts(base: Maze): Set<number>[] {
    const seen = new Set<number>(), out: Set<number>[] = [];
    for (const start of [...base.cells.keys()].sort((x, y) => x - y)) {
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

/** A part of `base`: its vanilla cells, its first row and the last row it may grow to. */
export interface PartRows { cells: Set<number>; top: number; bottom: number; maxBottom: number }

/**
 * The rows each part of `base` may use: from its first vanilla row down to two rows above the next
 * part (a row stays empty between them, so `temp[1] < 140` still tells them apart), the last part
 * down to {@link MAX_ROW}. `bottom`: its last vanilla row.
 */
export function partRows(base: Maze): PartRows[] {
    const ps = parts(base).map((cells) => {
        const rows = [...cells].map((c) => Math.floor(c / 10));
        return { cells, top: Math.min(...rows), bottom: Math.max(...rows), maxBottom: MAX_ROW };
    }).sort((x, y) => x.top - y.top);
    ps.forEach((p, k) => { if (k + 1 < ps.length) p.maxBottom = ps[k + 1].top - 2; });
    return ps;
}

/**
 * What a playable maze on `base` keeps: every cell inside a part's rows (and only one part's), no
 * cell on a number an exit leads to (the room-change script tests `temp[1]` against them first),
 * the same exits by label and side, each leaving the grid. Returns what is wrong.
 */
export function layoutProblems(base: Maze, maze: Maze): string[] {
    const out: string[] = [];
    const rows = partRows(base);
    const exitTo = new Set(maze.exits.map((e) => e.to));
    for (const c of maze.cells.keys()) {
        const r = Math.floor(c / 10);
        if (c < 0 || !rows.some((p) => r >= p.top && r <= p.maxBottom)) out.push(`cell ${c} is outside the forest's rows`);
        if (exitTo.has(c)) out.push(`cell ${c} is an exit's number`);
    }
    const key = (e: Exit) => e.label + e.side;
    if (maze.exits.map(key).sort().join() !== base.exits.map(key).sort().join()) out.push('the exits are not the forest\'s (label and side)');
    for (const e of maze.exits) {
        if (!maze.cells.has(e.cell)) out.push(`exit ${e.label}: cell ${e.cell} is not in the maze`);
        if (e.to !== e.cell + STEP[e.side]) out.push(`exit ${e.label}: ${e.to} is not beside cell ${e.cell}`);
    }
    if (new Set(maze.exits.map((e) => e.to)).size !== maze.exits.length) out.push('two exits lead to one number');
    return out;
}

/**
 * New exit positions on the same sides: north exits in the part's first row, south ones in its last,
 * east ones in column 8 (column 9 of that row is the exit's number, as vanilla's 118 -> 119), west
 * ones in column 0 (the number is the row above's column 9, as 170 -> 169).
 */
function placeExits(base: Maze, part: PartRows, bottom: number, random: () => number): Exit[] | null {
    const pick = (lo: number, hi: number) => lo + Math.floor(random() * (hi - lo + 1));
    const out: Exit[] = [];
    for (const e of base.exits.filter((x) => part.cells.has(x.cell))) {
        let cell: number;
        if (e.side === 'N') cell = part.top * 10 + pick(1, 8);
        else if (e.side === 'S') cell = bottom * 10 + pick(1, 8);
        else cell = pick(part.top, bottom) * 10 + (e.side === 'E' ? 8 : 0);
        out.push({ ...e, cell, to: cell + STEP[e.side] });
    }
    const cells = new Set(out.map((x) => x.cell)), tos = new Set(out.map((x) => x.to));
    if (cells.size !== out.length || tos.size !== out.length || out.some((x) => cells.has(x.to))) return null;
    return out;
}

/**
 * A new footprint: per part, new exit positions, the exit cells joined by a wandering path, then
 * grown at random edges to the tuning's size (a share of the part's vanilla cells; the last part
 * may grow downwards, to {@link MAX_ROW}). The templates are placeholders until {@link carve}.
 */
export function randomFootprint(base: Maze, tune: Pick<Tuning, 'size' | 'size2'>, random: () => number): Maze {
    const cells = new Map<number, number>();
    const exits: Exit[] = [];
    partRows(base).forEach((part, k) => {
        const [lo, hi] = k === 0 ? tune.size : tune.size2;
        let want = Math.round(part.cells.size * (lo + random() * (hi - lo)));
        // Rows: vanilla's, more when the part is to grow past ~75 % of them filled.
        const bottom = Math.min(part.maxBottom, Math.max(part.bottom, part.top + Math.ceil(want / 7.5) - 1));
        let placed: Exit[] | null = null;
        for (let t = 0; t < 50 && !placed; t++) placed = placeExits(base, part, bottom, random);
        if (!placed) throw new Error('no room for the exits');
        exits.push(...placed);
        const taken = new Set(placed.map((e) => e.to));
        const allowed = new Set<number>();
        for (let r = part.top; r <= bottom; r++) for (let c = 0; c < 10; c++) if (!taken.has(r * 10 + c)) allowed.add(r * 10 + c);
        want = Math.min(want, Math.floor(allowed.size * 0.92));
        const [first, ...rest] = placed.map((e) => e.cell);
        const got = new Set<number>([first]);
        // Join the exits: walk from a cell already in, towards the next exit more often than not.
        for (const goal of rest) {
            let c = [...got][Math.floor(random() * got.size)];
            for (let guard = 0; c !== goal && guard < 4000; guard++) {
                const moves = SIDES.map((d) => neighbour(c, d)).filter((n): n is number => n !== null && allowed.has(n));
                const closer = moves.filter((n) => gridDistance(n, goal) < gridDistance(c, goal));
                const choice = random() < 0.65 && closer.length ? closer : moves;
                c = choice[Math.floor(random() * choice.length)];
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
    return { cells, exits };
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
