// Unit checks for the forest the game generates (src/games/evermore/dark-forest/model/shifting.ts):
// the Origin Shift model the Everscript generator is compared against. No ROM. The game side is
// tests/memory/dark-forest-walk.test.mts (the block in WRAM checked for consistency: the game draws from its own generator).
// Run: node tests/memory/dark-forest-shifting.test.mts
import assert from 'node:assert';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const S = require('../../dist/games/evermore/dark-forest/model/shifting');
const M = require('../../dist/games/evermore/dark-forest/model/maze');

let passed = 0, failed = 0;
function test(name: string, fn: () => void): void {
    try { fn(); console.log(`  ✓ ${name}`); passed++; } catch (e) { console.error(`  ✗ ${name}\n    ${e instanceof Error ? e.stack : e}`); failed++; }
}

type Forest = { count: { retries: number }; state: number; w: number; h: number; base: number; origin: number; entry: number; exit: number; phase: number; sides(c: number): number; route(): number[]; move(f: number): void; reroot(c: number): void; template(c: number): number };
/** Extras as dynamicInputs gives them (a made-up set: templates of both parts). */
const extras = [{ cell: 12, template: 3, part: 1 }, { cell: 95, template: 9, part: 1 }, { cell: 155, template: 7, part: 2 }];
const cells = (f: Forest) => { const out: number[] = []; for (let r = 0; r < f.h; r++) for (let k = 0; k < f.w; k++) out.push(r * 10 + k); return out; };
const bits = (m: number) => [1, 2, 4, 8].filter((b) => m & b).length;

/** A spanning tree plus loops, every cell 1-3 sides, every pair of neighbours agreeing, the exit reachable. */
function playable(f: Forest, cfgLoops: number) {
    const maze = S.toMaze(f);
    assert.deepStrictEqual(M.problems(maze), [], 'every side agrees with its neighbour and every exit is open');
    for (const c of cells(f)) {
        const n = bits(f.sides(c));
        assert.ok(n >= 1 && n <= 3, `cell ${c}: ${n} sides`);
        assert.ok(f.template(c) > 0, `cell ${c} is a template`);
    }
    const s = M.stats(maze);
    assert.ok(s.reachable, 'the exits are joined');
    assert.ok(s.loops <= cfgLoops, `${s.loops} loops`);
    if (!cfgLoops) assert.strictEqual(s.loops, 0, 'a perfect maze');
}

console.log('Dark Forest — the forest the game generates (model)');

test('every difficulty, fast and twisty, both parts, many seeds: playable, phases set, the origin on the exit', () => {
    for (const d of M.DIFFICULTIES) for (const loops of [false, true]) for (const twisty of [false, true]) {
        const cfg = S.dynamicConfig(d, { loops, twisty });
        assert.deepStrictEqual(S.configProblems(cfg), []);
        for (let seed = 1; seed < 40; seed++) for (const part of [1, 2]) {
            const f = S.generate(cfg, extras, part, seed);
            playable(f, cfg.parts[part - 1].loops);
            assert.strictEqual(f.origin, f.exit);
            assert.strictEqual(f.phase & (S.PHASE.TREE | S.PHASE.DONE), S.PHASE.TREE | S.PHASE.DONE);
            assert.deepStrictEqual([f.route()[0], f.route().at(-1)], [f.entry, f.exit], 'the owl\'s way runs from the entrance to the exit');
        }
    }
});

test('exits: part 1 north in row 0 and east in the last column; part 2 west in column 0 and north in row 0; numbers are no cells', () => {
    const cfg = S.dynamicConfig('medium');
    for (let seed = 1; seed < 60; seed++) {
        const a = S.generate(cfg, extras, 1, seed), b = S.generate(cfg, extras, 2, seed);
        assert.ok(a.entry < 10 && a.entry % 10 >= 1 && a.entry % 10 <= a.w - 2);
        assert.strictEqual(a.exit % 10, a.w - 1);
        assert.strictEqual(b.entry % 10, 0);
        assert.ok(b.exit < 10 && b.exit >= 1);
        const all = [...S.toMaze(a).cells.keys(), ...S.toMaze(b).cells.keys()];
        for (const e of [...S.toMaze(a).exits, ...S.toMaze(b).exits]) assert.ok(!all.includes(e.to), `exit ${e.label} -> ${e.to} is no cell`);
        assert.ok(all.every((c: number) => c < 140 || c >= 150), 'row 14 stays empty');
        assert.ok(all.every((c: number) => c < 250), 'cells stay below 250');
    }
});

test('twisty: the cell you came into, shown once the first step is taken, keeps those two sides (its exit and one) to the end', () => {
    for (const d of M.DIFFICULTIES) for (const loops of [false, true]) {
        const cfg = S.dynamicConfig(d, { loops, twisty: true });
        for (let seed = 1; seed < 30; seed++) for (const part of [1, 2]) for (const fromExit of [false, true]) {
            const f = S.generate(cfg, extras, part, seed, fromExit);
            const arrival = fromExit ? f.exit : f.entry;
            assert.strictEqual(bits(f.sides(arrival)), 2, `${d} seed ${seed} part ${part}: cell ${arrival}`);
        }
    }
});

/** Turns and junctions on the way from the entrance to the exit: every way cell has two sides on the way (an end: one and its exit), a third is a side passage. */
function wayShape(f: Forest): { turns: number; junctions: number } {
    const way = f.route();
    let turns = 0, junctions = 0;
    for (let i = 2; i < way.length; i++) if (way[i] - way[i - 1] !== way[i - 1] - way[i - 2]) turns++;
    for (const c of way) junctions += bits(f.sides(c)) - 2;
    return { turns, junctions };
}

test('harder levels: more turns and more junctions on the way, fast and twisty (mean over 200 seeds, each part); twisty turns more', () => {
    const turnsOf: Record<string, number> = {};
    for (const twisty of [false, true]) for (const part of [1, 2]) {
        const means = M.DIFFICULTIES.map((d: string) => {
            const cfg = S.dynamicConfig(d, { twisty });
            let turns = 0, junctions = 0;
            for (let seed = 1; seed <= 200; seed++) { const w = wayShape(S.generate(cfg, extras, part, seed * 331)); turns += w.turns; junctions += w.junctions; }
            turnsOf[`${twisty}${part}${d}`] = turns / 200;
            return { d, turns: turns / 200, junctions: junctions / 200 };
        });
        for (let i = 1; i < means.length; i++) {
            assert.ok(means[i].turns > means[i - 1].turns, `part ${part}: turns ${JSON.stringify(means)}`);
            assert.ok(means[i].junctions > means[i - 1].junctions, `part ${part}: junctions ${JSON.stringify(means)}`);
        }
    }
    for (const part of [1, 2]) for (const d of ['medium', 'hard', 'insane']) assert.ok(turnsOf[`true${part}${d}`] > turnsOf[`false${part}${d}`], `${d} part ${part}: twisty turns more`);
});

test('shifting: any number of batches keeps the maze playable and never changes the frozen cell', () => {
    const cfg = S.dynamicConfig('medium', { shifting: true });
    for (let seed = 1; seed < 20; seed++) {
        const f = S.generate(cfg, extras, 1, seed);
        let cell = f.entry;
        S.lookup(f, cfg, extras, cell);                       // the first room change: no shift
        for (let step = 0; step < 30; step++) {
            const way = M.path(S.toMaze(f), cell, f.exit);
            const next = way.length > 1 ? way[1] : cell;
            const before = f.sides(next);
            S.lookup(f, cfg, extras, next);
            assert.strictEqual(f.sides(next), before, `seed ${seed} step ${step}: cell ${next} changed`);
            playable(f, 0);
            assert.strictEqual(f.origin, f.exit);
            cell = next;
        }
    }
});

// ---- Wandering (model/wander.ts): blocks and a coarse route -------------------------------------
const Wn = require('../../dist/games/evermore/dark-forest/model/wander');

test('wandering: every difficulty, loops or not, both parts, either arrival: playable, exits on their sides, the arrival cell shown first', () => {
    for (const d of M.DIFFICULTIES) for (const loops of [false, true]) {
        const cfg = S.dynamicConfig(d, { loops, wander: true, shifting: true });
        assert.deepStrictEqual(S.configProblems(cfg), []);
        for (let seed = 1; seed < 80; seed++) for (const part of [1, 2]) for (const fromExit of [false, true]) {
            const f = S.generate(cfg, extras, part, seed * 97, fromExit);
            playable(f, cfg.parts[part - 1].loops);
            assert.strictEqual(f.origin, f.exit);
            assert.deepStrictEqual([f.route()[0], f.route().at(-1)], [f.entry, f.exit]);
            if (part === 1) assert.ok(f.entry < 10 && f.entry >= 1 && f.entry <= f.w - 2 && f.exit % 10 === f.w - 1 && Math.floor(f.exit / 10) >= f.h >> 1, `${d} seed ${seed}: ${f.entry} ${f.exit}`);
            else assert.ok(f.entry % 10 === 0 && f.exit < 10 && f.exit >= f.w >> 1, `${d} seed ${seed}: ${f.entry} ${f.exit}`);
        }
    }
});

test('wandering: the arrival cell has its final sides once its block is grown (PHASE.TREE)', () => {
    // Grow again, stopping where PHASE.TREE is set: the arrival's sides then equal the finished maze's.
    for (const d of M.DIFFICULTIES) for (let seed = 1; seed < 40; seed++) for (const part of [1, 2]) for (const fromExit of [false, true]) {
        const cfg = S.dynamicConfig(d, { wander: true });
        const done = S.generate(cfg, extras, part, seed * 13, fromExit);
        const arrival = fromExit ? done.exit : done.entry;
        // The same draws as generate: the route, the entrance, then the blocks.
        const plan = cfg.wander[part - 1], f = new S.Forest();
        f.rng = seed * 13;
        const route = plan.routes[f.below(plan.routes.length)];
        f.below(route.entryN);
        // A forest that stops growing after the arrival's block: every later pointer left outward.
        Object.assign(f, { state: part, w: done.w, h: done.h, entry: done.entry, exit: done.exit });
        let stop = false;
        const setPtr = f.setPtr.bind(f);
        f.setPtr = (c: number, v: number) => { if (!stop) setPtr(c, v); };
        Object.defineProperty(f, 'phase', { get: () => 0, set: (v: number) => { if (v & S.PHASE.TREE) stop = true; } });
        Wn.growWander(f, plan, route, arrival, part === 1 ? (fromExit ? 3 : 2) : (fromExit ? 2 : 1), cfg.blockBranch, cfg.blockJoin);
        assert.strictEqual(f.sides(arrival), done.sides(arrival), `${d} seed ${seed} part ${part}: cell ${arrival}`);
    }
});

test('wandering: a cell is final once its block and its neighbours\' blocks are grown (readyCell; the room change waits for that, not the whole maze); the nearest blocks first', () => {
    for (const d of M.DIFFICULTIES) for (let seed = 1; seed < 30; seed++) for (const part of [1, 2]) for (const fromExit of [false, true]) {
        const cfg = S.dynamicConfig(d, { wander: true });
        const done = S.generate(cfg, extras, part, seed * 17, fromExit);
        const plan = cfg.wander[part - 1], f = new S.Forest();
        f.rng = seed * 17;
        const route = plan.routes[f.below(plan.routes.length)];
        f.below(route.entryN);
        Object.assign(f, { state: part, w: done.w, h: done.h, entry: done.entry, exit: done.exit });
        const arrival = fromExit ? done.exit : done.entry;
        let grown = 0, first = -1;
        const seen = new Map<number, number>();
        Wn.growWander(f, plan, route, arrival, part === 1 ? (fromExit ? 3 : 2) : (fromExit ? 2 : 1), cfg.blockBranch, cfg.blockJoin, (b: number) => {
            if (first < 0) first = b;
            grown |= 1 << b;
            for (const c of cells(f)) if (!seen.has(c) && Wn.readyCell(plan, f.w, f.h, grown, c)) seen.set(c, f.sides(c));
        });
        assert.strictEqual(first, Wn.blockOf(plan, arrival));
        assert.strictEqual(seen.size, f.w * f.h);
        for (const [c, sides] of seen) assert.strictEqual(sides, done.sides(c), `${d} seed ${seed} part ${part}: cell ${c}`);
    }
});

test('wandering shifting: the blocks keep touching as they did, the frozen cell never changes, the maze stays playable', () => {
    for (const d of ['medium', 'insane']) {
        const cfg = S.dynamicConfig(d, { wander: true, shifting: true });
        for (let seed = 1; seed < 12; seed++) for (const part of [1, 2]) {
            const f = S.generate(cfg, extras, part, seed * 7, false);
            const blocks = Wn.blockMap(cfg.wander[part - 1]);
            const touching = () => {
                const pairs = new Set<string>();
                for (const c of cells(f)) for (const [dir, step] of [[1, 1], [2, 10]]) {
                    const n = c + step;
                    if (blocks[n] !== undefined && blocks[n] !== 0xff && blocks[n] !== blocks[c] && (f.sides(c) & (1 << dir))) pairs.add(`${blocks[c]}-${blocks[n]}`);
                }
                return [...pairs].sort().join(' ');
            };
            const before = touching();
            let cell = f.entry, moved = 0;
            S.lookup(f, cfg, extras, f.base + cell);
            for (let step = 0; step < 40; step++) {
                const way = M.path(S.toMaze(f), f.base + cell, f.base + f.exit);
                const next = (way.length > 1 ? way[1] : f.base + cell) - f.base;
                const was = f.sides(next), tree = Array.from(f.tree).join();
                S.lookup(f, cfg, extras, f.base + next);
                if (Array.from(f.tree).join() !== tree) moved++;
                assert.strictEqual(f.sides(next), was, `${d} seed ${seed} step ${step}: cell ${next} changed`);
                assert.strictEqual(touching(), before, `${d} seed ${seed} step ${step}: the blocks touch differently`);
                playable(f, 0);
                cell = next;
            }
            assert.ok(moved > 10, `${d} seed ${seed} part ${part}: it shifts (${moved} of 40)`);
        }
    }
});

/** The share of cells within one step (8 ways) of the way, and the way's length over the exits' Manhattan distance. */
function reachStretch(f: Forest): { reach: number; stretch: number } {
    const way = new Set(f.route());
    let near = 0;
    for (const c of cells(f)) {
        let hit = false;
        for (const dr of [-1, 0, 1]) for (const dk of [-1, 0, 1]) {
            const r = Math.floor(c / 10) + dr, k = (c % 10) + dk;
            if (r >= 0 && k >= 0 && r < f.h && k < f.w && way.has(r * 10 + k)) hit = true;
        }
        near += hit ? 1 : 0;
    }
    const md = Math.abs(Math.floor(f.entry / 10) - Math.floor(f.exit / 10)) + Math.abs((f.entry % 10) - (f.exit % 10));
    return { reach: near / (f.w * f.h), stretch: (way.size - 1) / md };
}

test('wandering: reach and stretch rise with difficulty (part 1); on Hard and Insane it reaches more of the forest than fast or twisty (mean over 200 seeds)', () => {
    const mean = (o: object, d: string, part: number) => {
        const cfg = S.dynamicConfig(d, o);
        let reach = 0, stretch = 0;
        for (let seed = 1; seed <= 200; seed++) { const m = reachStretch(S.generate(cfg, extras, part, seed * 331)); reach += m.reach / 200; stretch += m.stretch / 200; }
        return { reach, stretch };
    };
    const w = M.DIFFICULTIES.map((d: string) => mean({ wander: true }, d, 1));
    for (let i = 1; i < w.length; i++) {
        assert.ok(w[i].reach > w[i - 1].reach && w[i].stretch > w[i - 1].stretch, JSON.stringify(w));
    }
    for (const d of ['hard', 'insane']) for (const part of [1, 2]) {
        const a = mean({ wander: true }, d, part), fast = mean({}, d, part), tw = mean({ twisty: true }, d, part);
        assert.ok(a.reach > fast.reach + 0.1 && a.reach > tw.reach + 0.05, `${d} part ${part}: reach ${a.reach} vs fast ${fast.reach}, twisty ${tw.reach}`);
        assert.ok(a.reach >= 0.8, `${d} part ${part}: reach ${a.reach}`);
    }
});

test('wandering blocks: random trees (the staircase under 1 % of blocks); junctions on the way and the share of junction cells rise with difficulty; the way runs straight 6 cells at most on average', () => {
    Wn.stats.blocks = 0; Wn.stats.stuck = 0;
    const onWay: number[] = [], share: number[] = [];
    for (const d of M.DIFFICULTIES) {
        const cfg = S.dynamicConfig(d, { wander: true });
        let junctions = 0, straight = 0, ts = 0, all = 0;
        for (let seed = 1; seed <= 200; seed++) {
            const f = S.generate(cfg, extras, 1, seed * 331), way = f.route();
            junctions += way.filter((c: number) => f.degree(c) === 3).length / 200;
            for (const c of cells(f)) { all++; if (f.degree(c) === 3) ts++; }
            let run = 1, best = 1;
            for (let i = 2; i < way.length; i++) { run = way[i] - way[i - 1] === way[i - 1] - way[i - 2] ? run + 1 : 1; best = Math.max(best, run); }
            straight += best / 200;
        }
        onWay.push(junctions);
        share.push(ts / all);
        assert.ok(straight <= 6, `${d}: longest straight run ${straight}`);
    }
    for (let i = 1; i < onWay.length; i++) assert.ok(onWay[i] > onWay[i - 1], JSON.stringify(onWay));
    // v0.515.0 (owner: more crossings, more the harder): ~16 / 20 / 24 / 29 % (was 16-18 % on every level).
    for (let i = 1; i < share.length; i++) assert.ok(share[i] > share[i - 1] + 0.02, `junction cells ${JSON.stringify(share)}`);
    assert.ok(Wn.stats.stuck * 100 < Wn.stats.blocks, `${Wn.stats.stuck} of ${Wn.stats.blocks} blocks stuck`);
});

test('re-rooting turns pointers round and changes no passage', () => {
    const f = S.generate(S.dynamicConfig('insane'), extras, 2, 7);
    const sides = cells(f).map((c) => f.sides(c));
    for (const c of [0, 15, 42, f.entry, f.exit]) {
        f.reroot(c);
        assert.strictEqual(f.origin, c);
        assert.deepStrictEqual(cells(f).map((x) => f.sides(x)), sides);
    }
});

test('extras: placed on entering a cell of their template (1 in 2), never on the exits, one a cell, shown while the template matches', () => {
    const cfg = S.dynamicConfig('medium');
    let placed = 0;
    for (let seed = 1; seed < 40; seed++) {
        const f = S.generate(cfg, extras, 1, seed);
        for (const c of cells(f)) {
            const t = S.lookup(f, cfg, extras, c);
            if (f.extra !== 0xfffe) {
                const x = extras.find((e) => e.cell === f.extra)!;
                assert.strictEqual(x.template, t);
                assert.notStrictEqual(c, f.entry); assert.notStrictEqual(c, f.exit);
            }
        }
        const hosts = f.hosts.filter((h: number) => h !== 0xff);
        assert.strictEqual(new Set(hosts).size, hosts.length, 'one extra a cell');
        assert.strictEqual(f.hosts[2], 0xff, 'the part-2 extra stays off in part 1');
        placed += hosts.length;
    }
    assert.ok(placed > 20, `${placed} extras placed over 39 forests`);
});

test('the block: 78 bytes from $7E:2843, below Everscript\'s CUSTOM_MEMORY ($2891) and above room 0x22\'s temp bytes 0-14; round trip', () => {
    assert.strictEqual(S.MAZE_AT, 0x7e2843);
    assert.ok(S.MAZE_TEMP >= 15 && S.MAZE_AT + S.BLOCK.SIZE <= 0x7e2891);
    const f = S.generate(S.dynamicConfig('easy', { loops: true }), extras, 1, 99);
    S.lookup(f, S.dynamicConfig('easy', { loops: true }), extras, f.entry);
    const b = S.encodeBlock(f);
    assert.strictEqual(b.length, S.BLOCK.SIZE);
    assert.deepStrictEqual(S.encodeBlock(S.decodeBlock(b)), b);
});

test('xorshift16: the model\'s random numbers (never 0 from a non-zero seed)', () => {
    let x = 1;
    for (let i = 0; i < 70000; i++) { x = S.next(x); assert.ok(x > 0 && x <= 0xffff); }
});

test('shiftMode enter/transition/timer, owlMode, and invincible config options', () => {
    for (const shiftMode of ['off', 'enter', 'transition', 'timer'] as const) {
        const cfg = S.dynamicConfig('medium', { shiftMode, owlMode: 'auto', invincible: true });
        assert.strictEqual(cfg.shiftMode, shiftMode);
        assert.strictEqual(cfg.shifting, shiftMode === 'transition');
        assert.strictEqual(cfg.owlMode, '75');
        assert.strictEqual(cfg.invincible, true);
        const f = S.generate(cfg, extras, 1, 17);
        playable(f, 0);
        assert.strictEqual(f.origin, f.exit);
    }
    const tables = { wide: [0], narrow: [0], owlSpot: [1] };
    const cfgAll = S.dynamicConfig('hard', { owlMode: 'all' });
    const cfgJunc = S.dynamicConfig('hard', { owlMode: 'junctions' });
    const cfgOff = S.dynamicConfig('hard', { owlMode: 'off' });
    const f = S.generate(cfgAll, extras, 1, 31);
    const way = f.route();
    const someWayCell = way[0];
    assert.strictEqual(S.owlOf(f, cfgAll, tables, 1, someWayCell), 1);
    assert.strictEqual(S.owlOf(f, cfgOff, tables, 1, someWayCell), 0);
    assert.strictEqual(S.owlOf(f, cfgJunc, tables, 1, someWayCell), 0);
    assert.strictEqual(S.owlOf(f, cfgJunc, tables, 10, someWayCell), 1);
});

console.log(failed ? `${failed} failed, ${passed} passed` : `all ${passed} passed`);
process.exit(failed ? 1 : 0);
