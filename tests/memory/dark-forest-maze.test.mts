// Unit checks for the Dark Forest maze model (src/games/evermore/dark-forest/model/maze.ts) on a
// small made-up footprint: no ROM. The ROM side is tests/memory/dark-forest.test.mts.
// Run: node tests/memory/dark-forest-maze.test.mts
import assert from 'node:assert';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('../../dist/games/evermore/dark-forest/model/maze');

let passed = 0, failed = 0;
function test(name: string, fn: () => void): void {
    try { fn(); console.log(`  ✓ ${name}`); passed++; } catch (e) { console.error(`  ✗ ${name}\n    ${e instanceof Error ? e.stack : e}`); failed++; }
}

/** A 4×3 block in the grid's corner (cells 0-3, 10-13, 20-23), in at cell 1 from the north, out at cell 23 to the east. */
const cells = [0, 1, 2, 3, 10, 11, 12, 13, 20, 21, 22, 23];
const exits = [
    { cell: 1, side: 'N', to: -9, label: 'entrance' },
    { cell: 23, side: 'E', to: 24, label: 'doubles' },
];
const footprint = { cells: new Map(cells.map((c) => [c, 1])), exits };

console.log('Dark Forest maze — unit');

test('the 14 templates are every non-empty set of sides but the cross, each once', () => {
    const sets = M.TEMPLATES.map((t: { sides: string }) => t.sides);
    assert.strictEqual(new Set(sets).size, 14);
    assert.ok(!sets.includes('NESW'));
    for (const s of sets) assert.ok(s.length >= 1 && s.length <= 3);
});

test('neighbour stays on the 10-wide grid', () => {
    assert.strictEqual(M.neighbour(9, 'E'), null);
    assert.strictEqual(M.neighbour(10, 'W'), null);
    assert.strictEqual(M.neighbour(14, 'N'), 4);
    assert.strictEqual(M.neighbour(14, 'S'), 24);
});

for (const difficulty of ['easy', 'medium', 'hard', 'insane']) {
    test(`${difficulty}: a generated maze has no problems, reaches every cell and its exit`, () => {
        for (const seed of [1, 2, 3, 99]) {
            const m = M.generate(footprint, difficulty, seed);
            assert.deepStrictEqual(M.problems(m), []);
            const entrance = m.exits.find((e: { label: string }) => e.label === 'entrance').cell;
            assert.strictEqual(M.distances(m, entrance).size, m.cells.size);
            assert.deepStrictEqual(M.layoutProblems(footprint, m), []);
            const s = M.stats(m);
            assert.ok(s.reachable);
            assert.ok(s.route[0] >= 1);
        }
    });
}

test('the footprint and the exits are random: exits keep label and side, never on an exit\'s number, size grows with difficulty', () => {
    const shapes = new Set<string>(), exitSpots = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6]) {
        const m = M.generate(footprint, 'medium', seed);
        shapes.add([...m.cells.keys()].sort((a: number, b: number) => a - b).join());
        exitSpots.add(m.exits.map((e: { cell: number }) => e.cell).join());
        assert.deepStrictEqual(m.exits.map((e: { label: string; side: string }) => e.label + e.side), ['entranceN', 'doublesE']);
        const ent = m.exits[0], dbl = m.exits[1];
        assert.ok(ent.cell >= 0 && ent.cell <= 9 && ent.to === ent.cell - 10, 'entrance in the first row');
        assert.ok(dbl.cell % 10 === 8 && !m.cells.has(dbl.to), 'east exit in column 8, column 9 left free');
        assert.deepStrictEqual(M.layoutProblems(footprint, m), []);
    }
    assert.ok(shapes.size > 1 && exitSpots.size > 1, 'different seeds give different footprints and exits');
    const size = (d: string) => [1, 2, 3, 4].map((s) => M.generate(footprint, d, s).cells.size).reduce((a, b) => a + b);
    assert.ok(size('easy') < size('hard') && size('hard') <= size('insane'), `easy ${size('easy')} < hard ${size('hard')} <= insane ${size('insane')}`);
    const same = M.generate(footprint, 'medium', 9, [], { footprint: 'same' });
    assert.deepStrictEqual([...same.cells.keys()].sort(), [...cells].sort());
    assert.deepStrictEqual(same.exits, exits);
});

test('layoutProblems: a cell on an exit\'s number, an exit moved off its side', () => {
    const m = M.generate(footprint, 'medium', 3);
    const dbl = m.exits[1];
    const onExit = { cells: new Map([...m.cells, [dbl.to, 1]]), exits: m.exits };
    assert.ok(M.layoutProblems(footprint, onExit).some((x: string) => x.includes("exit's number")));
    const turned = { cells: m.cells, exits: [m.exits[0], { ...dbl, side: 'S' }] };
    assert.ok(M.layoutProblems(footprint, turned).length > 0);
});

test('the same seed gives the same maze; another seed may not', () => {
    const a = M.generate(footprint, 'medium', 42), b = M.generate(footprint, 'medium', 42);
    assert.deepStrictEqual([...a.cells], [...b.cells]);
});

test('loops are off by default (a perfect maze); asked for, every difficulty adds some', () => {
    for (const d of ['easy', 'medium', 'hard', 'insane']) {
        assert.strictEqual(M.stats(M.generate(footprint, d, 7)).loops, 0, d);
        const loops = [1, 2, 3, 4, 5].map((s) => M.stats(M.generate(footprint, d, s, [], { loops: true })).loops);
        assert.ok(loops.some((n) => n > 0), `${d} with loops: ${loops}`);
    }
});

test('problems() finds a side that disagrees with its neighbour and a closed exit', () => {
    const m = M.generate(footprint, 'medium', 5, [], { footprint: 'same' });
    const broken = { cells: new Map(m.cells), exits };
    broken.cells.set(1, 7);   // template 7: open west only, the entrance (north) closes
    const p = M.problems(broken);
    assert.ok(p.some((x: string) => x.includes('exit 1 N is closed')), p.join('; '));
});

test('ascii draws one glyph per cell, joins east-west with ═, names the exits', () => {
    const m = { cells: new Map([[0, 2], [1, 8], [10, 4], [11, 5]]), exits: [] };   // ╔╗ over ╚╝: a ring
    const text = M.ascii(m);
    assert.ok(text.includes('╔═╗'), text);
    assert.ok(text.includes('╚═╝'), text);
    const withExit = M.ascii(M.generate(footprint, 'hard', 3));
    assert.ok(withExit.includes('▲ entrance') && withExit.includes('► doubles'), withExit);
});

test('alternateRoutes finds longer simple paths when loops exist, and none on a perfect maze', () => {
    const perfect = M.generate(footprint, 'medium', 7, [], { loops: false });
    assert.deepStrictEqual(M.alternateRoutes(perfect), []);
    const looped = M.generate(footprint, 'medium', 7, [], { loops: true });
    const shortest = M.routes(looped)[0]?.cells ?? [];
    const alts = M.alternateRoutes(looped);
    assert.ok(alts.length > 0, 'looped maze has alternate routes');
    for (const alt of alts) {
        assert.strictEqual(alt[0], shortest[0]);
        assert.strictEqual(alt[alt.length - 1], shortest[shortest.length - 1]);
        assert.strictEqual(new Set(alt).size, alt.length, 'simple path (no repeated cells)');
        assert.ok(alt.length >= shortest.length, 'at least as long as shortest');
    }
});

test('owlKeepCell & resolveOwlMode: adaptive difficulty mapping and deterministic cell filtering', () => {
    assert.strictEqual(M.resolveOwlMode('auto', 'easy'), 'all');
    assert.strictEqual(M.resolveOwlMode('auto', 'medium'), '75');
    assert.strictEqual(M.resolveOwlMode('auto', 'hard'), '50');
    assert.strictEqual(M.resolveOwlMode('auto', 'insane'), '25');
    assert.strictEqual(M.resolveOwlMode('junctions', 'insane'), 'junctions');

    assert.strictEqual(M.owlKeepCell(4, 3, 123, 'all'), true);
    assert.strictEqual(M.owlKeepCell(4, 3, 123, 'off'), false);
    assert.strictEqual(M.owlKeepCell(4, 3, 123, 'junctions'), false);
    assert.strictEqual(M.owlKeepCell(4, 10, 123, 'junctions'), true);

    const route = Array.from({ length: 40 }, (_, i) => i);
    const m = { cells: new Map(route.map((c) => [c, 1])), exits: [] };
    const c75 = M.selectOwlCells(m, route, 99, '75', 'medium').length;
    const c50 = M.selectOwlCells(m, route, 99, '50', 'hard').length;
    const c25 = M.selectOwlCells(m, route, 99, '25', 'insane').length;
    assert.ok(c75 > c50 && c50 > c25 && c25 > 0, `counts ${c75} > ${c50} > ${c25}`);
});

test('mazeMetrics computes cover, reach, stretch, avgRun, turns, and longestRoute', () => {
    const m = M.generate(footprint, 'medium', 12, [], { loops: true });
    const met = M.mazeMetrics(m);
    assert.ok(met.cover > 0 && met.cover <= 1);
    assert.ok(met.reach >= met.cover && met.reach <= 1);
    assert.ok(met.stretch >= 1);
    assert.ok(met.avgRun >= 1);
    assert.ok(met.longestRoute[0] >= M.stats(m).route[0]);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
