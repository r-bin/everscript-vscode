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

for (const difficulty of ['easy', 'medium', 'hard']) {
    test(`${difficulty}: a generated maze has no problems, reaches every cell and its exit`, () => {
        for (const seed of [1, 2, 3, 99]) {
            const m = M.generate(footprint, difficulty, seed);
            assert.deepStrictEqual(M.problems(m), []);
            assert.strictEqual(M.distances(m, 1).size, m.cells.size);
            const s = M.stats(m);
            assert.ok(s.reachable);
            assert.ok(s.route[0] >= 4, 'from cell 1 to cell 23 takes at least 4 steps');
        }
    });
}

test('the footprint is random: within the part\'s rows, keeps both exit cells, never on an exit\'s number, sized by difficulty', () => {
    const shapes = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6]) {
        const m = M.generate(footprint, 'medium', seed);
        const keys = [...m.cells.keys()].sort((a: number, b: number) => a - b);
        shapes.add(keys.join());
        assert.ok(m.cells.has(1) && m.cells.has(23));
        for (const c of keys) assert.ok(c >= 0 && c <= 29 && c !== 24, `cell ${c} outside rows 0-2 or on the exit 24`);
    }
    assert.ok(shapes.size > 1, 'different seeds give different footprints');
    const size = (d: string) => [1, 2, 3, 4].map((s) => M.generate(footprint, d, s).cells.size).reduce((a, b) => a + b);
    assert.ok(size('easy') < size('hard'), `easy ${size('easy')} < hard ${size('hard')}`);
    const same = M.generate(footprint, 'medium', 9, [], { footprint: 'same' });
    assert.deepStrictEqual([...same.cells.keys()].sort(), [...cells].sort());
});

test('the same seed gives the same maze; another seed may not', () => {
    const a = M.generate(footprint, 'medium', 42), b = M.generate(footprint, 'medium', 42);
    assert.deepStrictEqual([...a.cells], [...b.cells]);
});

test('hard has no loops; easy usually does', () => {
    assert.strictEqual(M.stats(M.generate(footprint, 'hard', 7)).loops, 0);
    const loops = [1, 2, 3, 4, 5].map((s) => M.stats(M.generate(footprint, 'easy', s)).loops);
    assert.ok(loops.some((n) => n > 0), 'easy adds loops: ' + loops);
});

test('problems() finds a side that disagrees with its neighbour and a closed exit', () => {
    const m = M.generate(footprint, 'medium', 5);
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

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
